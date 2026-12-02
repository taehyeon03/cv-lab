const test = require('node:test');
const assert = require('node:assert/strict');
const KMHand = require('../src/kmhand.js');

test('user example: 2,3,4,10,11,12 from (3,4) → centres 2.5 and 9.25, then 3 and 11', () => {
  const r = KMHand.solve([2, 3, 4, 10, 11, 12], [3, 4]);
  assert.deepEqual(r[0].assign, [0, 0, 1, 1, 1, 1]);
  assert.deepEqual(r[0].next, [2.5, 9.25]);
  assert.deepEqual(r[1].assign, [0, 0, 0, 1, 1, 1]);
  assert.deepEqual(r[1].next, [3, 11]);
  assert.equal(r.at(-1).done, true);
});
test('every bank problem is hand-solvable: integer points, no ties, ≤ 3 rounds, converges', () => {
  for (const b of KMHand.BANK) {
    const r = KMHand.solve(b.X, b.Z);
    assert(b.X.every(Number.isInteger));
    assert.equal(KMHand.hasTie(r), false, b.name);
    assert(r.length <= 3, b.name);
    assert.equal(r.at(-1).done, true, b.name);
    r.forEach(t => t.next.forEach(z => assert(Number.isInteger(z * 20), `${b.name}: ${z}`)));
  }
});
test('answers accept fractions and decimals', () => {
  assert.equal(KMHand.parse('37/4'), 9.25);
  assert.equal(KMHand.parse(' 9.25 '), 9.25);
  assert(Number.isNaN(KMHand.parse('')));
});
