// Compiles the page's GLSL. Until this existed nothing did, and every other check in this repo said so:
// "a shader error does not show up in these checks, it only appears in the browser console". That made
// every shader edit a blind edit -- a typo shipped as a black screen.
//
// The shaders are a plain ShaderMaterial with no three.js `#include <chunk>` lines, so they compile as
// they stand once three.js's own prefix is in front of them. That prefix matters and is easy to get
// wrong: r170 does NOT compile a ShaderMaterial as the GLSL ES 1.00 its `varying` and `textureCube`
// suggest. For every material that is not a RawShaderMaterial it rewrites the source to GLSL ES 3.00 --
// `#version 300 es` plus a block of defines that map the old names onto the new ones. The page relies on
// one of those defines (`textureCubeGradEXT` -> `textureGrad`), so compiling as ESSL 1.00 here would
// reject source that runs perfectly.
//
// So this check reproduces r170's prefix and asserts every line of it is still present in the vendored
// three.js. If an upgrade changes the prefix, this fails rather than compiling something the browser
// never sees.
//
// This does NOT prove the page renders correctly -- only that the GLSL is valid and would link. A shader
// can compile and still draw the wrong thing.
//
// Needs glslangValidator (`brew install glslang`). Without it the check SKIPS rather than fails, so it
// cannot turn into a false green: it says so loudly and exits 0.
//
// Usage, from checks/: node shader-check.mjs [--control] [--control-essl1]
// --control injects a typo into the fragment source and must fail.
// --control-essl1 compiles as GLSL ES 1.00, the version the source looks like, and must fail on
//   textureCubeGradEXT -- which is the whole reason the real prefix has to be reproduced.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const src = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const three = readFileSync(new URL('./vendor/three.module.js', import.meta.url), 'utf8');
const control = process.argv.includes('--control');
const essl1 = process.argv.includes('--control-essl1');

let glslang;
for (const p of ['/opt/homebrew/bin/glslangValidator', '/usr/local/bin/glslangValidator', '/usr/bin/glslangValidator']) {
  try { execFileSync(p, ['--version'], { stdio: 'ignore' }); glslang = p; break; } catch { /* keep looking */ }
}
if (!glslang) {
  console.log('shader-check SKIPPED: glslangValidator not found. Install it with `brew install glslang`.');
  console.log('Until then the GLSL in this page is unverified: a shader error will only appear in the browser console.');
  process.exit(0);
}

/* r170's WebGLProgram rewrites a ShaderMaterial to GLSL ES 3.00. These are its own lines, and each one
   is asserted against the vendored three.js below so this cannot drift away from what really runs. */
const VERSION = '#version 300 es';
const VERT_DEFINES = ['#define attribute in', '#define varying out', '#define texture2D texture'];
const FRAG_DEFINES = [
  '#define varying in',
  'layout(location = 0) out highp vec4 pc_fragColor;',
  '#define gl_FragColor pc_fragColor',
  '#define texture2D texture',
  '#define textureCube texture',
  '#define textureCubeLodEXT textureLod',
  '#define textureCubeGradEXT textureGrad',
];
assert.ok(three.includes("versionString = '#version 300 es\\n';"), 'r170 no longer compiles a ShaderMaterial as GLSL ES 3.00; this check reproduces the wrong prefix');
for (const d of [...VERT_DEFINES, ...FRAG_DEFINES]) {
  assert.ok(three.includes(`'${d}'`), `r170's shader prefix no longer contains ${d}; this check would compile something the browser never sees`);
}
// The two the page's own source depends on, called out so the failure says why it matters.
assert.ok(/#define textureCubeGradEXT textureGrad/.test(three), 'textureCubeGradEXT is no longer defined, so the per-pixel sky gradient would not compile in the browser');

const PRECISION = 'precision highp float;\nprecision highp int;\n';
const BUILTINS = `uniform mat4 modelMatrix;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat3 normalMatrix;
uniform vec3 cameraPosition;
`;
const VERT_ATTRS = 'in vec3 position;\nin vec3 normal;\nin vec2 uv;\n';
// --control-essl1: what the source looks like, rather than what three.js actually compiles.
const ESSL1 = { version: '#version 100', vert: ['attribute vec3 position;', 'attribute vec2 uv;'], frag: [] };

const stages = [];
for (const name of ['vert', 'frag']) {
  const m = src.match(new RegExp('const ' + name + ' = `([^`]*)`', 's'));
  assert.ok(m, `the page no longer declares \`const ${name} = \`...\`\`, which this check compiles`);
  stages.push({ name, source: m[1] });
}
assert.ok(
  /new THREE\.ShaderMaterial\(\{ vertexShader: vert, fragmentShader: frag/.test(src),
  'the quad no longer uses `vert` and `frag` directly, so compiling them may no longer reflect what runs',
);
assert.ok(
  !/isRawShaderMaterial|RawShaderMaterial/.test(src),
  'the page uses a RawShaderMaterial now, which three.js does NOT rewrite to GLSL ES 3.00; this check reproduces the wrong prefix',
);
// A three.js #include would be expanded at runtime and cannot be compiled here; fail loudly if one appears.
for (const s of stages) {
  assert.ok(!/#include\s*</.test(s.source), `the ${s.name} shader now uses a three.js #include, which this check cannot expand`);
}

const work = mkdtempSync(join(tmpdir(), 'bh-glsl-'));
let failed = 0;
try {
  for (const { name, source } of stages) {
    let body = source;
    if (control && name === 'frag') body = body.replace('vec3 p = uCamPos;', 'vec3 p = uCamPosTypo;');
    const head = essl1
      ? [ESSL1.version, PRECISION + BUILTINS, ...(name === 'vert' ? ESSL1.vert : ESSL1.frag)].join('\n')
      : [VERSION, ...(name === 'vert' ? VERT_DEFINES : FRAG_DEFINES), PRECISION + BUILTINS, name === 'vert' ? VERT_ATTRS : ''].join('\n');
    const file = join(work, name === 'vert' ? 'shader.vert' : 'shader.frag');
    writeFileSync(file, `${head}\n${body}`);
    try {
      execFileSync(glslang, ['-S', name, file], { stdio: 'pipe' });
      console.log(`${name} ok: ${body.split('\n').length} lines compile as ${essl1 ? 'GLSL ES 1.00' : 'GLSL ES 3.00'}`);
    } catch (err) {
      failed++;
      const out = `${err.stdout ?? ''}${err.stderr ?? ''}`.trim();
      console.log(`${name} FAILED to compile:\n${out.split('\n').slice(0, 12).join('\n')}`);
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

assert.equal(failed, 0, `${failed} of ${stages.length} shader stage(s) do not compile; the page would draw nothing`);
console.log('blackhole shader-check: all passed');
