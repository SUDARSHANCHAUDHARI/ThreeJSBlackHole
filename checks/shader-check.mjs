// Compiles the page's GLSL. Until now nothing here did, and every other check in this repo says so:
// "a shader error does not show up in these checks, it only appears in the browser console". That made
// every shader edit a blind edit -- a typo shipped as a black screen, and the only way to find out was
// to open the page.
//
// The page's shaders are a plain ShaderMaterial with no three.js `#include <chunk>` lines, so they can be
// compiled as they stand. three.js supplies the attribute and matrix declarations at runtime, so this
// prepends the same ones, plus the `#version 100` the WebGL1-style source implies (it uses `varying`,
// `textureCube` and `gl_FragColor`).
//
// This does NOT prove the page renders correctly -- only that the GLSL is valid and would link. A shader
// can compile and still draw the wrong thing.
//
// Needs glslangValidator (`brew install glslang`). Without it the check SKIPS rather than fails, so it
// cannot turn into a false green: it says so loudly and exits 0.
//
// Usage, from checks/: node shader-check.mjs [--control]
// --control injects a typo into the fragment source and must fail.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const src = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const control = process.argv.includes('--control');

let glslang;
for (const p of ['/opt/homebrew/bin/glslangValidator', '/usr/local/bin/glslangValidator', '/usr/bin/glslangValidator']) {
  try { execFileSync(p, ['--version'], { stdio: 'ignore' }); glslang = p; break; } catch { /* keep looking */ }
}
if (!glslang) {
  console.log('shader-check SKIPPED: glslangValidator not found. Install it with `brew install glslang`.');
  console.log('Until then the GLSL in this page is unverified: a shader error will only appear in the browser console.');
  process.exit(0);
}

// three.js declares these for every ShaderMaterial; the page's source relies on them.
const PREAMBLE = `#version 100
precision highp float;
precision highp int;
uniform mat4 modelMatrix;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat3 normalMatrix;
uniform vec3 cameraPosition;
`;
const VERT_ATTRS = `attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
`;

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
    const file = join(work, name === 'vert' ? 'shader.vert' : 'shader.frag');
    writeFileSync(file, PREAMBLE + (name === 'vert' ? VERT_ATTRS : '') + body);
    try {
      execFileSync(glslang, ['-S', name, file], { stdio: 'pipe' });
      const lines = body.split('\n').length;
      console.log(`${name} ok: ${lines} lines of GLSL ES 1.00 compile`);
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
