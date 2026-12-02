const test = require('node:test');
const assert = require('node:assert/strict');
const SEG = require('../src/lib5.js');
const MSTHand = require('../src/msthand.js');
const run = b => MSTHand.evaluate(MSTHand.F, b.A, b.B, b.k, SEG);

test('notebook example: intra 2 and 4, mult_intra 2.2, diff 1 (v7–v8) → merge', () => {
  const r = run(MSTHand.BANK[0]);
  assert.equal(r.intraA, 2); assert.equal(r.intraB, 4);
  assert(Math.abs(r.mult - 2.2) < 1e-9); assert.equal(r.diff, 1); assert.equal(r.D, false);
});
test('k changes the verdict for the same pair (problems 2 and 3)', () => {
  assert.equal(run(MSTHand.BANK[1]).D, true);
  assert.equal(run(MSTHand.BANK[2]).D, false);
});
test('every bank component is connected and diff uses edges between the two sets', () => {
  for (const b of MSTHand.BANK) {
    const r = run(b);
    assert(r.a.connected && r.b.connected, b.name);
    assert(r.between.length > 0, b.name);
    r.between.forEach(e => assert(b.A.includes(e.p) !== b.A.includes(e.q)));
  }
  assert.equal(run(MSTHand.BANK[3]).diff, 3);
});
