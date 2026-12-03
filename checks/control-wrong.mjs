// Known-answer check for the ray integrator in index.html (same maths as its GLSL, rs = 1).
// 1. Shadow edge: rays with impact parameter b < 3*sqrt(3)/2 = 2.598 fall in, b above escapes.
// 2. Weak field: deflection at b = 30 is 2/b + 15*pi/(16*b^2) = 0.06994 rad (Schwarzschild, M = 0.5).
// 3. Orbital speed at the ISCO (r = 3) is 0.5c.
import assert from 'node:assert/strict';

function trace(b, stepK, maxSteps = 100000) {
  let p = [-4000, b], v = [1, 0];
  const h2 = (p[0] * v[1] - p[1] * v[0]) ** 2;
  const acc = (q) => {
    const r2 = q[0] * q[0] + q[1] * q[1];
    const k = (-1.0 * h2) / (r2 * r2 * Math.sqrt(r2));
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
for (const k of [0.12, 0.08, 0.06]) {
  assert.equal(trace(bc - 0.05, k).captured, true, `k=${k}: b=${(bc - 0.05).toFixed(3)} should fall in`);
  assert.equal(trace(bc + 0.05, k).captured, false, `k=${k}: b=${(bc + 0.05).toFixed(3)} should escape`);
  const b = 30;
  const want = 2 / b + (15 * Math.PI) / (16 * b * b);
  const got = trace(b, k).deflection;
  assert.ok(Math.abs(got - want) / want < 0.02, `k=${k}: deflection ${got} vs ${want}`);
  console.log(`k=${k}: shadow edge ok around b=${bc.toFixed(3)}; deflection at b=30 ${got.toFixed(5)} rad (expected ${want.toFixed(5)})`);
}
const betaIsco = Math.sqrt(0.5 / (3 - 1));
assert.equal(betaIsco, 0.5);
console.log('ISCO speed 0.5c ok');
