// Known-answer check for the ray integrator in index.html (rs = 1).
//
// This check runs a JavaScript copy of the shader's integrator, because GLSL cannot be run here. A
// copy is only worth anything if it is still a copy, so check 0 reads the shader out of index.html and
// pins every line the copy mirrors: the acceleration, the capture radius, the escape test, the step
// rule, the leapfrog order, and the orbital-speed law. Before 2026-12-04 this file never opened
// index.html at all, so the shader could have changed to anything and these numbers would still have
// passed.
//
// 0. The copy below still matches the shader, expression by expression.
// 1. Shadow edge: rays with impact parameter b < 3*sqrt(3)/2 = 2.598 fall in, b above escapes.
// 2. Weak field: deflection at b = 30 is 2/b + 15*pi/(16*b^2) = 0.06994 rad (Schwarzschild, M = 0.5).
// 3. Orbital speed at the ISCO (r = 3) is 0.5c.
// 4. The gas angle stays bounded: GAS_WRAP is a whole number of turns at the inner edge, so the
//    fastest, brightest gas is exactly continuous when uTime wraps.
//
// Usage, from checks/: node physics-check.mjs [../index.html]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? new URL('../index.html', import.meta.url);
const src = readFileSync(page, 'utf8');

// 0. The shader lines this file copies. Each must be present verbatim.
const mirrored = [
  ['the acceleration', 'return -1.5 * h2 * p / (r2 * r2 * sqrt(r2));'],
  ['the conserved h2', 'float h2 = dot(hv, hv);'],
  // The trace loop became a function so the per-pixel sky probe can reuse it, so capture now returns
  // rather than setting a flag. The radius and the direction it carries out are what this copy mirrors.
  ['the capture radius', 'if (r < 1.0) { vOut = v; return true; }'],
  ['the escape test', 'if (r2 > uEscape2 && dot(p, v) > 0.0) break;'],
  ['the step rule', 'float dt = clamp(uStepK * r, 0.01, 4.0);'],
  ['the first leapfrog kick', 'v += accel(p, h2) * (0.5 * dt);'],
  ['the drift', 'p += v * dt;'],
  ['the orbital speed law', 'float beta = sqrt(0.5 / (r - 1.0));'],
];
for (const [what, line] of mirrored) {
  assert.ok(src.includes(line), `${what} is not in the shader as this check copies it: ${line}`);
}
// Two kicks per step, either side of the drift.
const kicks = [...src.matchAll(/v \+= accel\(p, h2\) \* \(0\.5 \* dt\);/g)].length;
assert.equal(kicks, 2, `expected two leapfrog kicks in the shader, found ${kicks}`);
// R_IN is the ISCO the beta law and the disk both assume.
const R_IN = Number(src.match(/const float R_IN = ([\d.]+);/)[1]);
assert.equal(R_IN, 3.0, `R_IN is ${R_IN}; the 0.5c ISCO speed in check 3 assumes 3`);
console.log(`integrator ok: all ${mirrored.length} mirrored expressions and both kicks still match the shader, R_IN ${R_IN}`);

// The step sizes the page actually uses, rather than a list written here.
const ks = [...src.matchAll(/k: ([\d.]+), steps: \d+/g)].map((m) => Number(m[1]));
assert.ok(ks.length >= 3, `expected the quality presets' step sizes in the page, found ${ks.length}`);

function trace(b, stepK, maxSteps = 100000) {
  let p = [-4000, b], v = [1, 0];
  const h2 = (p[0] * v[1] - p[1] * v[0]) ** 2;
  const acc = (q) => {
    const r2 = q[0] * q[0] + q[1] * q[1];
    const k = (-1.5 * h2) / (r2 * r2 * Math.sqrt(r2));
    return [k * q[0], k * q[1]];
  };
  for (let i = 0; i < maxSteps; i++) {
    const r2 = p[0] * p[0] + p[1] * p[1];
    const r = Math.sqrt(r2);
    if (r < 1) return { captured: true };
    if (r2 > 4000 * 4000 && p[0] * v[0] + p[1] * v[1] > 0) break;
    const dt = Math.min(Math.max(stepK * r, 0.01), 4);
    let a = acc(p);
    v = [v[0] + a[0] * dt / 2, v[1] + a[1] * dt / 2];
    p = [p[0] + v[0] * dt, p[1] + v[1] * dt];
    a = acc(p);
    v = [v[0] + a[0] * dt / 2, v[1] + a[1] * dt / 2];
  }
  return { captured: false, deflection: -Math.atan2(v[1], v[0]) };
}

const bc = (3 * Math.sqrt(3)) / 2;
for (const k of ks) {
  assert.equal(trace(bc - 0.05, k).captured, true, `k=${k}: b=${(bc - 0.05).toFixed(3)} should fall in`);
  assert.equal(trace(bc + 0.05, k).captured, false, `k=${k}: b=${(bc + 0.05).toFixed(3)} should escape`);
  const b = 30;
  const want = 2 / b + (15 * Math.PI) / (16 * b * b);
  const got = trace(b, k).deflection;
  assert.ok(Math.abs(got - want) / want < 0.02, `k=${k}: deflection ${got} vs ${want}`);
  console.log(`k=${k} (from the page): shadow edge ok around b=${bc.toFixed(3)}; deflection at b=30 ${got.toFixed(5)} rad (expected ${want.toFixed(5)})`);
}
const betaIsco = Math.sqrt(0.5 / (R_IN - 1));
assert.equal(betaIsco, 0.5);
console.log('ISCO speed 0.5c ok');

// 4. The gas angle wraps on a whole number of inner-edge turns.
const kIn = Number(src.match(/const GAS_K_IN = ([\d.]+) \* Math\.pow\(3, -1\.5\);/)[1]);
const turns = Number(src.match(/const GAS_WRAP = \((\d+) \* 2 \* Math\.PI\) \/ GAS_K_IN;/)[1]);
assert.ok(src.includes('state.gasTime = (state.gasTime + dt * state.speed) % GAS_WRAP;'), 'gasTime no longer wraps, so the gas angle grows without limit');
const shaderK = Number(src.match(/float ps = phi - ([\d.]+) \* pow\(r, -1\.5\) \* uTime;/)[1]);
assert.equal(kIn, shaderK, `GAS_K_IN uses ${kIn} but the shader turns the gas with ${shaderK}`);
const wrapSeconds = (turns * 2 * Math.PI) / (kIn * Math.pow(R_IN, -1.5));
// The phase at the inner edge after one wrap must be a whole number of turns, so it is continuous there.
const phaseTurns = (kIn * Math.pow(R_IN, -1.5) * wrapSeconds) / (2 * Math.PI);
assert.ok(Math.abs(phaseTurns - Math.round(phaseTurns)) < 1e-9, `the wrap is ${phaseTurns} turns at the inner edge, so the gas would jump there`);
assert.equal(Math.round(phaseTurns), turns);
// And it must be small enough that a float32 uniform still resolves the angle finely.
const step = kIn * Math.pow(R_IN, -1.5) * wrapSeconds * 2 ** -24;   // float32 has 24 bits of mantissa
assert.ok(step < 1e-3, `at the wrap the angle resolves to only ${step.toExponential(2)} rad; shorten GAS_WRAP`);
console.log(`gas wrap ok: ${turns} inner-edge turns, ${(wrapSeconds / 3600).toFixed(2)} h, continuous at r=${R_IN}, angle still resolved to ${step.toExponential(2)} rad`);

// 5. The edge antialiasing finds the shadow edge without tracing: b = 1/sqrt(4/27 + 1/d^3) from a camera
//    at distance d. That has to be where this integrator really splits, at every preset and distance,
//    or the four extra rays go to the wrong pixels. --control uses the far-field 3*sqrt(3)/2 instead.
assert.ok(src.includes('float off = length(cross(uCamPos, rd)) - inversesqrt(4.0 / 27.0 + 1.0 / (d * d * d));'), 'the shader no longer locates the shadow edge as this check expects');
assert.ok(src.includes('off > -1.5 * pxB && off < 6.0 * pxB'),'the antialiased band has changed; re-derive check 5');
const presets = [...src.matchAll(/(\w+): \{ pr: .*?, k: ([\d.]+), steps: (\d+), probe: \d, edgeAA: (\d)/g)]
  .filter((m) => m[4] === '1').map((m) => ({ name: m[1], k: Number(m[2]), steps: Number(m[3]) }));
assert.ok(presets.some((p) => p.name === 'balanced'), 'balanced, the default, no longer antialiases the edge');

// A ray leaving a camera at distance d with a unit direction and impact parameter b.
function capturedFrom(d, b, stepK, maxSteps) {
  let px = d, py = 0, vx = -Math.sqrt(1 - (b / d) ** 2), vy = b / d;
  const h2 = (px * vy - py * vx) ** 2, esc2 = Math.max(d * 1.2, 40) ** 2;
  for (let i = 0; i < maxSteps; i++) {
    const r2 = px * px + py * py, r = Math.sqrt(r2);
    if (r < 1) return true;
    if (r2 > esc2 && px * vx + py * vy > 0) return false;
    const dt = Math.min(Math.max(stepK * r, 0.01), 4);
    let a = (-1.5 * h2) / (r2 * r2 * r) * dt / 2;
    vx += a * px; vy += a * py; px += vx * dt; py += vy * dt;
    const q2 = px * px + py * py;
    a = (-1.5 * h2) / (q2 * q2 * Math.sqrt(q2)) * dt / 2;
    vx += a * px; vy += a * py;
  }
  return false;
}
for (const { name, k, steps } of presets) {
  let worst = 0;
  for (const d of [6, 22, 60]) {
    let lo = 1.5, hi = 4;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (capturedFrom(d, mid, k, steps)) lo = mid; else hi = mid; }
    const predicted = process.argv.includes('--control') ? (3 * Math.sqrt(3)) / 2 : 1 / Math.sqrt(4 / 27 + 1 / d ** 3);
    worst = Math.max(worst, Math.abs(lo - predicted));
  }
  assert.ok(worst < 0.01, `${name}: the predicted shadow edge is ${worst.toFixed(4)} rs from where the integrator splits`);
  console.log(`edge ok (${name}): predicted shadow edge within ${worst.toFixed(4)} rs of the integrator at camera distances 6, 22 and 60`);
}

console.log('blackhole physics-check: all passed');
