// Known-answer check that index.html samples the Milky Way cube map in the right direction.
// It reads cubeDir() from the page's GLSL and pushes world directions through the WebGL cube-map face table
// (GLES 3.0 spec, table 3.21). Three things must hold:
// 1. Each of the six view axes lands in the centre of the same face three.js's own background shader picks
//    (it flips x for image cube maps: flipEnvMap = -1, read from checks/vendor/three.module.js).
// 2. The picture is not mirrored: a step right on screen moves right in the face image (s up) and a step down
//    moves down it (t up; three.js uploads cube faces with flipY = false, so t = 0 is the JPG's top row).
// 3. The page loads the faces in three.js order px, nx, py, ny, pz, nz.
// Usage: node sky-check.mjs            (checks the page)
//        control: node control-sky.mjs (same check with the x flip removed; must fail)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const html = readFileSync(here('../index.html'), 'utf8');

export function pageCubeDirExpr() {
  const m = html.match(/vec3 cubeDir\(vec3 d\) \{ return (.+?); \}/);
  assert.ok(m, 'cubeDir() not found in index.html');
  return m[1];
}

// GLSL vec3(...) with scalars, enough for the cubeDir expression.
const vec3 = (x, y, z) => ({ x, y, z });
const toFn = (expr) => new Function('d', 'vec3', `return ${expr};`);

// WebGL cube-map lookup: face index in three.js order (px nx py ny pz nz) and s, t in 0..1.
function lookup(r) {
  const ax = Math.abs(r.x), ay = Math.abs(r.y), az = Math.abs(r.z);
  let face, sc, tc, ma;
  if (ax >= ay && ax >= az) { ma = ax; face = r.x > 0 ? 0 : 1; sc = r.x > 0 ? -r.z : r.z; tc = -r.y; }
  else if (ay >= az) { ma = ay; face = r.y > 0 ? 2 : 3; sc = r.x; tc = r.y > 0 ? r.z : -r.z; }
  else { ma = az; face = r.z > 0 ? 4 : 5; sc = r.z > 0 ? r.x : -r.x; tc = -r.y; }
  return { face, s: (sc / ma + 1) / 2, t: (tc / ma + 1) / 2 };
}

const add = (a, b, k) => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a) => { const l = Math.hypot(a.x, a.y, a.z); return { x: a.x / l, y: a.y / l, z: a.z / l }; };

export function check(expr) {
  const cubeDir = toFn(expr);

  // three.js r170's own convention for image cube maps, taken from its source rather than restated here.
  const three = readFileSync(here('./vendor/three.module.js'), 'utf8');
  assert.ok(three.includes('textureCube( envMap, backgroundRotation * vec3( flipEnvMap * vWorldDirection.x, vWorldDirection.yz ) )'),
    'three.js background shader changed; re-derive the reference');
  assert.ok(three.includes('flipEnvMap.value = ( background.isCubeTexture && background.isRenderTargetTexture === false ) ? - 1 : 1'),
    'three.js flipEnvMap rule changed; re-derive the reference');
  const threeDir = (d) => vec3(-1 * d.x, d.y, d.z);

  const names = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
  const axes = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(([x, y, z]) => vec3(x, y, z));
  const extra = [];
  for (let i = 0; i < 40; i++) {
    const a = i * 2.399963, y = 1 - (2 * (i + 0.5)) / 40, r = Math.sqrt(1 - y * y);   // Fibonacci sphere
    extra.push(vec3(r * Math.cos(a), y, r * Math.sin(a)));
  }
  const eps = 1e-3;
  for (const fwd of [...axes, ...extra]) {
    const up0 = Math.abs(fwd.y) > 0.9 ? vec3(0, 0, -1) : vec3(0, 1, 0);
    const right = norm(cross(fwd, up0));
    const down = norm(cross(fwd, right));   // right × down = forward: screen x right, y down
    const c = lookup(cubeDir(fwd, vec3));
    const want = lookup(threeDir(fwd));
    assert.equal(names[c.face], names[want.face], `view ${JSON.stringify(fwd)}: face ${names[c.face]}, three.js shows ${names[want.face]}`);
    assert.ok(Math.abs(c.s - want.s) < 1e-9 && Math.abs(c.t - want.t) < 1e-9, `view ${JSON.stringify(fwd)}: texel differs from three.js`);
    const r = lookup(cubeDir(add(fwd, right, eps), vec3));
    const dn = lookup(cubeDir(add(fwd, down, eps), vec3));
    assert.equal(r.face, c.face, 'step right left the face; pick a smaller eps');
    assert.equal(dn.face, c.face, 'step down left the face; pick a smaller eps');
    const det = (r.s - c.s) * (dn.t - c.t) - (dn.s - c.s) * (r.t - c.t);
    assert.ok(det > 0, `view ${JSON.stringify(fwd)}: sky is mirrored (det ${det.toExponential(2)})`);
  }
  for (const [i, fwd] of axes.entries()) {
    const c = lookup(cubeDir(fwd, vec3));
    assert.ok(Math.abs(c.s - 0.5) < 1e-9 && Math.abs(c.t - 0.5) < 1e-9, `axis ${i} not at its face centre`);
  }
  return axes.map((fwd) => `${['+x', '-x', '+y', '-y', '+z', '-z'][axes.indexOf(fwd)]}->${names[lookup(cubeDir(fwd, vec3)).face]}`).join(' ');
}

export function checkFaceOrder() {
  const m = html.match(/const SKY_FACES = \[(.+?)\]/);
  assert.ok(m, 'SKY_FACES not found in index.html');
  assert.equal(m[1].replace(/\s/g, ''), "'px','nx','py','ny','pz','nz'", 'cube faces not in three.js order');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const expr = pageCubeDirExpr();
  const map = check(expr);
  checkFaceOrder();
  console.log(`cubeDir = ${expr}`);
  console.log(`view axis -> face: ${map}`);
  console.log('46 view directions: same face and texel as three.js background, not mirrored; face order ok');
}
