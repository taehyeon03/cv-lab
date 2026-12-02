const test = require('node:test');
const assert = require('node:assert/strict');
const CV = require('../src/lib.js');
const S = require('../src/surfwalk.js');
const close = (a, b, eps = 1e-9) => assert(Math.abs(a - b) < eps, `${a} != ${b}`);

test('9×9 box weights match the site masks (Fig 4-18) and sum to zero', () => {
  const yy = S.grid9((x, y) => S.boxWeight('yy', x, y)), xy = S.grid9((x, y) => S.boxWeight('xy', x, y)), xx = S.grid9((x, y) => S.boxWeight('xx', x, y));
  assert.deepEqual(yy, CV.surfMask(9, 'yy'));
  assert.deepEqual(xx, CV.surfMask(9, 'xx'));
  assert.deepEqual(xy, CV.surfMask(9, 'yx'));
  assert.equal(S.sum(yy), 0); assert.equal(S.sum(xy), 0);
  assert.equal(S.sum(S.grid9((x, y) => S.boxWeight('yy', x, y, -1))), 15);
});
test('box signs follow the continuous Gaussian second derivatives', () => {
  for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
    for (const k of ['yy', 'xx', 'xy']) { const b = S.boxWeight(k, x, y); if (b) assert.equal(Math.sign(b), Math.sign(S.gauss2(k, x, y)), `${k} at ${x},${y}`); }
  }
});
test('only the middle weight −2 makes a flat patch give zero and removes the lighting dependence', () => {
  for (const b of [40, 120, 200]) { close(S.dyyResponse(-2, b), 0); close(S.dyyResponse(-2, b, 60), 1800); }
  assert.notEqual(S.dyyResponse(-1, 80, 60), S.dyyResponse(-1, 180, 60));
});
test('0.9 comes from the Frobenius-norm ratio', () => {
  for (const l of [3, 5, 7, 9]) {
    const L = 3 * l, n = S.boxNorms(l);
    close(n.yy, S.frob(CV.surfMask(L, 'yy'))); close(n.xy, S.frob(CV.surfMask(L, 'yx')));
    close(S.weightFor(l), (1 / Math.sqrt(3)) * n.yy / n.xy);
  }
  close(S.weightFor(3), Math.sqrt(5 / 6)); assert.equal(S.weightFor(3).toFixed(3), '0.913');
  assert(Math.abs(S.sampledRatio() - 1 / Math.sqrt(3)) < 1e-3);
});
test('Dyy from two boxes equals the masked sum', () => {
  const img = S.blobImage(), ii = S.integral(img), m = CV.surfMask(15, 'yy');
  let direct = 0; for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) direct += m[j + 7][i + 7] * img[60 + j][72 + i];
  close(S.dyyTwoBoxes(ii, 60, 72, 5), direct, 1e-9);
});
test('larger blobs peak at larger filter sizes', () => {
  const img = S.blobImage(), ii = CV.integral(img), sizes = [9, 15, 21, 27, 39, 51];
  const peaks = S.BLOBS.map(b => { const v = sizes.map(L => CV.surfDet(ii, L, img.length, img[0].length)[b.y][b.x]); return sizes[v.indexOf(Math.max(...v))]; });
  for (let k = 1; k < peaks.length; k++) assert(peaks[k] > peaks[k - 1], peaks.join(','));
});
test('orientation follows the edge direction', () => {
  for (const th of [0, 35, 120, 250]) {
    const { best } = S.bestOrientation(S.haarSamples(S.orientPatch(th, 0)));
    const d = Math.abs(((best.ang - th + 540) % 360) - 180);
    assert(d < 8, `theta ${th}: got ${best.ang}`);
  }
});
test('descriptor: 64-d, unit length, brightness/contrast invariant, textbook patterns', () => {
  const p = S.descPatch('mixed'), a = S.descriptor(p), b = S.descriptor(p, 1.7, 40);
  assert.equal(a.unit.length, 64); close(Math.hypot(...a.unit), 1);
  a.unit.forEach((v, i) => close(v, b.unit[i], 1e-9));
  const flat = S.descriptor(S.descPatch('flat')); assert(flat.raw.every(v => Math.abs(v) < 1e-6));
  const st = S.descriptor(S.descPatch('stripes')).sub[5], rp = S.descriptor(S.descPatch('ramp')).sub[5];
  assert(st[2] > 5 * Math.abs(st[0]), 'stripes: Σ|dx| ≫ |Σdx|');
  close(rp[0], rp[2], 1e-6); assert(rp[0] > 0);
});
