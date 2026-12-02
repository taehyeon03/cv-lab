const test = require('node:test');
const assert = require('node:assert/strict');
const SEG = require('../src/lib5.js');
const N = require('../src/ncutassoc.js');

test('split ①: cut 12, assoc 42 and 44; split ②: cut 7, assoc 7 and 79', () => {
  const a = N.split(N.SPLITS[1].A), b = N.split(N.SPLITS[2].A);
  assert.deepEqual([a.cut, a.a1.total, a.a2.total], [12, 42, 44]);
  assert.deepEqual([b.cut, b.a1.total, b.a2.total], [7, 7, 79]);
  assert(a.ncut < b.ncut);
});
test('edge weights match the example grid (9 − distance) and SEG.ncut agrees', () => {
  const F = [[3, 7, 2, 2, 2], [3, 6, 9, 8, 1], [2, 8, 7, 4, 1], [1, 1, 4, 5, 4], [2, 2, 1, 1, 1]];
  const E = SEG.gridGraph(F), C = N.C;
  for (const [p, q, s] of N.EDGES) assert.equal(9 - E.find(e => (e.p === p && e.q === q) || (e.p === q && e.q === p)).w, s);
  assert.equal(E.filter(e => C.includes(e.p) && C.includes(e.q)).length, N.EDGES.length);
  const W = C.map(p => C.map(q => { const e = N.EDGES.find(([a, b]) => (a === p && b === q) || (a === q && b === p)); return e ? e[2] : 0; }));
  for (const k of [1, 2]) {
    const A = N.SPLITS[k].A.map(v => C.indexOf(v)), B = C.map((_, i) => i).filter(i => !A.includes(i));
    assert(Math.abs(SEG.ncut(W, A, B).ncut - N.split(N.SPLITS[k].A).ncut) < 1e-9);
  }
});
