const test = require('node:test');
const assert = require('node:assert/strict');
const SEG = require('../src/lib5.js');
const MSHand = require('../src/mshand.js');

test('every problem path matches the library mean shift and converges', () => {
  for (const b of MSHand.BANK) {
    const r = MSHand.solve(b.X, b.y0, b.h), lib = SEG.meanShiftPath(b.X.map(v => [v]), [b.y0], b.h).map(v => v[0]);
    assert.equal(r.at(-1).done, true, b.name);
    assert(r.length >= 3, b.name);
    r.forEach((t, i) => assert(Math.abs(t.y - lib[i]) < 1e-9, `${b.name} step ${i}`));
    r.forEach(t => assert(Number.isInteger(Math.round(t.next * 12)) && Math.abs(t.next * 12 - Math.round(t.next * 12)) < 1e-9));
  }
});
test('problem 1 follows the worked example: 0 → 0.5 → 5/6', () => {
  const r = MSHand.solve([0, 1, 1.5, 2, 5, 6], 0, 1);
  assert.deepEqual(r.map(t => t.count), [2, 3, 3]);
  assert(Math.abs(r[1].next - 5 / 6) < 1e-12);
});
test('Parzen p(x) = count / (n h) agrees with SEG.parzen1D', () => {
  for (const b of MSHand.BANK) for (const x of b.px) assert(Math.abs(MSHand.parzen(b.X, x, b.h).p - SEG.parzen1D(b.X, x, b.h)) < 1e-12);
  assert.equal(MSHand.parzen([0, 1, 1.5, 2, 5, 6], 1, 1).p, 4 / 6);
});
