// Each answer is keyed by question, so the chapter and lesson views share progress.
const ChoiceQuiz = (() => {
  const chapters = { 4: [...CHOICE4A, ...CHOICE4B], 5: [...CHOICE5A, ...CHOICE5B] };
  const bank = [...chapters[4], ...chapters[5]];
  // Recording cues are independent of the final announcement.
  const cues = [
    { at: '10월 6일 두 번째 녹음 1:11:05', ids: ['eigen-corner'] },
    { at: '10월 6일 두 번째 녹음 1:12:49', ids: ['harris-c'] },
    { at: '10월 27일 녹음 10:32', ids: ['susan-proportions', 'susan-cutoff'] },
    { at: '10월 29일 녹음 27:38', ids: ['sift-dog-speed'] },
    { at: '10월 29일 녹음 33:04', ids: ['sift-neighbors', 'sift-extrema'] },
    { at: '10월 29일 녹음 34:09', ids: ['sift-refine'],
      note: '교안의 식 (4.21)은 이미 조정한 i′를 사용합니다. 이 문제에서는 미세 조정의 목적을 확인하세요.' },
    { at: '10월 29일 녹음 35:25', ids: ['surf-integral', 'surf-yy-sum', 'surf-yx-sum', 'surf-response'] },
    { at: '10월 29일 녹음 36:47', ids: ['surf-octave', 'surf-middle'] },
    { at: '11월 3일 녹음 35:31', ids: ['otsu2-objective'],
      note: '두 임계값으로 세 부류를 나누는 원리와 부류 간 분산의 역할을 확인하세요.' },
    { at: '11월 3일 녹음 32:26 · 58:53',
      ids: ['kmeans-euclidean', 'kmeans-channels', 'kmeans-centroids', 'kmeans-reassign'] },
    { at: '11월 3일 녹음 1:09:33', ids: ['splitmerge-codes', 'splitmerge-recursive'] },
    { at: '11월 17일 두 번째 녹음 29:12', ids: ['meanshift-step', 'meanshift-converge'] },
    { at: '11월 24일 녹음 00:55', ids: ['watershed-insert', 'watershed-pop'] },
    { at: '11월 24일 녹음 50:15', ids: ['snake-terms'] },
    { at: '11월 24일 녹음 51:00', ids: ['snake-sum'],
      note: '수업에서도 각 항의 값이 주어졌을 때 다음 위치를 고르는 예를 들었습니다.' },
    { at: '11월 26일 녹음 07:51', ids: ['graphcut-bottleneck', 'graphcut-residual'] },
    { at: '11월 26일 녹음 37:33', ids: ['segcmp-generalization'] },
  ];
  const byId = new Map(cues.flatMap(cue => cue.ids.map(id => [id, cue])));
  const written = [
    ['2차 모멘트 행렬과 고유값', 'harris-gradient harris-window harris-cross harris-moment eigen-corner eigen-sum eigen-roots'],
    ['해리스 특징 가능성 계산', 'harris-c harris-from-eigen harris-candidates eigen-shortcut'],
    ['비최대 억제', 'locate-neighbors locate-tie locate-map'],
    ['정규 라플라시안과 극점 찾기', 'scalespace-norm scalespace-extremum scalespace-peak harlap-axes harlap-reject'],
    ['SURF 옥타브와 마스크 크기', 'surf-stride surf-octave surf-middle'],
    ['분할합병', 'splitmerge-codes splitmerge-recursive splitmerge-union'],
    ['영상의 그래프 표현', 'graph53-matrix graph53-count graph53-row graph53-similarity graph53-neighbors'],
    ['K-means 군집화', 'kmeans-euclidean kmeans-channels kmeans-centroids kmeans-reassign kmeans-stop kmeans-location'],
    ['민시프트', 'meanshift-density meanshift-step meanshift-window meanshift-converge meanshift-modes meanshift-position meanshift-smoothing'],
    ['워터셰드와 우선순위 큐', 'watershed-insert watershed-pop watershed-label watershed-fifo watershed-conflict'],
    ['최대 흐름과 최소 절단', 'graphcut-network graphcut-direction graphcut-bottleneck graphcut-residual graphcut-residual-set graphcut-capacity'],
  ].map(([title, ids], i) => ({ title, key: 'written' + (i + 1),
    items: ids.split(' ').map(id => bank.find(q => q.id === id)) }));
  const sets = {
    all: bank,
    focus: bank.filter(q => byId.has(q.id)),
    exam: written.flatMap(group => group.items),
    ...Object.fromEntries(written.map(group => [group.key, group.items])),
  };
  const questions = scope => Object.hasOwn(sets, scope) ? sets[scope] : chapters[scope] || bank.filter(q => q.topic === scope);
  const count = scope => scope === 'mock' ? 28 : questions(scope).length;
  const storageKey = 'cvlab.mcq.v1';
  const mockKey = 'cvlab.mock.v1';
  const learnerKey = 'cvlab.learners.v1';
  const mistakesKey = 'cvlab.mistakes.v1';

  // The first name labels the existing, anonymous browser records.
  function learnerProfile(saved, requested) {
    const names = Array.isArray(saved?.names) ? saved.names.filter(n => typeof n === 'string' && n.trim()) : [];
    const name = requested?.trim().slice(0, 24) || (names.includes(saved?.active) ? saved.active : names[0]) || '';
    if (name && !names.includes(name)) names.push(name);
    return { names, active: name, suffix: names.indexOf(name) > 0 ? ':' + name : '' };
  }

  // One record per question. A correction changes the latest answer but keeps the mistake.
  function notebook(saved, practice, paper) {
    const records = new Map();
    const valid = (q, v) => Number.isInteger(v) && v >= 0 && v < q.choices.length;
    function record(q, value, at = Date.now()) {
      const prev = records.get(q.id);
      if (!valid(q, value) || (!prev && value === q.answer)) return;
      const wrong = value !== q.answer;
      records.set(q.id, {
        count: (prev?.count || 0) + Number(wrong), last: value,
        lastWrong: wrong ? value : prev.lastWrong, at: wrong ? at : prev.at,
      });
    }
    for (const q of bank) {
      const row = saved?.[q.id];
      if (Number.isSafeInteger(row?.count) && row.count > 0 && valid(q, row.last) &&
          valid(q, row.lastWrong) && row.lastWrong !== q.answer) {
        records.set(q.id, row);
      } else {
        // Earlier versions kept only the latest choice, without an attempt date.
        if (practice?.[q.id] !== q.answer) record(q, practice?.[q.id], 0);
        if (Number.isInteger(paper?.score) && paper.ids?.includes(q.id) && paper[q.id] !== q.answer)
          record(q, paper[q.id], 0);
      }
    }
    const items = () => bank.filter(q => records.has(q.id)).sort((a,b) => {
      const x = records.get(a.id), y = records.get(b.id);
      return Number(x.last === a.answer) - Number(y.last === b.answer) || y.at - x.at;
    });
    return { record, items, get: q => records.get(q.id), serialize: () => Object.fromEntries(records) };
  }

  function shuffle(items) {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // Keep each lesson represented. The 14/14 split is a practice convention.
  function makePaper() {
    return Object.values(chapters).flatMap(items => {
      const groups = [...new Set(items.map(q => q.topic))].map(topic =>
        shuffle(items.filter(q => q.topic === topic)));
      const first = groups.map(group => group.pop());
      const extra = shuffle(groups.filter(group => group.length)).slice(0, 14 - first.length);
      return shuffle([...first, ...extra.map(group => group[0])]);
    });
  }

  function readAnswers(data) {
    const answers = new Map();
    for (const q of bank) {
      const value = data?.[q.id];
      if (Number.isInteger(value) && value >= 0 && value < q.choices.length) answers.set(q.id, value);
    }
    return answers;
  }

  function session(saved, paper = null, onGrade = () => {}) {
    const answers = readAnswers(saved);
    let score = null;
    let scope, base, list, index, retry;
    // Keep the original wrong answers until each retry is submitted.
    const pending = new Set();
    const answered = q => answers.has(q.id) && !pending.has(q.id);
    const drafting = () => scope === 'mock' && score === null;
    const wrong = q => !drafting() && answered(q) && answers.get(q.id) !== q.answer;
    const status = q => !answered(q) ? '미응답' : drafting() ? '선택' : wrong(q) ? '오답' : '정답';
    function start(review = false, includeCorrect = false) {
      pending.clear();
      list = review && !includeCorrect ? base.filter(wrong) : base;
      retry = review && list.length > 0;
      if (retry) list.forEach(q => pending.add(q.id));
      else list = base;
      index = Math.max(0, list.findIndex(q => !answered(q)));
    }
    function select(key, items) {
      if (scope === key) return;
      scope = key;
      base = items || (scope === 'mock' ? paper : questions(scope));
      start();
    }
    function grade(value) {
      const q = list[index];
      if ((!drafting() && answered(q)) || !Number.isInteger(value) || value < 0 || value >= q.choices.length) return;
      answers.set(q.id, value);
      pending.delete(q.id);
      if (!drafting()) onGrade(q, value);
    }
    function submit() {
      if (!drafting() || !base.every(answered)) return;
      score = 2 * base.filter(q => answers.get(q.id) === q.answer).length;
      base.forEach(q => onGrade(q, answers.get(q.id)));
      index = Math.max(0, base.findIndex(wrong));
    }
    function reset() {
      score = null;
      base.forEach(q => answers.delete(q.id));
      start();
    }
    function state() {
      const q = list[index];
      const done = list.filter(answered).length, misses = list.filter(wrong).length;
      return { scope, list, index, retry, q, done, misses, score, drafting: drafting(), selected: q && answered(q) ? answers.get(q.id) : null };
    }
    if (paper) {
      select('mock');
      if (base.every(answered) && Number.isInteger(saved?.score) && saved.score >= 0 && saved.score <= 56) score = saved.score;
    }
    return { select, grade, submit, state, start, status, reset,
      serialize: () => paper ? { ids: paper.map(q => q.id), score, ...Object.fromEntries(answers) } : Object.fromEntries(answers),
      go: i => { if (list[i]) index = i; } };
  }

  function mockSession(saved, onGrade) {
    const items = Array.isArray(saved?.ids) ? saved.ids.map(id => bank.find(q => q.id === id)) : [];
    return items.length === 28 && items.every(Boolean) && new Set(items).size === 28
      ? session(saved, items, onGrade) : session(null, makePaper(), onGrade);
  }

  let activate;
  function mount(root, m) {
    const { h } = UI;
    const button = (text, action, attrs = {}) => h('button', { type: 'button', class: 'btn', onclick: action, ...attrs }, text);
    const lesson = id => APP.mods.find(x => x.id === id);
    function load(key) {
      try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
    }
    let profile, book, practice, mock, quiz;
    const saveNote = h('span', { class: 'caption' }, '기록은 이 기기의 현재 브라우저에만 저장됩니다.');
    function write(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); }
      catch { saveNote.textContent = '저장할 수 없어요. 창을 닫으면 새 기록이 사라집니다.'; }
    }
    function switchLearner(name) {
      profile = learnerProfile(load(learnerKey) || profile, name);
      const { suffix, active, names } = profile;
      if (active) write(learnerKey, { active, names });
      const answers = load(storageKey + suffix), paper = load(mockKey + suffix);
      book = notebook(load(mistakesKey + suffix), answers, paper);
      practice = session(answers, null, book.record);
      mock = mockSession(paper, book.record);
      write(mistakesKey + suffix, book.serialize());
      badge.textContent = active || '이름 지정';
      nameInput.value = active;
      suggestions.replaceChildren(...names.map(value => h('option', { value })));
    }
    function save() {
      if (quiz === mock || quiz === practice)
        write((quiz === mock ? mockKey : storageKey) + profile.suffix, quiz.serialize());
      write(mistakesKey + profile.suffix, book.serialize());
    }

    APP.scaffold(root, m, { lead: '' });
    const intro = root.querySelector('.lead');
    const badge = h('summary', {});
    const suggestions = h('datalist', { id: 'mc-learners' });
    const nameInput = h('input', { type: 'text', maxlength: 24, required: true, placeholder: '이름', list: suggestions.id, 'aria-label': '학습자 이름' });
    const profileMenu = h('details', { class: 'mc-learner' }, badge,
      h('form', { onsubmit: e => {
        e.preventDefault();
        if (!nameInput.value.trim()) return;
        const scope = quiz.state().scope;
        switchLearner(nameInput.value);
        profileMenu.open = false;
        activate(scope);
      } }, nameInput, suggestions, h('button', { type: 'submit', class: 'btn' }, '이름 적용')),
      h('p', { class: 'caption' }, '처음 지정한 이름에 기존 기록을 연결해요. 다른 이름을 입력하면 풀이 기록이 분리돼요.'));
    const bookLink = h('a', { class: 'mc-book-link', href: '#mcq/mistakes' });
    const learnerBar = h('div', { class: 'mc-learner-bar' }, profileMenu, bookLink);
    const quick = h('nav', { class: 'mc-sets', 'aria-label': '복습할 범위' },
      Object.entries({ mock: '모의고사', all: '전체', exam: '서답형 주제', focus: '녹음 복습' }).map(([key, text]) =>
        h('a', { href: key === 'all' ? '#mcq' : '#mcq/' + key, 'data-set': key },
          text, h('span', {}, count(key) + '문항'))));
    const select = h('select', { id: 'mc-range', onchange: () => {
      location.hash = 'mcq/' + select.value;
    } }, h('option', { value: '', disabled: true }, '단원별로 풀기'));
    select.append(h('optgroup', { label: '서답형 11개 주제 · 객관식으로 복습' },
      written.map(({ title, key, items }, i) => h('option', { value: key }, (i + 1) + '. ' + title + ' · ' + items.length + '문항'))));
    for (const [ch, items] of Object.entries(chapters)) {
      const title = ch === '4' ? '4강 · 지역 특징 검출' : '5장 · 영상 분할';
      const group = h('optgroup', { label: title }, h('option', { value: ch }, title + ' 전체 · ' + items.length + '문항'));
      for (const id of new Set(items.map(q => q.topic))) {
        const mod = lesson(id);
        group.append(h('option', { value: id }, mod.num + ' ' + mod.title + ' · ' + count(id) + '문항'));
      }
      select.append(group);
    }
    const question = h('section', { class: 'card mc-question', 'aria-label': '객관식 문항' });
    const overview = h('aside', { class: 'card mc-overview', 'aria-label': '풀이 현황' });
    const track = h('div', { class: 'mc-track' });
    const tools = h('div', { class: 'mc-tools' });
    const guide = h('details', { class: 'mc-guide' },
      h('summary', {}, '서답형 11개 주제 보기 · 각 4점'),
      h('p', {}, '아래 주제는 객관식으로도 연습할 수 있어요. 서답형을 준비할 때는 계산 과정도 종이에 적어 보세요.'),
      h('ol', {}, written.map(g => h('li', {}, h('a', { href: '#mcq/' + g.key, onclick: () => { guide.open = false; } }, g.title)))));
    root.append(learnerBar, guide, h('div', { class: 'mc-top' }, quick, h('label', { for: select.id, class: 'quiz-sr' }, '단원별로 풀기'), select, tools),
      h('div', { class: 'mc-layout' }, question, overview));
    function flowPath({ nodes, capacity, flow }) {
      const label = capacity.map((c, i) =>
        nodes[i] + '에서 ' + nodes[i + 1] + '까지 ' + (flow ? '흐름 ' + flow[i] + ', ' : '') + '용량 ' + c);
      const row = h('div', { class: 'mc-path', role: 'img', 'aria-label': label.join('. ') });
      nodes.forEach((node, i) => {
        if (i > 0) {
          const value = (flow ? flow[i - 1] + '/' : '') + capacity[i - 1];
          row.append(h('span', {}, value));
        }
        row.append(h('b', {}, node));
      });
      return row;
    }
    function go(i) {
      quiz.go(i);
      draw();
      question.querySelector('h2').focus({ preventScroll: true });
      const bounds = question.getBoundingClientRect();
      if (bounds.top < 64 || bounds.bottom > window.innerHeight) question.scrollIntoView({ block: 'start' });
    }
    function draw() {
      const { scope, list, index, retry, q, done, misses, selected, drafting, score } = quiz.state();
      const graded = !drafting && selected !== null, complete = done === list.length;
      const inBook = scope === 'mistakes';
      const history = book.items();
      const fixed = history.filter(item => book.get(item).last === item.answer).length;
      bookLink.textContent = '오답 노트 ' + history.length + '문항';
      bookLink.setAttribute('aria-current', inBook ? 'page' : 'false');
      const total = list.length;
      const tab = scope.startsWith('written') ? 'exam' : scope;
      select.value = inBook || [...quick.children].some(link => link.dataset.set === scope) ? '' : scope;
      for (const link of quick.children) link.setAttribute('aria-current', link.dataset.set === tab ? 'page' : 'false');
      intro.textContent = inBook
        ? '단원별 연습과 제출한 모의고사에서 틀린 문제를 모았어요. 다시 맞혀도 오답 노트에는 남아요.'
        : scope === 'mock'
        ? '연습용으로 4장과 5장에서 14문항씩 뽑았어요. 답은 제출 전까지 바꿀 수 있어요. 제출하면 56점 만점으로 채점해요.'
        : tab === 'exam'
        ? '공지에 나온 서답형 주제를 4지선다로 복습해요. 실제 서답형은 11문항으로 총 44점이에요.'
        : scope === 'focus'
          ? '수업에서 짚은 내용을 모았어요. 채점하면 관련 녹음의 시각을 볼 수 있어요.'
          : '보기를 하나 고른 뒤 채점하세요. 단원별 풀이 기록은 서로 공유해요. 모의고사는 따로 저장해요.';
      tools.replaceChildren();
      if (inBook && !total) {
        question.replaceChildren(h('h2', {}, '아직 틀린 문제가 없어요.'),
          h('a', { class: 'btn mc-link', href: '#mcq' }, '객관식 풀기 →'));
        overview.replaceChildren(h('h3', {}, '오답 노트'), saveNote);
        return;
      }
      const current = lesson(q.topic);
      if (inBook && !retry) tools.append(button('기록 전체 다시 풀기', () => { quiz.start(true, true); go(0); }));
      if (retry) tools.append(button('복습 끝내기', () => { quiz.start(); draw(); }));
      if (scope === 'mock') tools.append(button('새 모의고사', () => {
        if (done && !confirm('이번 모의고사 기록을 지우고 새 28문항을 뽑을까요? 단원별 기록은 유지됩니다.')) return;
        quiz = mock = mockSession(null, book.record); save(); go(0);
      }));
      if (!drafting && (!retry || complete)) tools.append(button('오답 다시 풀기 · ' + misses, () => {
        quiz.start(true); go(0);
      }, { disabled: !misses }));
      const title = h('h2', { id: 'mc-prompt', tabindex: '-1' }, q.prompt);
      const check = h('button', { type: 'submit', class: 'btn mc-primary', disabled: true }, '채점하기');
      const options = h('div', { class: 'mc-options', role: 'radiogroup', 'aria-labelledby': title.id },
        q.choices.map((label, i) => {
          const result = !graded ? '' : i === q.answer ? '정답' : i === selected ? '내 답' : '';
          return h('label', { class: 'mc-option', 'data-result': result },
            h('input', { type: 'radio', name: 'option', value: i, checked: selected === i, disabled: graded,
              onchange: () => {
                if (!drafting) { check.disabled = false; return; }
                quiz.grade(i); save(); draw();
                question.querySelector('input:checked').focus({ preventScroll: true });
              } }),
            h('span', { class: 'mc-number', 'aria-hidden': 'true' }, i + 1),
            h('span', {}, label), result && h('strong', {}, result));
        }));
      const feedback = h('div', { role: 'status', tabindex: '-1' });
      const actions = h('div', { class: 'mc-actions' }, button('← 이전', () => go(index - 1), { disabled: !index }));
      if (graded) {
        const correct = selected === q.answer;
        feedback.className = 'mc-feedback';
        feedback.append(h('b', { class: correct ? 'mc-ok' : 'mc-bad' }, correct ? '정답입니다.' : '오답입니다. 정답은 ' + (q.answer + 1) + '번입니다.'),
          h('p', {}, q.why), h('div', { class: 'mc-ref' }, h('span', {}, q.ref), h('a', { href: '#' + q.topic }, '관련 실습 보기 →')));
        const row = book.get(q);
        if (row) feedback.append(h('p', { class: 'mc-history' },
          '누적 오답 ' + row.count + '회 · 마지막 오답 ' + (row.lastWrong + 1) + '번',
          row.at ? ' · ' + new Date(row.at).toLocaleDateString('ko-KR') : '',
          row.last === q.answer ? ' · 다시 맞힘' : ''));
        const cue = byId.get(q.id);
        if (cue) feedback.append(h('div', { class: 'mc-cue' },
          h('b', {}, '수업에서 다룬 내용'), ' · ', cue.at,
          cue.note && h('div', {}, cue.note)));
        if (complete && (!inBook || retry)) feedback.append(h('p', { class: 'mc-summary' }, (retry ? '오답 복습' : '선택한 범위') + ' 완료 · ' + total + '문항 중 ' + (done - misses) + '문항 정답'));
      } else if (!drafting) actions.append(check);
      else if (complete) actions.append(button('28문항 제출', () => {
        quiz.submit(); save(); go(quiz.state().index);
      }, { class: 'btn mc-primary' }));
      const remaining = list.findIndex((item, i) => i !== index && quiz.status(item) === '미응답');
      const next = index + 1 < total ? index + 1 : remaining;
      if (next >= 0 && next !== index) {
        actions.append(button(selected !== null ? '다음 문제 →' : '건너뛰기', () => go(next), { class: selected !== null && !(drafting && complete) ? 'btn mc-primary' : 'btn' }));
      } else if (complete && misses) {
        actions.append(button('오답 다시 풀기', () => { quiz.start(true); go(0); }, { class: 'btn mc-primary' }));
      } else if (complete && retry) {
        actions.append(button('복습 끝내기', () => { quiz.start(); draw(); }, { class: 'btn mc-primary' }));
      }
      const form = h('form', { onsubmit: e => {
        e.preventDefault();
        const choice = options.querySelector('input:checked');
        if (!choice || graded || drafting) return;
        quiz.grade(Number(choice.value));
        save(); draw();
        question.querySelector('[role=status]').focus({ preventScroll: true });
        question.querySelector('.mc-actions').scrollIntoView({ block: 'nearest' });
      } }, options, feedback, actions);
      question.replaceChildren(h('div', { class: 'mc-kicker' },
        h('b', {}, (retry ? '오답 복습 ' : '문제 ') + (index + 1) + ' / ' + total),
        h('span', {}, drafting ? '4지선다 · 2점' : current.num + ' ' + current.title),
        scope === 'mock' && !drafting && h('b', {}, '제출 점수 ' + score + ' / 56점')), title);
      if (q.network) question.append(h('div', { class: 'mc-network', html: gcNetSVG(q.network, false, 'mc-flow') }));
      if (q.path) question.append(flowPath(q.path));
      if (q.table) question.append(h('div', { class: 'tablewrap' }, h('table', { class: 'mc-table' },
        q.table.map(([name, ...values]) => h('tr', {}, h('th', { scope: 'row' }, name),
          values.map(v => h('td', {}, v)))))));
      if (q.grids) {
        question.append(h('div', { class: 'mc-grids' }, q.grids.map(QUIZ.renderGrid)));
      } else if (q.grid) {
        const n = q.grid.length;
        question.append(QUIZ.renderGrid({ title: '주어진 값', cells: q.grid,
          center: n % 2 ? [Math.floor(n / 2), Math.floor(n / 2)] : null }));
      }
      question.append(form);
      const reset = button('이 범위의 기록 지우기', () => {
        if (!confirm('선택한 범위의 풀이 기록을 지울까요? 같은 문제를 공유하는 범위도 초기화됩니다. 오답 노트는 유지됩니다.')) return;
        quiz.reset(); save(); draw();
      });
      const markers = list.map((item, i) => {
        const status = quiz.status(item);
        const label = (i + 1) + '번 · ' + (drafting ? '' : lesson(item.topic).title + ' · ') + status;
        return button(i + 1, () => go(i), { class: 'mc-marker', 'data-status': status,
          title: label, 'aria-label': label, 'aria-current': i === index ? 'step' : null });
      });
      track.replaceChildren(...markers);
      overview.replaceChildren(h('h3', {}, retry ? '오답 복습' : drafting ? '답안지' : '풀이 현황', h('span', {}, done + ' / ' + total)),
        h('progress', { value: done, max: total, 'aria-label': drafting ? '답을 선택한 문항 수' : '채점한 문항 수' }),
        drafting ? h('div', { class: 'mc-stats' }, complete ? '모든 답을 선택했어요. 제출할 수 있어요.' : '미응답 ' + (total - done) + '문항') :
        h('div', { class: 'mc-stats' }, h('span', { class: 'mc-ok' }, '정답 ' + (done - misses)),
          h('span', { class: 'mc-bad' }, '오답 ' + misses), h('span', {}, '미응답 ' + (total - done))),
        track, saveNote);
      if (inBook && !retry) {
        overview.querySelector('h3').textContent = '오답 노트 · ' + total + '문항';
        overview.querySelector('progress').remove();
        overview.querySelector('.mc-stats').replaceChildren(
          h('span', { class: 'mc-bad' }, '복습 필요 ' + (total - fixed)),
          h('span', { class: 'mc-ok' }, '다시 맞힘 ' + fixed));
        overview.append(h('p', { class: 'caption' }, '여기서 다시 푼 결과는 오답 노트에만 반영돼요.'));
      } else if (!retry && done > 0 && scope !== 'mock') overview.append(reset);
    }
    activate = scope => {
      const [key, params] = (scope || '').split('?');
      const name = new URLSearchParams(params).get('name');
      if (!profile || name) switchLearner(name);
      scope = key;
      if (name) window.history.replaceState(null, '', '#mcq/' + key);
      if (scope === 'mistakes') {
        const items = book.items();
        quiz = session(Object.fromEntries(items.map(q => [q.id, book.get(q).last])), null, book.record);
        quiz.select(scope, items);
        draw();
        return;
      }
      quiz = scope === 'mock' ? mock : practice;
      if (quiz === mock) save();
      else {
        const valid = scope && (Object.hasOwn(sets, scope) || [...select.options].some(o => o.value === scope));
        quiz.select(valid ? scope : 'all');
      }
      draw();
    };
  }

  if (typeof APP !== 'undefined') APP.mod({ id: 'mcq', ch: 'practice', num: '연습', title: '객관식 문제',
    src: '4장 해리스 코너부터 5장 끝까지 · 객관식 28문항 × 2점 · 서답형 11문항 × 4점',
    blurb: '단원별로 풀고 틀린 문제만 복습하세요.', mount, activate: scope => activate(scope) });
  return { bank, chapters, cues, written, count, session, mockSession, learnerProfile, notebook };
})();
if (typeof module !== 'undefined') module.exports = ChoiceQuiz;
