// Each answer is keyed by question, so the chapter and lesson views share progress.
const ChoiceQuiz = (() => {
  const chapters = { 4: [...CHOICE4A, ...CHOICE4B], 5: [...CHOICE5A, ...CHOICE5B] };
  const bank = [...chapters[4], ...chapters[5]];
  const count = topic => bank.filter(q => q.topic === topic).length;
  const questions = scope => scope === 'all' ? bank : chapters[scope] || bank.filter(q => q.topic === scope);
  const storageKey = 'cvlab.mcq.v1';

  function readAnswers(data) {
    const answers = new Map();
    for (const q of bank) {
      const value = data?.[q.id];
      if (Number.isInteger(value) && value >= 0 && value < q.choices.length) answers.set(q.id, value);
    }
    return answers;
  }

  function session(saved) {
    const answers = readAnswers(saved);
    let scope, base, list, index, retry;
    // Keep the original wrong answers until each retry is submitted.
    const pending = new Set();
    const answered = q => answers.has(q.id) && !pending.has(q.id);
    const wrong = q => answered(q) && answers.get(q.id) !== q.answer;
    const status = q => !answered(q) ? '미응답' : wrong(q) ? '오답' : '정답';
    function start(review = false) {
      pending.clear();
      list = review ? base.filter(wrong) : base;
      retry = review && list.length > 0;
      if (retry) list.forEach(q => pending.add(q.id));
      else list = base;
      index = Math.max(0, list.findIndex(q => !answered(q)));
    }
    function select(key) {
      if (scope === key) return;
      scope = key;
      base = questions(scope);
      start();
    }
    function grade(value) {
      const q = list[index];
      if (answered(q) || !Number.isInteger(value) || value < 0 || value >= q.choices.length) return;
      answers.set(q.id, value);
      pending.delete(q.id);
    }
    function reset() {
      base.forEach(q => answers.delete(q.id));
      start();
    }
    function state() {
      const q = list[index];
      const done = list.filter(answered).length, misses = list.filter(wrong).length;
      return { scope, list, index, retry, q, done, misses, selected: answered(q) ? answers.get(q.id) : null };
    }
    return { select, grade, state, start, status, reset, serialize: () => Object.fromEntries(answers),
      go: i => { if (list[i]) index = i; } };
  }

  let activate;
  function mount(root, m) {
    const { h } = UI;
    const button = (text, action, attrs = {}) => h('button', { type: 'button', class: 'btn', onclick: action, ...attrs }, text);
    const lesson = id => APP.mods.find(x => x.id === id);
    let saved;
    try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch {}
    const quiz = session(saved);
    const saveNote = h('span', { class: 'caption' }, '이 브라우저에 풀이 기록이 저장됩니다.');
    function save() {
      try { localStorage.setItem(storageKey, JSON.stringify(quiz.serialize())); }
      catch { saveNote.textContent = '이 브라우저에서는 창을 닫으면 기록이 사라집니다.'; }
    }

    APP.scaffold(root, m, { lead: '보기 하나를 고르고 채점하세요. 해설에서 교안의 쪽수와 관련 실습을 확인할 수 있어요.' });
    const select = h('select', { id: 'mc-range', onchange: () => {
      location.hash = select.value === 'all' ? 'mcq' : 'mcq/' + select.value;
    } }, h('option', { value: 'all' }, '전체 범위 · ' + bank.length + '문항'));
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
    root.append(h('div', { class: 'mc-top' }, h('label', { for: select.id }, '출제 범위'), select, tools),
      h('div', { class: 'mc-layout' }, question, overview));
    function go(i) {
      quiz.go(i);
      draw();
      question.querySelector('h2').focus({ preventScroll: true });
      const bounds = question.getBoundingClientRect();
      if (bounds.top < 64 || bounds.bottom > window.innerHeight) question.scrollIntoView({ block: 'start' });
    }
    function draw() {
      const { scope, list, index, retry, q, done, misses, selected } = quiz.state();
      const graded = selected !== null, complete = done === list.length;
      const current = lesson(q.topic);
      const total = list.length;
      select.value = scope;
      tools.replaceChildren();
      if (retry) tools.append(button('복습 끝내기', () => { quiz.start(); draw(); }));
      if (!retry || complete) tools.append(button('오답 다시 풀기 · ' + misses, () => {
        quiz.start(true); go(0);
      }, { disabled: !misses }));
      const title = h('h2', { id: 'mc-prompt', tabindex: '-1' }, q.prompt);
      const check = h('button', { type: 'submit', class: 'btn mc-primary', disabled: true }, '채점하기');
      const options = h('div', { class: 'mc-options', role: 'radiogroup', 'aria-labelledby': title.id },
        q.choices.map((label, i) => {
          const result = !graded ? '' : i === q.answer ? '정답' : i === selected ? '내 답' : '';
          return h('label', { class: 'mc-option', 'data-result': result },
            h('input', { type: 'radio', name: 'option', value: i, checked: selected === i, disabled: graded,
              onchange: () => { check.disabled = false; } }),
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
        if (complete) feedback.append(h('p', { class: 'mc-summary' }, (retry ? '오답 복습' : '선택한 범위') + ' 완료 · ' + total + '문항 중 ' + (done - misses) + '문항 정답'));
      } else actions.append(check);
      const remaining = list.findIndex((item, i) => i !== index && quiz.status(item) === '미응답');
      const next = index + 1 < total ? index + 1 : remaining;
      if (next >= 0 && next !== index) {
        actions.append(button(graded ? '다음 문제 →' : '건너뛰기', () => go(next), { class: graded ? 'btn mc-primary' : 'btn' }));
      } else if (complete && misses) {
        actions.append(button('오답 다시 풀기', () => { quiz.start(true); go(0); }, { class: 'btn mc-primary' }));
      } else if (complete && retry) {
        actions.append(button('복습 끝내기', () => { quiz.start(); draw(); }, { class: 'btn mc-primary' }));
      }
      const form = h('form', { onsubmit: e => {
        e.preventDefault();
        const choice = options.querySelector('input:checked');
        if (!choice || graded) return;
        quiz.grade(Number(choice.value));
        save(); draw();
        question.querySelector('[role=status]').focus({ preventScroll: true });
        question.querySelector('.mc-actions').scrollIntoView({ block: 'nearest' });
      } }, options, feedback, actions);
      question.replaceChildren(h('div', { class: 'mc-kicker' },
        h('b', {}, (retry ? '오답 복습 ' : '문제 ') + (index + 1) + ' / ' + total),
        h('span', {}, current.num + ' ' + current.title)), title);
      if (q.grid) {
        const n = q.grid.length;
        question.append(QUIZ.renderGrid({ title: '주어진 값', cells: q.grid,
          center: n % 2 ? [Math.floor(n / 2), Math.floor(n / 2)] : null }));
      }
      question.append(form);
      const reset = button('이 범위의 기록 지우기', () => {
        if (!confirm('선택한 범위의 풀이 기록을 지울까요? 다른 범위에 공유된 같은 문항의 기록도 지워집니다.')) return;
        quiz.reset(); save(); draw();
      });
      const markers = list.map((item, i) => {
        const status = quiz.status(item);
        const label = (i + 1) + '번 · ' + lesson(item.topic).title + ' · ' + status;
        return button(i + 1, () => go(i), { class: 'mc-marker', 'data-status': status,
          title: label, 'aria-label': label, 'aria-current': i === index ? 'step' : null });
      });
      track.replaceChildren(...markers);
      overview.replaceChildren(h('h3', {}, retry ? '오답 복습' : '풀이 현황', h('span', {}, done + ' / ' + total)),
        h('progress', { value: done, max: total, 'aria-label': '채점한 문항 수' }),
        h('div', { class: 'mc-stats' }, h('span', { class: 'mc-ok' }, '정답 ' + (done - misses)),
          h('span', { class: 'mc-bad' }, '오답 ' + misses), h('span', {}, '미응답 ' + (total - done))),
        track, saveNote);
      if (!retry && done > 0) overview.append(reset);
    }
    activate = scope => {
      quiz.select([...select.options].some(o => o.value === scope) ? scope : 'all');
      draw();
    };
  }

  if (typeof APP !== 'undefined') APP.mod({ id: 'mcq', ch: 'practice', num: '연습', title: '객관식 문제',
    src: '4강 12쪽 해리스 코너부터 5장 끝까지 · 교안을 바탕으로 만든 연습 문제',
    blurb: '단원별로 풀고 틀린 문제만 복습하세요.', mount, activate: scope => activate(scope) });
  return { bank, chapters, count, session };
})();
if (typeof module !== 'undefined') module.exports = ChoiceQuiz;
