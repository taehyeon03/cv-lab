const test = require('node:test');
const assert = require('node:assert/strict');
const SEG = require('../src/lib5.js');
const WS3D = require('../src/ws3d.js');
const e = WS3D.terrain();

test('edge strength row matches Fig 5-16 (0 0 0 4 2 1 1 0 4 2 1 1 2 0 0 -), borders are walls', () => {
  assert.deepEqual(e.slice(1, 15), [0, 0, 4, 2, 1, 1, 0, 4, 2, 1, 1, 2, 0, 0]);
  assert.equal(e[0], Infinity); assert.equal(e[15], Infinity);
});
test('flooding reproduces the slide timeline', () => {
  const F = WS3D.flood(e, SEG), lakes = fr => [...new Set(fr.lab.filter(Boolean))].sort();
  assert.deepEqual(lakes(F[0]), [1, 2, 4]);          // level 1: basins 1, 2, 4
  assert.deepEqual(lakes(F[1]), [1, 2, 3, 4]);       // level 2: basin 3 appears
  assert.deepEqual(F[2].dam.map((d, i) => d ? i : -1).filter(i => i >= 0), [12]); // level 3: dam at 12
  assert.deepEqual(F[4].dam.map((d, i) => d ? i : -1).filter(i => i >= 0), [3, 8, 12]);
  assert.deepEqual(F[4].lab.map((v, i) => (F[4].dam[i] ? 'D' : v)).join(''), '011D2222D333D440');
});
test('priority-queue replay ends with the same basins and dams', () => {
  const Q = WS3D.queueSteps(e, SEG), last = Q.at(-1), F = WS3D.flood(e, SEG)[4];
  const dams = Q.filter(s => s.kind === 'pop' && s.got === 0).map(s => s.x).sort((a, b) => a - b);
  assert.deepEqual(dams, [3, 8, 12]);
  last.lab.forEach((v, i) => { if (!F.dam[i]) assert.equal(v, F.lab[i]); });
  assert.deepEqual(Q.filter(s => s.kind === 'pop').map(s => s.x), [6, 5, 9, 12, 4, 3, 8]);
});
