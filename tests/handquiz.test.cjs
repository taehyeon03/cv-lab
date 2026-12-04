const test=require('node:test');
const assert=require('node:assert/strict');
const CV=require('../src/lib.js'),SEG=require('../src/lib5.js');
global.HandQuiz=require('../src/handquiz.js');
const QUIZ=require('../src/quiz.js');
const rng=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const near=(a,b,e=1e-8)=>assert(Math.abs(a-b)<e,`${a} != ${b}`);
const answerMatrix=q=>{let i=0;return Array.from({length:q.answerGrid.rows},(_,y)=>Array.from({length:q.answerGrid.cols},(_,x)=>q.answerGrid.positions.some(([j,k])=>j===y&&k===x)?q.answers[i++]:null));};
for(const type of Object.keys(HandQuiz.names))test(`${type}: complete answer keys, working grading, and matching grid blanks`,()=>{
 for(let seed=1;seed<=12;seed++){
  const q=QUIZ.generate(type,'easy',rng(seed));
  assert(q.answers.length>0);assert.equal(q.answers.length,q.labels.length);assert(q.answers.every(Number.isFinite));assert(q.steps.length>0);assert.equal(q.predicted,true);
  assert(QUIZ.grade(q,q.answers.map(String)).every(r=>r.correct));
  assert(QUIZ.grade(q,q.answers.map(n=>String(n+1))).every(r=>!r.correct));
  assert(QUIZ.grade(q,q.answers.map(()=>'' )).every(r=>!r.valid));
  if(q.answerGrid){assert.equal(q.solutionGrids[0].cells.flat().filter(v=>v!==null).length,q.answerGrid.positions.length);assert.deepEqual(answerMatrix(q),q.solutionGrids[0].cells);}
 }
});
test('Hessian exercises agree with CV.hessian rather than a separate answer formula',()=>{
 for(let seed=1;seed<30;seed++){
  const q=HandQuiz.generate('hessianGrid','easy',rng(seed)),H=CV.hessian(q.grids[0].cells,0);
  assert.deepEqual(q.answers,[H.dyy[1][1],H.dxx[1][1],H.dyx[1][1],H.det[1][1],H.lap[1][1]]);
 }
});
test('SUSAN uses exactly 37 active cells, includes its nucleus, and matches the site engine',()=>{
 for(let seed=1;seed<30;seed++){
  const q=HandQuiz.generate('susanGrid','easy',rng(seed)),a=q.grids[0].cells.map(row=>row.map(v=>v??0));
  assert.equal(q.answerGrid.positions.length,37);
  assert.equal(answerMatrix(q)[3][3],1);
  assert.equal(q.answers[37],CV.usanArea(a,3,3,10));
  assert.equal(q.answers[38],CV.susan(a,10,18,37).C[3][3]);
 }
});
test('LoG pair convention, strict NMS ties, and hysteresis match existing algorithms',()=>{
 for(let seed=1;seed<30;seed++){
  let q=HandQuiz.generate('zeroCross','easy',rng(seed));const z=CV.zcAt(q.grids[0].cells,1,1,4);assert.deepEqual(q.answers,[...z.pairs.map(p=>+p.pass),+z.edge]);
  q=HandQuiz.generate('nmsCenter','easy',rng(seed));const D=Array.from({length:3},()=>Array(3).fill(0));D[1][1]=q.prompt.includes('90도')?CV.edgeDir8(1,0):CV.edgeDir8(0,1);assert.equal(q.answers[2],CV.nms(q.grids[0].cells,D)[1][1]);
 }
 const q=HandQuiz.generate('cannyGrid'),out=CV.hysteresis(q.grids[0].cells,3,8).slice(1,6).map(row=>row.slice(1,6));assert.deepEqual(answerMatrix(q),out);
});
test('dilation and integral-image exercises match the image operations',()=>{
 for(let seed=1;seed<15;seed++){
  let q=HandQuiz.generate('morphGrid','easy',rng(seed));const se=[[0,0],[-1,0],[1,0],[0,-1],[0,1]].map(([y,x])=>({y,x,v:0}));const out=CV.morph(q.grids[0].cells,se,'dilate').slice(1,4).map(row=>row.slice(1,4));assert.deepEqual(answerMatrix(q),out);
  q=HandQuiz.generate('integralGrid','easy',rng(seed));const ii=CV.integral(q.grids[0].cells);assert.deepEqual(answerMatrix(q),ii.slice(1).map(r=>r.slice(1)));assert.equal(q.answers.at(-1),CV.boxSum(ii,1,1,2,3));
 }
});
test('k-means rounds match the shared clustering engine',()=>{
 for(let seed=1;seed<10;seed++){
  const q=HandQuiz.generate('kmeansHand','easy',rng(seed));const X=q.given.split('\n').map(s=>s.match(/\(([^)]+)\)/)[1].split(',').map(Number));const result=SEG.kmeans(X,2,[0,1]);
  assert.deepEqual(q.answers.slice(0,6),result.trace[1].assign.map(v=>v+1));
  q.answers.slice(6,10).forEach((v,i)=>near(v,result.trace[2].Z.flat()[i]));
  q.answers.slice(10).forEach((v,i)=>near(v,result.Z.flat()[i]));
 }
});
test('small graph-cut answer reaches an independently computed maximum flow',()=>{
 for(let seed=1;seed<10;seed++){
  const q=HandQuiz.generate('graphcutHand','easy',rng(seed)),s=q.answers[2];const C=[[0,3*s,2*s,0],[0,0,s,2*s],[0,0,0,3*s],[0,0,0,0]];
  near(SEG.maxflow(C,0,3).total,q.answers[3]);
 }
});
test('fraction parsing and rounded answers remain usable without accepting expressions',()=>{
 const q=HandQuiz.generate('meanShiftHand');assert(QUIZ.grade(q,['1/2','5/6','0.833']).every(r=>r.correct));
 for(const s of ['1/0','2+3','NaN','Infinity'])assert.equal(QUIZ.parseAnswer(s),null);
});
