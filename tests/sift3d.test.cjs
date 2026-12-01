const test = require('node:test');
const assert = require('node:assert/strict');
const CV = require('../src/lib.js');
const Sift3D = require('../src/sift3d.js');
const close = (a, b, eps = 1e-10) => assert(Math.abs(a - b) < eps, `${a} != ${b}`);
for (const kind of ['bright', 'mixed']) {
  const model = Sift3D.createModel(Sift3D.sample(kind), CV);
  test(`${kind}: six equal-size Gaussians produce five signed DoGs by subtraction`, () => {
    assert.equal(model.pyramid.length, 2);
    for (const O of model.pyramid) {
      assert.equal(O.gauss.length, 6); assert.equal(O.dog.length, 5);
      const expected = 64 / (2 ** O.o);
      O.gauss.forEach(g => { assert.equal(g.length, expected); assert.equal(g[0].length, expected); });
      for (let i = 0; i < 5; i++) for (let y = 0; y < expected; y++) for (let x = 0; x < expected; x++) close(O.dog[i][y][x], O.gauss[i+1][y][x] - O.gauss[i][y][x]);
    }
  });
  test(`${kind}: octave starts from sigma 3.2 sampled at even positions`, () => {
    const O = model.pyramid;
    close(O[0].sig[3], 3.2); close(O[0].sig[3] / 2, O[1].sig[0]);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) close(O[1].gauss[0][y][x], O[0].gauss[3][2*y][2*x]);
    close((2 ** (1/3)) ** 3, 2);
  });
  test(`${kind}: exact 9+8+9 neighbors agree with detector; adjacent location is rejected`, () => {
    assert(model.candidates.length >= 2);
    for (const k of model.candidates) {
      const n = Sift3D.neighborhood(model.pyramid, k);
      assert.equal(n.cells.length, 26);
      assert.deepEqual([-1,0,1].map(d=>n.cells.filter(c=>c.d===d).length), [9,8,9]);
      assert.equal(new Set(n.cells.map(c=>[c.d,c.dy,c.dx].join(','))).size,26);
      assert(!n.cells.some(c=>c.d===0&&c.dy===0&&c.dx===0));
      assert.equal(n.type, CV.dogExtremum(model.pyramid[k.o].dog,k.i,k.y,k.x));
      assert.equal(n.type,k.type);
    }
    const k=model.candidate;
    assert.equal(Sift3D.neighborhood(model.pyramid,{...k,x:k.x+2}).type,0);
    assert(model.frames.some(f=>f.phase==='neighbors'&&f.done===0));
    assert(model.frames.some(f=>f.phase==='neighbors'&&f.done===26));
    assert.equal(model.frames.at(-1).phase,'result');
  });
}
test('a neighbor tied with the center is not a strict extremum',()=>{
  const dog=Array.from({length:5},()=>Array.from({length:5},()=>Array(5).fill(1)));
  const n=Sift3D.neighborhood([{dog}],{o:0,i:2,y:2,x:2});
  assert.equal(n.type,0);assert.equal(n.smaller,0);assert.equal(n.larger,0);
});
