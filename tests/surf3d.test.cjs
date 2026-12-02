const test = require('node:test');
const assert = require('node:assert/strict');
const CV = require('../src/lib.js');
const Surf3D = require('../src/surf3d.js');
const close = (a, b, eps = 1e-12) => assert(Math.abs(a - b) < eps, `${a} != ${b}`);

for (const kind of ['bright', 'mixed']) {
  const model = Surf3D.createModel(Surf3D.sample(kind), CV);
  test(`${kind}: four same-size det(H) maps from growing masks 9, 15, 21, 27`, () => {
    assert.deepEqual(model.sizes, [9, 15, 21, 27]);
    assert.equal(model.maps.length, 4);
    model.maps.forEach(m => { assert.equal(m.length, 72); assert.equal(m[0].length, 72); });
  });
  test(`${kind}: per-pixel responses reproduce the det(H) map`, () => {
    for (const k of model.candidates) {
      const r = Surf3D.responses(model.ii, k.L, k.y, k.x, CV);
      close(r.det, model.maps[k.l][k.y][k.x]);
      close(r.det, r.dyy * r.dxx - (0.9 * r.dyx) ** 2);
    }
  });
  test(`${kind}: the small blob peaks at 15, the large one at 21 (dark blob is a maximum too)`, () => {
    const at = model.candidates.map(k => [k.L, k.x, k.y]).sort();
    assert.deepEqual(at, [[15, 22, 24], [21, 47, 46]]);
  });
  test(`${kind}: 26 neighbors (9 + 8 + 9); a point two pixels away is rejected`, () => {
    for (const k of model.candidates) {
      const n = Surf3D.neighborhood(model.maps, k);
      assert.equal(n.cells.length, 26);
      assert.deepEqual([-1, 0, 1].map(d => n.cells.filter(c => c.d === d).length), [9, 8, 9]);
      assert.equal(n.type, 1);
      assert(k.v >= model.limit);
    }
    assert.equal(Surf3D.neighborhood(model.maps, { ...model.candidate, x: model.candidate.x + 2 }).type, 0);
    assert.equal(model.frames.at(-1).phase, 'result');
  });
}
test('integral-image lookups per det(H) do not depend on mask size', () => {
  for (const L of [9, 15, 21, 27, 51, 99]) assert.deepEqual(Surf3D.lookups(L, CV), { boxes: 10, reads: 40, distinct: 32 });
});
