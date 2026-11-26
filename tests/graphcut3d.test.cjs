const test = require('node:test');
const assert = require('node:assert/strict');
global.SEG = require('../src/lib5.js');
const { execution } = require('../src/graphcut3d.js');
const image = [[2, 8, 3], [2, 7, 9], [1, 1, 2]];
const seeds = [[0, 'O', 0], [0, 0, 0], [0, 0, 'B']];
const po = [.01, .01, .01, .03, .01, .01, .02, .3, .4, .2];
const pb = [.05, .35, .35, .15, .04, .02, .01, .01, .01, .01];
const near = (a, b) => assert(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

for (const lambda of [.1, 1, 5]) for (const sigma of [.5, 1, 4]) {
  test(`Figure 5-22 trace conserves flow and reaches the true minimum (λ=${lambda}, σ=${sigma})`, () => {
    const result = SEG.graphCutImage(image, seeds, { lambda, sigma, pObj: v => po[v], pBg: v => pb[v] });
    const { frames, trace, capacity } = execution(result);
    near(trace.total, result.flow);
    let total = 0;
    for (const frame of frames) {
      if (frame.phase === 'path') {
        const residual = frame.path.slice(1).map((v, i) => capacity[frame.path[i]][v] - frame.f[frame.path[i]][v]);
        assert(residual.every(v => v > 0));
        near(Math.min(...residual), frame.bottleneck);
      }
      if (frame.phase !== 'send') continue;
      near(frame.total, total + frame.bottleneck); total = frame.total;
      for (let u = 0; u < 11; u++) for (let v = 0; v < 11; v++) {
        assert(frame.f[u][v] <= capacity[u][v] + 1e-8);
        near(frame.f[u][v], -frame.f[v][u]);
      }
      for (let u = 0; u < 9; u++) near(frame.f[u].reduce((a, b) => a + b, 0), 0);
    }
    const energy = mask => result.tlinks.reduce((sum, t) => sum + ((mask >> t.p & 1) ? t.wT : t.wS), 0)
      + result.nlinks.reduce((sum, [p, q, w]) => sum + (((mask >> p & 1) !== (mask >> q & 1)) ? w : 0), 0);
    const minimum = Math.min(...Array.from({ length: 512 }, (_, mask) => energy(mask)));
    near(minimum, trace.total);
    near(trace.cutEdges.reduce((sum, [, , capacity]) => sum + capacity, 0), trace.total);
    assert.equal(trace.reach[1], true); assert.equal(trace.reach[8], false);
    assert.equal(frames.at(-1).phase, 'image');
    assert.equal(frames.at(-3).phase, 'reach');
  });
}
