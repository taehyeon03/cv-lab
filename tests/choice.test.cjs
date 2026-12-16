const test = require('node:test');
const assert = require('node:assert/strict');
const CV = require('../src/lib.js');
for (const unit of ['4a', '4b', '5a', '5b']) global['CHOICE' + unit.toUpperCase()] = require('../src/choice' + unit + '.js');
const { bank, chapters, session } = require('../src/choice.js');
const get = id => bank.find(q => q.id === id);

test('Lecture questions are unique and have one keyed choice, a reference and a rationale', () => {
  assert.equal(bank.length, 88);
  assert.equal(new Set(bank.map(q => q.id)).size, bank.length);
  assert.equal(new Set(bank.map(q => q.prompt)).size, bank.length);
  for (const [chapter, items] of Object.entries(chapters)) {
    assert.equal(items.length, 44);
    for (const q of items) {
      assert.ok(q.topic && q.prompt && q.why);
      assert.match(q.ref, chapter === '4' ? /^4강 \d+(~\d+)?쪽/ : /^5장 PDF \d+(~\d+)?쪽/);
      assert.equal(q.choices.length, 4);
      assert.equal(new Set(q.choices).size, 4);
      assert.ok(Number.isInteger(q.answer) && q.choices[q.answer]);
      if (q.grid) for (const row of q.grid) assert.equal(row.length, q.grid.length);
    }
  }
});

test('Grid examples agree with classroom operators', () => {
  const correct = q => q.choices[q.answer];
  const grad = get('harris-gradient'), a = CV.harris(grad.grid);
  assert.equal(correct(grad), '(' + a.dy[1][1] + ', ' + a.dx[1][1].toString().replace('-', '−') + ')');
  const mixed = get('hessian-mixed'), H = CV.hessian(mixed.grid, 0);
  assert.equal(Number(correct(mixed)), H.dyx[1][1]);
  assert.equal(correct(get('hessian-scores')), [H.det[1][1], H.lap[1][1]].join(', '));
  const susan = get('susan-threshold');
  assert.equal(Number(correct(susan)), CV.usanArea(susan.grid, 1, 1, 2));
  const nms = get('locate-neighbors');
  assert.deepEqual(CV.localMax(nms.grid, 5, 4), [[1, 1, 7]]);
  assert.deepEqual(CV.localMax(nms.grid, 5, 8), []);
  assert.match(correct(nms), /4개를 쓸 때만/);
});

test('Grading 88 different questions shares results across lessons and chapters', () => {
  const run = session();
  run.select('all');
  bank.forEach((q, i) => {
    run.go(i);
    run.grade(q.answer);
    run.grade((q.answer + 1) % 4);
  });
  assert.equal(run.state().done, 88);
  assert.equal(run.state().misses, 0);
  run.select('locate');
  assert.equal(run.state().done, 3);
  run.reset();
  run.select('4');
  assert.equal(run.state().done, 41);
  assert.equal(run.state().q.topic, 'locate');
  run.select('5');
  assert.equal(run.state().done, 44);
});

test('Only incorrect answers enter review, stay hidden and persist until regraded', () => {
  const run = session({ obsolete: 0, 'harris-gradient': 4, 'harris-shift': '0' });
  run.select('all');
  assert.equal(run.state().done, 0);
  run.grade(-1);
  assert.equal(run.state().done, 0);
  run.grade((bank[0].answer + 1) % 4);
  run.go(1);
  run.grade(bank[1].answer);
  run.start(true);
  assert.deepEqual(run.state().list, [bank[0]]);
  assert.equal(run.state().selected, null);
  const restored = session(run.serialize());
  restored.select('all');
  assert.equal(restored.state().misses, 1);
  assert.equal(restored.state().index, 2);
  run.grade(bank[0].answer);
  run.start();
  assert.equal(run.state().misses, 0);
  assert.equal(run.state().done, 2);
});
