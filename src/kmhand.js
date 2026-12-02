// Hand-solvable 1-D k-means: fill the distance table, assign, update centres, repeat until assignments stop changing.
const KMHand = (() => {
  // Each bank entry is checked by tests: integer points, no distance ties, at most 3 assignment rounds.
  const BANK = [
    { name: '문제 1', X: [2, 3, 4, 10, 11, 12], Z: [3, 4] },
    { name: '문제 2', X: [2, 4, 5, 6, 14, 16], Z: [4, 5] },
    { name: '문제 3', X: [1, 2, 6, 7, 8, 13], Z: [1, 2] },
    { name: '문제 4 (k = 3)', X: [1, 3, 8, 9, 10, 20, 22], Z: [1, 9, 22] },
  ];
  const fmt = v => String(Number(v.toFixed(4)));
  // rounds[t] = { Z, dist[i][j], assign[i], next (means), done }
  function solve(X, Z0) {
    const rounds = [];
    let Z = Z0.slice(), prev = null;
    for (let t = 0; t < 10; t++) {
      const dist = X.map(x => Z.map(z => Math.abs(x - z)));
      const assign = dist.map(r => r.indexOf(Math.min(...r)));
      const done = !!prev && assign.every((a, i) => a === prev[i]);
      const next = Z.map((z, j) => { const s = X.filter((_, i) => assign[i] === j); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : z; });
      rounds.push({ Z, dist, assign, next, done });
      if (done) break;
      prev = assign; Z = next;
    }
    return rounds;
  }
  const hasTie = rounds => rounds.some(r => r.dist.some(d => { const m = Math.min(...d); return d.filter(v => Math.abs(v - m) < 1e-9).length > 1; }));
  // accepts 9.25, 37/4, |3-2| style plain numbers
  function parse(s) {
    const t = String(s).trim().replace(/\s/g, '');
    if (!t) return NaN;
    const m = t.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
    return m ? +m[1] / +m[2] : Number(t);
  }
  const same = (a, b) => Math.abs(a - b) < 1e-6;
  function mount() {
    const { h } = UI;
    let p = 0, model, shown;
    const body = h('div');
    const pick = UI.select(BANK.map((b, i) => [String(i), b.name]), '0', v => { p = +v; reset(); }, 'kmh-pick');
    const panel = h('div', { class: 'card kmh' },
      h('h3', {}, '손으로 풀기: 1차원 k-means 표', h('small', {}, '시험처럼 표를 채우고 채점')),
      h('p', { class: 'caption' }, '거리 |x − z|를 칸에 쓰고, 더 가까운 중심 번호를 배정 칸에 쓰세요. 채점이 맞으면 새 중심(배정된 점들의 평균)을 구하고 다음 회차로 넘어갑니다. 분수(37/4)나 소수(9.25) 모두 됩니다.'),
      h('div', { class: 'controls' }, UI.labeled('문제', pick)), body);
    function reset() { const b = BANK[p]; model = { ...b, rounds: solve(b.X, b.Z) }; shown = 1; render(); }
    function roundTable(r, t) {
      const k = r.Z.length, inputs = [];
      const cell = (ans, label) => { const el = h('input', { class: 'kmh-in', inputmode: 'decimal', 'aria-label': label, autocomplete: 'off' }); inputs.push({ el, ans }); return h('td', {}, el); };
      const head = h('tr', {}, h('th', {}, 'x'), ...r.Z.map((z, j) => h('th', {}, `|x − z${j + 1}|`, h('small', {}, ` z${j + 1} = ${fmt(z)}`))), h('th', {}, '배정'));
      const rows = model.X.map((x, i) => h('tr', {}, h('th', {}, String(x)), ...r.dist[i].map((d, j) => cell(d, `x=${x}, z${j + 1}까지 거리`)), cell(r.assign[i] + 1, `x=${x} 배정 번호`)));
      const msg = h('p', { class: 'kmh-msg', 'aria-live': 'polite' });
      const upd = h('div', { class: 'kmh-upd', hidden: true });
      const nextInputs = r.next.map((z, j) => { const el = h('input', { class: 'kmh-in', inputmode: 'decimal', 'aria-label': `새 z${j + 1}` }); return { el, ans: z, j }; });
      const updMsg = h('p', { class: 'kmh-msg', 'aria-live': 'polite' });
      const grade = list => { let ok = 0; list.forEach(({ el, ans }) => { const good = same(parse(el.value), ans); el.classList.toggle('ok', good); el.classList.toggle('bad', !good); ok += good; }); return ok === list.length; };
      const reveal = list => list.forEach(({ el, ans }) => { el.value = fmt(ans); el.classList.add('ok'); el.classList.remove('bad'); });
      const prevAssign = t ? model.rounds[t - 1].assign : null;
      function afterTable() {
        if (r.done) {
          msg.innerHTML = `<b>배정이 앞 회차와 같습니다 → 수렴, 종료.</b> 최종 중심: ${r.Z.map((z, j) => `z${j + 1} = ${fmt(z)}`).join(', ')}`;
          return;
        }
        const changed = prevAssign ? model.X.filter((_, i) => r.assign[i] !== prevAssign[i]) : null;
        msg.innerHTML = prevAssign ? `배정이 바뀐 점: <b>${changed.join(', ')}</b> → 아직 수렴하지 않았으니 중심을 다시 구합니다.` : '첫 배정입니다. 이제 각 군집의 평균으로 중심을 옮깁니다.';
        upd.hidden = false;
      }
      const check = h('button', { class: 'btn primary', type: 'button', onclick: () => { if (grade(inputs)) afterTable(); else msg.textContent = '빨간 칸을 다시 확인하세요. 거리는 절댓값, 배정은 더 가까운 중심의 번호입니다.'; } }, '채점');
      const show = h('button', { class: 'btn', type: 'button', onclick: () => { reveal(inputs); afterTable(); } }, '정답 보기');
      const groups = r.Z.map((_, j) => model.X.filter((_, i) => r.assign[i] === j));
      upd.append(h('p', {}, '새 중심 = 배정된 점들의 평균'),
        h('div', { class: 'kmh-next' }, ...nextInputs.map(({ el, j }) => h('label', {}, `z${j + 1} = (${groups[j].join(' + ')}) / ${groups[j].length} = `, el))),
        h('div', { class: 'controls' },
          h('button', { class: 'btn primary', type: 'button', onclick: () => { if (grade(nextInputs)) { updMsg.textContent = '맞았습니다. 다음 회차 표가 열렸습니다.'; advance(t); } else updMsg.textContent = '평균을 다시 계산해 보세요. 배정된 점들만 더해서 개수로 나눕니다.'; } }, '중심 채점'),
          h('button', { class: 'btn', type: 'button', onclick: () => { reveal(nextInputs); advance(t); } }, '정답 보기')), updMsg);
      return h('section', { class: 'kmh-round' }, h('h4', {}, `${t + 1}회차`), h('div', { class: 'kmh-scroll' }, h('table', { class: 'kmh-table' }, h('thead', {}, head), h('tbody', {}, rows))), h('div', { class: 'controls' }, check, show), msg, upd);
    }
    // open the next round below without wiping what was typed in earlier rounds
    function advance(t) { if (shown === t + 1 && t + 1 < model.rounds.length) { shown++; body.append(roundTable(model.rounds[t + 1], t + 1)); } }
    function render() {
      const b = model;
      body.replaceChildren(h('p', { class: 'kmh-given mono' }, `점: ${b.X.join(', ')}    k = ${b.Z.length}    초기 중심: ${b.Z.map((z, j) => `z${j + 1} = ${z}`).join(', ')}`),
        ...b.rounds.slice(0, shown).map((r, t) => roundTable(r, t)));
    }
    reset();
    return { panel };
  }
  return { BANK, solve, hasTie, parse, mount };
})();
if (typeof module !== 'undefined') module.exports = KMHand;
