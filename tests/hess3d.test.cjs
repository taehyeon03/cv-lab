const test = require('node:test');
const assert = require('node:assert/strict');
const CV = require('../src/lib.js');
const Hess3D = require('../src/hess3d.js');
const close = (a, b, eps = 1e-9) => assert(Math.abs(a - b) < eps, `${a} != ${b}`);
const model = Hess3D.createModel(Hess3D.sample(), CV);
const P = Object.fromEntries(model.points.map(p => [p.id, Hess3D.at(model, p.y, p.x, CV)]));

test('trace is the diagonal sum and det the product minus off-diagonal squared, at every pixel', () => {
  for (let y = 0; y < 64; y += 3) for (let x = 0; x < 64; x += 3) {
    const v = Hess3D.at(model, y, x, CV);
    close(v.trace, v.dyy + v.dxx);
    close(v.det, v.dyy * v.dxx - v.dyx ** 2);
    close(v.l1 + v.l2, v.trace, 1e-6);
    close(v.l1 * v.l2, v.det, 1e-6);
  }
});
test('blob: both respond strongly (trace negative valley, det positive peak)', () => {
  assert(P.blob.nt <= -0.9); assert(P.blob.nd >= 0.9);
});
test('edge: trace responds but det is ~0', () => {
  assert(Math.abs(P.edge.nt) >= Hess3D.THR); assert(Math.abs(P.edge.nd) < 0.05);
  assert.match(Hess3D.verdict(P.edge), /det ≈ 0/);
});
test('corner: det responds; flat: neither', () => {
  assert(P.corner.nd >= Hess3D.THR);
  assert(Math.abs(P.flat.nt) < 0.05 && Math.abs(P.flat.nd) < 0.05);
});
test('more pixels pass the threshold for trace than det (edge lines)', () => {
  assert(model.counts.trace > model.counts.det);
});
