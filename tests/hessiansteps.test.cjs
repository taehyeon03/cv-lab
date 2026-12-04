const test = require('node:test');
const assert = require('node:assert/strict');
const CV = require('../src/lib.js');
const HessianSteps = require('../src/hessiansteps.js');
const Hess3D = require('../src/hess3d.js');
const near=(a,b,e=1e-8)=>assert(Math.abs(a-b)<e,`${a} != ${b}`);
test('hand-computable patch gives different determinant and trace and a nonzero mixed term',()=>{
 const image=[[12,9,8],[6,5,6],[8,9,12]],H=CV.hessian(image,0);
 const t=HessianSteps.trace({image,H,sigma:0,y:1,x:1},CV);
 assert.deepEqual([t.dyy,t.dxx,t.dyx,t.det,t.lap],[8,2,2,12,10]);
 assert.equal(t.frames.find(f=>f.phase==='product').vars.product,16);
 assert.equal(t.frames.find(f=>f.phase==='square').vars.square,4);
 assert.equal(t.frames.find(f=>f.phase==='det').vars.det,12);
 assert.equal(t.frames.find(f=>f.phase==='lap').vars.lap,10);
});
test('trace and each displayed filter agree with the original Hessian engine, including borders',()=>{
 const image=Hess3D.sample();
 for(const sigma of [0,1,2]){
  const H=CV.hessian(image,sigma);
  const maps=Object.fromEntries(Object.entries(HessianSteps.MASKS).map(([k,m])=>[k,CV.correlate2D(H.g,m)]));
  for(const [y,x] of [[0,0],[16,16],[16,47],[38,10],[63,63]]){
   const t=HessianSteps.trace({image,H,sigma,y,x},CV);
   near(t.weighted,H.g[y][x]);
   for(const k of ['dyy','dxx','dyx']){near(t[k],H[k][y][x]);near(t[k],maps[k][y][x]);}
   near(t.lap,maps.lap[y][x]);near(t.det,H.det[y][x]);near(t.lap,H.lap[y][x]);
   const eig=CV.eig2(t.dyy,t.dyx,t.dxx);near(eig[0]*eig[1],t.det);near(eig[0]+eig[1],t.lap);
  }
 }
});
