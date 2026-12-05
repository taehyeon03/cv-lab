// Hand exercise for eq. 5.6–5.9: are two connected components correctly split? (intra, τ, mult_intra, diff, D)
const MSTHand = (() => {
  const F = [[3, 7, 2, 2, 2], [3, 6, 9, 8, 1], [2, 8, 7, 4, 1], [1, 1, 4, 5, 4], [2, 2, 1, 1, 1]]; // example 5-1 / Fig 5-9
  const BANK = [
    { name: '문제 1', A: [1, 6, 7, 11, 12], B: [8, 13], k: 1 },
    { name: '문제 2', A: [2, 3, 4], B: [9, 14], k: 1 },
    { name: '문제 3 (문제 2에서 k만 4로)', A: [2, 3, 4], B: [9, 14], k: 4 },
    { name: '문제 4', A: [15, 16, 20, 21, 22, 23, 24], B: [17, 18, 19], k: 2 },
  ];
  function evaluate(f, A, B, k, seg) {
    const E = seg.gridGraph(f), a = seg.mstIntra(A, E), b = seg.mstIntra(B, E);
    const between = E.filter(e => (A.includes(e.p) && B.includes(e.q)) || (A.includes(e.q) && B.includes(e.p)));
    const diff = Math.min(...between.map(e => e.w)), tA = k / A.length, tB = k / B.length;
    const mult = Math.min(a.intra + tA, b.intra + tB), D = diff > mult;
    return { a, b, between, diff, tA, tB, mult, D, intraA: a.intra, intraB: b.intra };
  }
  const frac = (n, d) => { const g = (x, y) => (y ? g(y, x % y) : x); const c = g(n, d); return d / c === 1 ? String(n / c) : `${n / c}/${d / c}`; };
  const tau = (k, n) => { const f = frac(k, n), raw = `${k}/${n}`; return f === raw ? raw : `${raw} = ${f}`; };
  const num = v => String(Number(v.toFixed(4)));
  function parse(s) { const t = String(s).trim().replace(/\s/g, ''); const m = t.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/); return !t ? NaN : m ? +m[1] / +m[2] : Number(t); }
  function mount() {
    const { h } = UI;
    let p = 0;
    const body = h('div');
    const pick = UI.select(BANK.map((b, i) => [String(i), b.name]), '0', v => { p = +v; render(); }, 'msth-pick');
    const panel = h('div', { class: 'card kmh' },
      h('h3', {}, '손으로 풀기: 두 연결요소가 적절히 분할되었나', h('small', {}, '식 (5.6)–(5.9)')),
      h('p', { class: 'caption' }, '격자는 예제 5-1 영상(4-이웃, 가중치 = 명암 차이)입니다. 주황이 C₁, 파랑이 C₂입니다. 칸을 채우고 채점하세요. τ와 mult_intra는 분수(1/5)나 소수(0.2) 모두 됩니다.'),
      h('div', { class: 'controls' }, UI.labeled('문제', pick)), body);
    function render() {
      const b = BANK[p], r = evaluate(F, b.A, b.B, b.k, SEG);
      const grid = h('table', { class: 'kmh-table msth-grid' }, h('tbody', {}, F.map((row, y) => h('tr', {}, row.map((v, x) => { const i = y * 5 + x; return h('td', { class: b.A.includes(i) ? 'c1' : b.B.includes(i) ? 'c2' : '' }, h('b', {}, String(v)), h('small', {}, 'v' + i)); })))));
      const fields = [
        ['|C₁|', b.A.length], ['|C₂|', b.B.length],
        ['intra(C₁)', r.intraA], ['intra(C₂)', r.intraB],
        ['τ(C₁) = k/|C₁|', r.tA], ['τ(C₂) = k/|C₂|', r.tB],
        ['mult_intra', r.mult], ['diff(C₁, C₂)', r.diff],
      ].map(([label, ans]) => ({ label, ans, el: h('input', { class: 'kmh-in', inputmode: 'decimal', 'aria-label': label, autocomplete: 'off' }) }));
      const dSel = h('select', { 'aria-label': 'D(C₁, C₂)' }, h('option', { value: '' }, '선택'), h('option', { value: 'T' }, '참'), h('option', { value: 'F' }, '거짓'));
      const cSel = h('select', { 'aria-label': '결론' }, h('option', { value: '' }, '선택'), h('option', { value: 'keep' }, '적절히 분할됨 (따로 둔다)'), h('option', { value: 'merge' }, '잘못 분할됨 (합친다)'));
      const msg = h('p', { class: 'kmh-msg', 'aria-live': 'polite' }), why = h('div', { class: 'kmh-upd', hidden: true });
      const okD = r.D ? 'T' : 'F', okC = r.D ? 'keep' : 'merge';
      const mark = (el, good) => { el.classList.toggle('ok', good); el.classList.toggle('bad', !good); };
      function explain() {
        const mstTxt = (s, name) => (s.mst.length ? s.mst.map(e => `v${e.p}–v${e.q}(${e.w})`).join(', ') : '에지 없음') + ` → intra(${name}) = ${num(s.intra)}`;
        why.hidden = false;
        why.replaceChildren(h('p', {}, '풀이'), h('ol', {},
          h('li', {}, `C₁의 MST: ${mstTxt(r.a, 'C₁')}`),
          h('li', {}, `C₂의 MST: ${mstTxt(r.b, 'C₂')}`),
          h('li', {}, `τ(C₁) = ${tau(b.k, b.A.length)},  τ(C₂) = ${tau(b.k, b.B.length)}`),
          h('li', {}, `mult_intra = min(${num(r.intraA)} + ${frac(b.k, b.A.length)}, ${num(r.intraB)} + ${frac(b.k, b.B.length)}) = ${num(r.mult)}`),
          h('li', {}, `C₁과 C₂를 잇는 에지: ${r.between.map(e => `v${e.p}–v${e.q}(${e.w})`).join(', ')} → 가장 작은 값 diff = ${r.diff}  (MST가 아니라 두 영역 사이 에지의 최소)`),
          h('li', {}, `diff ${r.diff} ${r.D ? '>' : '≤'} mult_intra ${num(r.mult)} → D = ${r.D ? '참 → 경계가 있으니 따로 둔다' : '거짓 → 사이 차이가 안쪽 차이 수준이니 합친다'}`)));
      }
      const check = h('button', { class: 'btn primary', type: 'button', onclick: () => {
        let ok = 0;
        fields.forEach(f => { const g = Math.abs(parse(f.el.value) - f.ans) < 1e-3; mark(f.el, g); ok += g; });
        const gd = dSel.value === okD, gc = cSel.value === okC; mark(dSel, gd); mark(cSel, gc);
        const all = ok === fields.length && gd && gc;
        msg.textContent = all ? '모두 맞았습니다.' : `${ok + gd + gc} / ${fields.length + 2}칸 맞음. 빨간 칸을 다시 확인하세요.`;
        if (all) explain();
      } }, '채점');
      const show = h('button', { class: 'btn', type: 'button', onclick: () => { fields.forEach(f => { f.el.value = num(f.ans); mark(f.el, true); }); dSel.value = okD; cSel.value = okC; mark(dSel, true); mark(cSel, true); msg.textContent = ''; explain(); } }, '정답 보기');
      body.replaceChildren(
        h('p', { class: 'kmh-given mono' }, `C1 = {${b.A.map(i => 'v' + i).join(', ')}},  C2 = {${b.B.map(i => 'v' + i).join(', ')}},  k = ${b.k}`),
        h('div', { class: 'row', style: { gap: '18px', alignItems: 'flex-start' } }, grid,
          h('div', { class: 'msth-fields' }, ...fields.map(f => h('label', {}, h('span', {}, f.label), f.el)), h('label', {}, h('span', {}, 'D(C₁, C₂)'), dSel), h('label', {}, h('span', {}, '결론'), cSel))),
        h('div', { class: 'controls' }, check, show), msg, why);
    }
    render();
    return { panel };
  }
  return { F, BANK, evaluate, parse, mount };
})();
if (typeof module !== 'undefined') module.exports = MSTHand;
