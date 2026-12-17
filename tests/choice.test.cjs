const test = require('node:test');
const assert = require('node:assert/strict');
const CV = require('../src/lib.js');
for (const unit of ['4a', '4b', '5a', '5b']) global['CHOICE' + unit.toUpperCase()] = require('../src/choice' + unit + '.js');
const SEG = require('../src/lib5.js');
const WS3D = require('../src/ws3d.js');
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
      if (q.grids) for (const g of q.grids) {
        assert.ok(g.title && g.cells.length);
        for (const row of g.cells) assert.equal(row.length, g.cells.length);
      }
      if (q.table) for (const row of q.table) assert.equal(row.length, q.table[0].length);
      if (q.grid) for (const row of q.grid) assert.equal(row.length, q.grid.length);
    }
  }
});

test('Grid examples agree with classroom operators', () => {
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
  const examples = ['eigen-roots','harris-c','locate-map','scalespace-extremum','surf-stride',
    'splitmerge-recursive','graph53-row','kmeans-reassign','meanshift-window','watershed-label','graphcut-network'];
  assert.equal(written.length, examples.length);
  written.forEach((group, i) => {
    run.select(group.key);
    assert.ok(run.state().list.includes(get(examples[i])));
    assert.ok(group.items.every(q => chapters[i < 5 ? 4 : 5].includes(q)));
  });
  for (const id of ['sift-refine', 'otsu2-objective', 'snake-sum', 'graphcut-probability', 'ncut-score']) {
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
  const run = session({ 'otsu2-pairs': 0, 'susan-score': 1, 'harris-c': get('harris-c').answer });
  assert.deepEqual(Object.keys(run.serialize()), ['harris-c']);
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
  assert.equal(run.status(get('harris-c')), '정답');
});

test('Harris, SUSAN and SURF use the indicated filters and thresholds', () => {
  const q = get('harris-moment');
  const h = CV.harris(get('harris-gradient').grid, { G: Array(3).fill([1, 1, 1]) });
  assert.deepEqual(q.grids.map(g => g.cells), [h.dy, h.dx]);
  assert.equal(correct(q), '(' + [h.p, h.q, h.r].map(m => m[1][1]).join(', ').replace('-', '−') + ')');
  const areaScore = (n, limit, base) => {
    let seen = 0;
    const grid = CV.SUSAN_MASK.map((row, y) => row.map((v, x) =>
      y === 3 && x === 3 || (v && ++seen < n) ? 1 : 0));
    return CV.susan(grid, 0, limit, base).C[3][3];
  };
  assert.equal(Number(correct(get('susan-proportions'))), areaScore(8, 10, 15));
  assert.equal(correct(get('susan-cutoff')), [18, 19].map(n => areaScore(n, 18, 28)).join(', '));
  for (const [dir, values] of [['yy', [4, 7, 6]], ['yx', get('surf-yx-sum').grid.flat()]]) {
    const sum = CV.surfBoxes(9)[dir].reduce((a, box, i) => a + box[4] * values[i], 0);
    assert.equal(sum, Number(correct(get('surf-' + dir + '-sum')).replace('−', '-')));
  }
  assert.equal(correct(get('surf-octave')), CV.surfSizes(2).join(', '));
});

test('The two-channel assignments and the quadtree order match the lessons', () => {
  const channel = get('kmeans-channels');
  const [r, g] = channel.grids.map(m => m.cells.flat());
  const x = r.map((v, i) => [v, g[i]]);
  const ids = SEG.kmeans(x, 2, [0, 1]).trace[1].assign.map(i => i + 1);
  assert.equal(correct(channel), '윗줄 ' + ids.slice(0, 2).join(', ') + ' / 아랫줄 ' + ids.slice(2).join(', '));
  const move = get('kmeans-reassign');
  const [names, red, green] = move.table.map(row => row.slice(1));
  const trace = SEG.kmeans(red.map((v, i) => [v, green[i]]), 2, [0, 1]).trace;
  assert.deepEqual(names.filter((_, i) => trace[1].assign[i] !== trace[3].assign[i]), [correct(move)]);
  const code = node => node.q ? node.mean * 2 : 1;
  const tree = get('splitmerge-codes'), root = SEG.splitMerge(tree.grid).root;
  assert.equal(correct(tree), code(root) + ' → (' + root.children.map(code).join(', ') + ')');
  const nested = get('splitmerge-recursive');
  const branch = SEG.splitMerge(nested.grid).root.children.find(child => !child.q);
  assert.equal(correct(nested), branch.children.map(code).join(', '));
});

test('Mean shift, the priority queue, the nine candidate totals and residual capacities agree with the answers', () => {
  const path = SEG.meanShiftPath([[0], [2], [4], [9]], [0], 3);
  assert.equal(Number(correct(get('meanshift-converge'))), path.at(-1)[0]);
  const terrain = WS3D.terrain(), steps = WS3D.queueSteps(terrain, SEG);
  const queue = get('watershed-pop');
  assert.deepEqual(queue.table[0].slice(1).map(i => terrain[i]), queue.table[1].slice(1));
  assert.equal(correct(queue), steps.filter(s => s.kind === 'pop').map(s => s.x).join(' → '));
  const snake = get('snake-sum');
  const totals = snake.grids.map(g => g.cells.flat()).reduce((x, y) => x.map((a, i) => a + y[i]));
  assert.deepEqual(totals.flatMap((v, i) => v === Math.min(...totals) ? [i] : []), [7]);
  assert.equal(correct(snake), '아래');
  for (const [id, total, edge] of [['graphcut-bottleneck', 0, 0], ['graphcut-residual', 5, 1]]) {
    const item = get(id), { capacity, nodes, flow } = item.path;
    assert.equal(nodes.length, capacity.length + 1);
    const remaining = capacity.map((v, i) => v - (flow ? flow[i] : 0));
    const delta = Math.min(...remaining);
    assert.equal(correct(item), [total + delta, remaining[edge] - delta].join(', '));
  }
});

test('New grids, scale selection, kernels and priority order match the lecture examples', () => {
  const peaks = CV.localMax(get('locate-map').grids[0].cells, 5, 4);
  assert.equal(correct(get('locate-map')), peaks.map(([y,x]) => '(' + (y+1) + ', ' + (x+1) + ')').join(', '));
  const [s, yy, xx] = get('scalespace-extremum').table.map(row => row.slice(1));
  const values = s.map((v,i) => v*v*Math.abs(yy[i]+xx[i]));
  assert.deepEqual(values, [7,12,9,0]);
  assert.equal(correct(get('scalespace-extremum')), 'σ=2, 응답 12');
  assert.equal(SEG.parzen1D([1,2,3,5,6,7,8,9,12,14],7,4), 6/40);
  assert.equal(correct(get('meanshift-parzen')), '6/40');
  const path = SEG.meanShiftPath([0,2,4,5,6,7,10].map(x => [x]), [4], 2);
  assert.equal(correct(get('meanshift-window')), path.slice(1,3).join(', '));
  const { lab, steps } = SEG.meyer([get('watershed-label').table[1].slice(1)], {trace:true});
  assert.deepEqual(lab[0], [1,1,0,2,2,2]);
  assert.deepEqual(steps.slice(1).map(st => st.x+1), [2,5,4,3]);
  assert.equal(correct(get('watershed-label')), '2 → 5, 댐 3');
  const E = SEG.gridGraph(get('graph53-row').grid);
  const row = [0,1,3,5,7].map(i => E.find(e => e.p === Math.min(4,i) && e.q === Math.max(4,i))?.w ?? '∞');
  assert.equal(correct(get('graph53-row')), row.join(', '));
});

test('Flow matches the forward cut even when incoming capacities are larger', () => {
  const item = get('graphcut-network');
  const {sa,sb,ab,at,bt} = item.network;
  const result = SEG.maxflow([[0,sa,sb,0],[0,0,ab,at],[0,0,0,bt],[0,0,0,0]],0,3);
  assert.deepEqual(result.reach, [true,true,false,false]);
  assert.equal(result.total, sb+ab+at);
  assert.ok(result.total < at+bt);
  assert.equal(correct(item), result.total + ', {s, a}');
  const reverse = get('graphcut-direction');
  assert.equal(+correct(reverse), reverse.network.sa+reverse.network.bt);
  const cap = [[0,7,2,0,0,0],[0,0,1,4,0,0],[0,0,0,0,4,0],
    [0,0,0,0,1,2],[0,0,0,0,0,5],[0,0,0,0,0,0]];
  const cut = SEG.maxflow(cap,0,5);
  assert.deepEqual(cut.reach,[true,true,false,true,false,false]);
  assert.equal(correct(get('graphcut-residual-set')), '{S, 1, 3}');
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
