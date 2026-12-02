const test = require('node:test');
const assert = require('node:assert/strict');
const SW = require('../src/surfwalk.js');
const S3 = require('../src/surfanim.js');
const close = (a, b, eps = 1e-9) => assert(Math.abs(a - b) < eps, `${a} != ${b}`);

test('box morph ends exactly on the SURF masks and starts flat', () => {
  for (const k of ['yy', 'xy']) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
    close(S3.boxHeight(k, x, y, 1), SW.boxWeight(k, x, y, -2));
    close(S3.boxHeight(k, x, y, 0), 0);
  }
  close(S3.boxSumAt('yy', 1), 0);
  close(S3.boxSumAt('yy', S3.beatTarget(S3.SCENES[0], 2)), 15, 1e-6);
});
test('continuous stage puts −2 at the centre of Gyy', () => close(S3.boxHeight('yy', 0, 0, S3.BOX_BEATS[1] - 0.001), -2, 1e-6));
test('integral scene: four lookups equal the direct sum, sweep covers all cells', () => {
  const M = S3.integralModel();
  assert.equal(M.D - M.B - M.C + M.A, M.direct);
  assert.equal(S3.integralMix(0, 0.1), 0); assert.equal(S3.integralMix(63, 0.6), 1);
});
test('scale timeline visits every filter size in order', () => {
  S3.SCALE_L.forEach((L, i) => close(S3.scaleIndex(S3.beatTarget(S3.SCENES[2], i)), i, 1e-9));
  let prev = -1; for (let t = 0; t <= 1; t += 0.01) { const u = S3.scaleIndex(t); assert(u >= prev - 1e-12); prev = u; }
});
test('orientation window sweeps a full turn', () => { assert.equal(S3.oriPhi(0), 0); close(S3.oriPhi(1), 360); });
test('beat targets land inside their beat', () => {
  for (const sc of S3.SCENES) if (sc.id !== 'scale') sc.beats.forEach((_, i) => assert.equal(S3.beatAt(sc, S3.beatTarget(sc, i)), i, `${sc.id} ${i}`));
});
