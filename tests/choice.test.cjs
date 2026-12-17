const test = require('node:test');
const assert = require('node:assert/strict');
for (const unit of ['4a', '4b', '5a', '5b']) global['CHOICE' + unit.toUpperCase()] = require('../src/choice' + unit + '.js');
const { bank, chapters, cues, count, session, mockSession, written } = require('../src/choice.js');
const get = id => bank.find(q => q.id === id);
const correct = q => q.choices[q.answer];

test('Lecture questions are unique and have one keyed choice, a reference and a rationale', () => {
  assert.equal(bank.length, 112);
  assert.equal(new Set(bank.map(q => q.id)).size, bank.length);
  assert.equal(new Set(bank.map(q => q.prompt)).size, bank.length);
  for (const [chapter, items] of Object.entries(chapters)) {
    assert.equal(items.length, chapter === '4' ? 52 : 60);
    for (const q of items) {
      assert.ok(q.topic && q.prompt && q.why);
      assert.match(q.ref, chapter === '4' ? /^4강 \d+(~\d+)?쪽/ : /^5장 PDF \d+(~\d+)?쪽/);
      assert.equal(q.choices.length, 4);
      assert.equal(new Set(q.choices).size, 4);
      assert.ok(Number.isInteger(q.answer) && q.choices[q.answer]);
    }
  }
});

test('Prompts and answers stand alone without slide, equation or diagram references', () => {
  for (const q of bank) {
    const text = [q.prompt, ...q.choices, q.why].join(' ');
    assert.doesNotMatch(text, /교안|교재|강의|PDF|\d+쪽|(?:그림|표|알고리즘|예제)\s*\d+-\d+|식\s*\(\d+\.\d+\)|(?:앞|이전) 문제|위 그림|아래 표/, q.id);
    assert.ok(!q.grid && !q.grids && !q.table && !q.network && !q.path, q.id);
  }
});

test('Concept review requires neither arithmetic nor tracing a numerical example', () => {
  for (const q of bank) {
    assert.doesNotMatch(q.prompt, /얼마인가요|얼마일까요|계산하세요|구하세요|몇 개|몇 장|\d+\s*×\s*\d+|\d+\.\d+|꺼내는 순서/, q.id);
    assert.ok(q.choices.every(option => /[가-힣a-zA-Z]/.test(option)), q.id);
  }
});

test('Feature questions distinguish weighting, edge responses, suppression and scale', () => {
  assert.match(correct(get('harris-weight')), /중심에 가까운/);
  assert.match(correct(get('eigen-edge')), /하나만 크고/);
  assert.match(correct(get('locate-strict')), /억제/);
  assert.match(correct(get('scalespace-axis')), /위치를 고정/);
  assert.match(correct(get('surf-growth')), /두 배/);
});

test('Segmentation concepts distinguish assignment, merging, affinity and basin conflicts', () => {
  assert.match(correct(get('kmeans-nearest')), /가장 가까운/);
  assert.match(correct(get('splitmerge-merge')), /합친 결과/);
  assert.match(correct(get('graph53-contrast')), /거리는 커지고 유사도는 작아/);
  assert.match(correct(get('ncut-degree')), /양 끝/);
  assert.match(correct(get('meanshift-refresh')), /새 중심/);
  assert.match(correct(get('watershed-priority')), /가장 낮은/);
  assert.match(correct(get('watershed-boundary')), /경계/);
});

test('Flow questions distinguish capacity, residual edges and minimum cuts', () => {
  assert.match(correct(get('graphcut-forward')), /S 쪽에서 T 쪽으로.*용량/);
  assert.match(correct(get('graphcut-limit')), /가장 작은 잔여 용량/);
  assert.match(correct(get('graphcut-reverse')), /취소/);
  assert.match(correct(get('graphcut-optimal')), /흐름은 최대.*절단은 최소/);
});

test('Retired calculations stay out of new sessions, notebooks and mock papers', () => {
  const { notebook } = require('../src/choice.js');
  const old = { 'harris-cross': 2, 'harris-shift': 0 };
  const answers = session(old);
  answers.select('all');
  assert.deepEqual(answers.serialize(), { 'harris-shift': 0 });
  assert.equal(answers.status(get('harris-weight')), '미응답');
  const saved = { 'harris-cross': {count: 2, last: 2, lastWrong: 2, at: 1} };
  assert.deepEqual(notebook(saved, old).items(), [get('harris-shift')]);
  const ids = ['harris-cross', ...bank.slice(0, 27).map(q => q.id)];
  const fresh = mockSession({ids, ...old}).state();
  assert.equal(fresh.done, 0);
  assert.equal(fresh.list.length, 28);
  assert.ok(fresh.list.every(q => q && q.id !== 'harris-cross'));
});

test('Grading the whole bank shares results across lessons and chapters', () => {
  const run = session();
  run.select('all');
  bank.forEach((q, i) => {
    run.go(i);
    run.grade(q.answer);
    run.grade((q.answer + 1) % 4);
  });
  assert.equal(run.state().done, bank.length);
  assert.equal(run.state().misses, 0);
  run.select('locate');
  assert.equal(run.state().done, count('locate'));
  run.reset();
  run.select('4');
  assert.equal(run.state().done, chapters[4].length - count('locate'));
  assert.equal(run.state().q.topic, 'locate');
  run.select('5');
  assert.equal(run.state().done, chapters[5].length);
});

test('Only incorrect answers enter review, stay hidden and persist until regraded', () => {
  const run = session({ obsolete: 0, 'harris-direction': 4, 'harris-shift': '0' });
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

test('Eleven written topics follow the announcement independently from recording cues', () => {
  const focus = cues.flatMap(c => c.ids);
  assert.equal(new Set(focus).size, 30);
  assert.equal(focus.length, count('focus'));
  for (const cue of cues) {
    assert.match(cue.at, /녹음 (\d+:)?\d\d:\d\d/);
    for (const id of cue.ids) assert.ok(get(id), id);
  }
  const run = session();
  run.select('exam');
  const exam = run.state().list;
  assert.deepEqual(exam, written.flatMap(g => g.items));
  assert.equal(new Set(exam).size, exam.length);
  const examples = ['eigen-edge','harris-response','locate-input','scalespace-axis','surf-growth',
    'splitmerge-subdivide','graph53-absence','kmeans-boundary','meanshift-refresh','watershed-plateau','graphcut-conservation'];
  assert.equal(written.length, examples.length);
  written.forEach((group, i) => {
    run.select(group.key);
    assert.ok(run.state().list.includes(get(examples[i])));
    assert.ok(group.items.every(q => chapters[i < 5 ? 4 : 5].includes(q)));
  });
  for (const id of ['sift-refine', 'otsu2-objective', 'snake-energy', 'graphcut-background', 'ncut-normalize']) {
    assert.ok(get(id) && !exam.includes(get(id)));
  }
});

test('Every paper covers all lessons with 14 questions per chapter and at most two per lesson', () => {
  const topics = new Set(bank.map(q => q.topic));
  for (let i = 0; i < 50; i++) {
    const { list } = mockSession().state();
    assert.equal(list.length, 28);
    assert.equal(new Set(list).size, 28);
    assert.deepEqual(new Set(list.map(q => q.topic)), topics);
    for (const topic of topics) assert.ok(list.filter(q => q.topic === topic).length <= 2);
    for (const items of Object.values(chapters)) assert.equal(list.filter(q => items.includes(q)).length, 14);
  }
});

test('Drafts are editable, survive reloads and do not reveal results until submission', () => {
  const run = mockSession();
  const list = run.state().list;
  run.grade(list[0].answer);
  run.grade((list[0].answer+1)%4);
  run.submit();
  assert.equal(run.state().score, null);
  assert.equal(run.status(list[0]), '선택');
  const resumed = mockSession(run.serialize());
  assert.deepEqual(resumed.state().list, list);
  assert.equal(resumed.state().index, 1);
  for (let i = 1; i < 28; i++) {
    resumed.go(i);
    resumed.grade(list[i].answer);
  }
  assert.equal(resumed.state().misses, 0);
  resumed.submit();
  assert.equal(resumed.state().score, 54);
  assert.equal(resumed.state().misses, 1);
  resumed.start(true);
  assert.deepEqual(resumed.state().list, [list[0]]);
  resumed.grade(list[0].answer);
  const after = mockSession(resumed.serialize());
  assert.equal(after.state().score, 54);
  assert.equal(after.state().misses, 0);
  assert.equal(after.state().drafting, false);
  assert.equal(mockSession({ ids: Array(28).fill('old') }).state().done, 0);
});

test('Progress persists by ID across the revised bank and reviews, with retired items ignored', () => {
  const run = session({ 'otsu2-pairs': 0, 'susan-score': 1, 'harris-response': get('harris-response').answer });
  assert.deepEqual(Object.keys(run.serialize()), ['harris-response']);
  run.select('written8');
  const q = run.state().q;
  run.grade((q.answer + 1) % 4);
  run.select('focus');
  assert.equal(run.state().done, 2);
  run.start(true);
  assert.deepEqual(run.state().list, [q]);
  run.grade(q.answer);
  run.select('kmeans');
  assert.equal(run.state().done, 1);
  assert.equal(run.state().misses, 0);
  run.select('written8');
  run.reset();
  run.select('focus');
  assert.equal(run.state().done, 1);
  assert.equal(run.status(get('harris-response')), '정답');
});

test('First learner keeps the anonymous slots and switching names restores the right records', () => {
  const { learnerProfile } = require('../src/choice.js');
  const guest = learnerProfile(null, null);
  const first = learnerProfile(guest, '  학생1 ');
  assert.equal(first.active, '학생1');
  assert.equal(first.suffix, '');
  const second = learnerProfile(first, '학생2');
  assert.notEqual(second.suffix, first.suffix);
  assert.deepEqual(learnerProfile(second, null), second);
  assert.equal(learnerProfile(second, '학생1').suffix, '');
  assert.equal(learnerProfile(second, '학생1').names.length, 2);
});

test('Notebook keeps distinct misses and corrections even after reset or reload', () => {
  const { notebook } = require('../src/choice.js');
  const book = notebook();
  const run = session(null, null, book.record);
  run.select('all');
  const q = bank[0], other = bank[1];
  const wrong = (q.answer + 1) % 4;
  run.grade(wrong);
  run.grade(wrong);
  assert.equal(book.get(q).count, 1);
  run.start(true);
  run.grade(wrong);
  run.start(true);
  run.grade(q.answer);
  run.start();
  run.go(1);
  run.grade(other.answer);
  assert.equal(book.items().length, 1);
  assert.equal(book.get(q).lastWrong, wrong);
  assert.equal(book.get(q).last, q.answer);
  run.reset();
  const restored = notebook(book.serialize(), run.serialize());
  assert.equal(restored.get(q).count, 2);
  assert.equal(restored.get(q).last, q.answer);
  const legacy = notebook(null, {[q.id]:wrong}, {ids:[other.id], score:null, [other.id]:(other.answer+1)%4});
  assert.deepEqual(legacy.items(), [q]);
  assert.equal(legacy.get(q).at, 0);
});

test('Mock choices are recorded on submission only and a correction does not erase a miss', () => {
  const { notebook } = require('../src/choice.js');
  const book = notebook();
  const run = mockSession(null, book.record);
  const [first] = run.state().list;
  run.state().list.forEach((q,i) => { run.go(i); run.grade((q.answer+1)%4); if (i) run.grade(q.answer); });
  assert.equal(book.items().length, 0);
  run.submit();
  run.submit();
  assert.deepEqual(book.items(), [first]);
  assert.equal(book.get(first).count, 1);
  run.start(true);
  run.grade(first.answer);
  assert.equal(book.get(first).last, first.answer);
  const saved = run.serialize();
  assert.deepEqual(notebook(book.serialize(), null, saved).items(), [first]);
  assert.equal(run.state().score, 54);
});

test('A new learner can open an empty notebook before answering any question', () => {
  const run = session();
  run.select('mistakes', []);
  assert.equal(run.state().selected, null);
  assert.equal(run.state().list.length, 0);
});
