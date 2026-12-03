// Hand exercise for eq. 5.16 (Parzen window) and 5.18/5.19 (1-D mean shift with a flat kernel, |x_i − y| ≤ h inclusive).
const MSHand = (() => {
  const BANK = [
    { name: '문제 1', X: [0, 1, 1.5, 2, 5, 6], h: 1, y0: 0, px: [1, 4] },
    { name: '문제 2', X: [1, 2, 3, 4, 6, 12], h: 2, y0: 4, px: [3, 10] },
    { name: '문제 3', X: [0, 1, 3, 6, 7, 8], h: 2, y0: 3, px: [1, 7] },
    { name: '문제 4', X: [1, 3, 4, 5, 9, 11], h: 3, y0: 1, px: [4, 10] },
  ];
  const inside = (X, y, h) => X.filter(x => Math.abs(x - y) <= h + 1e-9);
  function parzen(X, x, h) { const c = inside(X, x, h); return { inside: c, count: c.length, p: c.length / (X.length * h) }; }
  // rounds[t] = { y, lo, hi, inside, sum, count, next, m, done }
  function solve(X, y0, h) {
    const rounds = [];
    let y = y0;
    for (let t = 0; t < 20; t++) {
      const c = inside(X, y, h), sum = c.reduce((a, b) => a + b, 0), next = sum / c.length, done = Math.abs(next - y) < 1e-9;
      rounds.push({ y, lo: y - h, hi: y + h, inside: c, sum, count: c.length, next, m: next - y, done });
      if (done) break;
      y = next;
    }
    return rounds;
  }
  function parse(s) { const t = String(s).trim().replace(/\s/g, ''); const m = t.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/); return !t ? NaN : m ? +m[1] / +m[2] : Number(t); }
  const num = v => String(Number(v.toFixed(4)));
  const frac = v => { for (let d = 1; d <= 12; d++) { const n = Math.round(v * d); if (Math.abs(n / d - v) < 1e-9) return d === 1 ? String(n) : `${n}/${d}`; } return num(v); };
  function mount() {
    const { h } = UI;
    let p = 0, model, shown;
    const body = h('div');
    const pick = UI.select(BANK.map((b, i) => [String(i), b.name]), '0', v => { p = +v; reset(); }, 'msh-pick');
    const panel = h('div', { class: 'card kmh' },
      h('h3', {}, '손으로 풀기: 파젠 창과 1차원 민시프트', h('small', {}, '식 (5.16)(5.18)(5.19)')),
      h('p', { class: 'caption' }, '평평한 커널: 샘플 xᵢ가 |xᵢ − y| ≤ h이면 창 안(k = 1, 경계 포함), 아니면 k = 0. 분수(5/6)와 소수(0.8333) 모두 됩니다.'),
      h('div', { class: 'controls' }, UI.labeled('문제', pick)), body);
    const field = (ans, label, w) => ({ ans, el: h('input', { class: 'kmh-in', inputmode: 'decimal', 'aria-label': label, autocomplete: 'off', style: w ? { width: w } : null }) });
    const mark = (f, good) => { f.el.classList.toggle('ok', good); f.el.classList.toggle('bad', !good); };
    const grade = list => list.reduce((ok, f) => { const g = Math.abs(parse(f.el.value) - f.ans) < 1e-3; mark(f, g); return ok + g; }, 0) === list.length;
    const reveal = list => list.forEach(f => { f.el.value = frac(f.ans); mark(f, true); });
    function parzenPart(b) {
      const rows = b.px.map(x => { const r = parzen(b.X, x, b.h); return { x, r, cnt: field(r.count, `x=${x} 창 안 개수`), p: field(r.p, `p(${x})`) }; });
      const msg = h('p', { class: 'kmh-msg', 'aria-live': 'polite' });
      const table = h('table', { class: 'kmh-table' }, h('thead', {}, h('tr', {}, h('th', {}, 'x'), h('th', {}, `창 [x − ${b.h}, x + ${b.h}]`), h('th', {}, '창 안 개수'), h('th', {}, `p(x) = 개수 / (${b.X.length}·${b.h})`))),
        h('tbody', {}, rows.map(r => h('tr', {}, h('th', {}, String(r.x)), h('td', {}, `[${num(r.x - b.h)}, ${num(r.x + b.h)}]`), h('td', {}, r.cnt.el), h('td', {}, r.p.el)))));
      const all = rows.flatMap(r => [r.cnt, r.p]);
      return h('section', { class: 'kmh-round' }, h('h4', {}, '(가) 파젠 창 p(x)', h('small', { class: 'caption' }, '  — 민시프트 시작점 y0와 별개로, 표의 x마다 그 x를 중심으로 창을 놓습니다')), h('div', { class: 'kmh-scroll' }, table),
        h('div', { class: 'controls' },
          h('button', { class: 'btn primary', type: 'button', onclick: () => { msg.textContent = grade(all) ? '맞았습니다. p가 큰 x 쪽에 샘플이 몰려 있습니다.' : '창 안 샘플을 다시 세 보세요. 경계(정확히 h만큼 떨어진 점)도 포함합니다.'; } }, '채점'),
          h('button', { class: 'btn', type: 'button', onclick: () => { reveal(all); msg.textContent = rows.map(r => `p(${r.x}): 창 안 {${r.r.inside.join(', ') || '없음'}} → ${r.r.count}/(${b.X.length}·${b.h}) = ${frac(r.r.p)}`).join('   '); } }, '정답 보기')), msg);
    }
    function roundTable(r, t) {
      const f = { lo: field(r.lo, '창 왼쪽 끝', '58px'), hi: field(r.hi, '창 오른쪽 끝', '58px'), sum: field(r.sum, '분자: 창 안 합'), count: field(r.count, '분모: 창 안 개수'), next: field(r.next, 'y(t+1)'), m: field(r.m, '민시프트 m') };
      const list = Object.values(f), msg = h('p', { class: 'kmh-msg', 'aria-live': 'polite' });
      const after = () => {
        msg.innerHTML = r.done ? `<b>m = 0 → 이동 없음 → 봉우리 도착, 종료.</b> 최종 위치 ≈ ${frac(r.y)}` : `창 안 {${r.inside.join(', ')}}의 평균 = ${frac(r.next)} → 그 위치로 이동 (m = ${frac(r.m)}). 다음 회차 표가 열렸습니다.`;
        if (!r.done && shown === t + 1) { shown++; body.append(roundTable(model.rounds[t + 1], t + 1)); }
      };
      const table = h('table', { class: 'kmh-table' },
        h('thead', {}, h('tr', {}, h('th', {}, `y${t}`), h('th', {}, '창 [y − h, y + h]'), h('th', {}, 'Σxᵢ (분자)'), h('th', {}, '개수 (분모)'), h('th', {}, `y${t + 1} = 분자/분모`), h('th', {}, `m = y${t + 1} − y${t}`))),
        h('tbody', {}, h('tr', {}, h('th', {}, frac(r.y)), h('td', {}, f.lo.el, ' ~ ', f.hi.el), h('td', {}, f.sum.el), h('td', {}, f.count.el), h('td', {}, f.next.el), h('td', {}, f.m.el))));
      return h('section', { class: 'kmh-round' }, h('h4', {}, `(나) 민시프트 ${t + 1}회차`, t === 0 ? h('small', { class: 'caption' }, `  — 시작점 y0 = ${frac(r.y)}에 창을 놓습니다`) : null), h('div', { class: 'kmh-scroll' }, table),
        h('div', { class: 'controls' },
          h('button', { class: 'btn primary', type: 'button', onclick: () => { if (grade(list)) after(); else msg.textContent = '빨간 칸을 확인하세요. 분자는 창 안 샘플 값의 합, 분모는 창 안 샘플 수, y(t+1)은 그 평균입니다.'; } }, '채점'),
          h('button', { class: 'btn', type: 'button', onclick: () => { reveal(list); after(); } }, '정답 보기')), msg);
    }
    function reset() {
      const b = BANK[p];
      model = { ...b, rounds: solve(b.X, b.y0, b.h) }; shown = 1;
      body.replaceChildren(h('p', { class: 'kmh-given mono' }, `샘플: {${b.X.join(', ')}}   n = ${b.X.length}   h = ${b.h}   d = 1   민시프트 시작 y0 = ${b.y0}`),
        parzenPart(b), roundTable(model.rounds[0], 0));
    }
    reset();
    return { panel };
  }
  return { BANK, solve, parzen, parse, mount };
})();
if (typeof module !== 'undefined') module.exports = MSHand;
