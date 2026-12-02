// Visual walk-through of cut and assoc for the two split lines of Fig 5-11 (eq. 5.11, 5.12).
const NcutAssoc = (() => {
  // Component C of Fig 5-11 on the example 5-1 grid: node → (row, col); similarity = 9 − |Δ명암|
  const POS = { 7: [1, 2], 11: [2, 1], 12: [2, 2], 13: [2, 3], 17: [3, 2], 18: [3, 3] };
  const C = [7, 11, 12, 13, 17, 18];
  const EDGES = [[7, 12, 7], [11, 12, 8], [12, 13, 6], [12, 17, 6], [13, 18, 8], [17, 18, 8]];
  const SPLITS = { 1: { name: '분할선 ①', A: [7, 11, 12] }, 2: { name: '분할선 ②', A: [7] } };
  // assoc(S, C) = Σ_{p∈S, q∈C} w_pq, broken down per node of S
  function assoc(S) {
    const per = S.map(v => { const terms = EDGES.filter(([p, q]) => p === v || q === v).map(([p, q, s]) => ({ to: p === v ? q : p, s })); return { v, terms, sum: terms.reduce((a, t) => a + t.s, 0) }; });
    return { per, total: per.reduce((a, n) => a + n.sum, 0) };
  }
  function split(A) {
    const B = C.filter(v => !A.includes(v)), cutEdges = EDGES.filter(([p, q]) => A.includes(p) !== A.includes(q));
    const cut = cutEdges.reduce((a, e) => a + e[2], 0), a1 = assoc(A), a2 = assoc(B);
    return { A, B, cutEdges, cut, a1, a2, ncut: cut / a1.total + cut / a2.total };
  }
  function mount() {
    const { h } = UI, NS = 'http://www.w3.org/2000/svg';
    let sp = 1, view = 'a1', focus = null;
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 400 380'); svg.classList.add('nca-svg');
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', '연결요소 C의 그래프. 강조한 에지가 지금 더하는 값입니다.');
    const table = h('div'), formula = h('div', { class: 'sift3d-formula mono' }), legend = h('p', { class: 'caption' });
    const splitSeg = UI.segmented([['1', '분할선 ① C₁={v7,v11,v12}'], ['2', '분할선 ② C₁={v7}']], '1', v => { sp = +v; focus = null; draw(); });
    const viewSeg = UI.segmented([['a1', 'assoc(C₁, C)'], ['a2', 'assoc(C₂, C)'], ['cut', 'cut(C₁, C₂)']], 'a1', v => { view = v; focus = null; draw(); });
    const panel = h('div', { class: 'card nca' },
      h('h3', {}, 'assoc를 그림으로: 무엇을 더하나', h('small', {}, '식 (5.11)(5.12) · 그림 5-11의 C')),
      h('p', { class: 'caption' }, '주황 노드 = C₁, 파랑 노드 = C₂, 숫자 = 유사도(9 − 거리). 위에서 분할선과 볼 항목을 고르면 그 값에 더해지는 에지가 굵은 테두리로 칠해집니다. 아래 표의 노드 줄이나 그림의 노드를 누르면 그 노드 몫만 따로 보입니다.'),
      h('div', { class: 'controls' }, splitSeg), h('div', { class: 'controls' }, viewSeg),
      h('div', { class: 'row nca-row' }, svg, h('div', { class: 'col', style: { flex: '1 1 300px' } }, legend, table)), formula);
    const xy = v => { const [r, c] = POS[v]; return [80 + (c - 1) * 120, 70 + (r - 1) * 120]; };
    const el = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; svg.append(e); return e; };
    function draw() {
      const r = split(SPLITS[sp].A), S = view === 'a1' ? r.A : view === 'a2' ? r.B : null;
      svg.replaceChildren();
      for (const [p, q, s] of EDGES) {
        const cross = r.A.includes(p) !== r.A.includes(q), inS = S && S.includes(p) && S.includes(q), touchS = S && (S.includes(p) || S.includes(q));
        const counted = view === 'cut' ? cross : touchS, times = view === 'cut' ? 1 : inS ? 2 : 1;
        const lit = focus != null ? (p === focus || q === focus) && counted : counted;
        const [x1, y1] = xy(p), [x2, y2] = xy(q);
        el('line', { x1, y1, x2, y2, class: 'nca-e' + (lit ? ' lit' : '') + (cross ? ' cross' : '') + (lit && times === 2 ? ' twice' : '') });
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        el('rect', { x: mx - 17, y: my - 13, width: 34, height: 26, rx: 6, class: 'nca-w' + (lit ? ' lit' : '') });
        el('text', { x: mx, y: my + 5, class: 'nca-wt' }, String(s));
        if (lit && view !== 'cut') el('text', { x: mx + 22, y: my - 12, class: 'nca-times' }, `×${focus != null ? 1 : times}`);
      }
      for (const v of C) {
        const [x, y] = xy(v), inA = r.A.includes(v), ring = S ? S.includes(v) : false;
        const g = el('circle', { cx: x, cy: y, r: 28, class: `nca-n ${inA ? 'c1' : 'c2'}${ring ? ' ring' : ''}${focus === v ? ' focus' : ''}` });
        g.style.cursor = ring ? 'pointer' : 'default'; g.addEventListener('click', () => { if (ring) { focus = focus === v ? null : v; draw(); } });
        el('text', { x, y: y + 6, class: 'nca-nt' }, 'v' + v);
      }
      const frac = (a, b) => `${a}/${b}`;
      if (view === 'cut') {
        legend.innerHTML = '<b>cut</b>은 C₁과 C₂ <b>사이를 가로지르는 에지</b>만 더합니다(빨간 점선). 노드 안쪽 에지는 더하지 않습니다.';
        table.replaceChildren(UI.dataTable(['잘리는 에지', '유사도'], [...r.cutEdges.map(([p, q, s]) => [`v${p} – v${q}`, s]), [h('b', {}, '합 = cut'), h('b', {}, r.cut)]]));
      } else {
        const a = view === 'a1' ? r.a1 : r.a2, name = view === 'a1' ? 'C₁' : 'C₂';
        legend.innerHTML = `<b>assoc(${name}, C)</b> = ${name}의 노드(굵은 테두리)마다 <b>붙은 에지를 전부</b> 더합니다. 상대가 C₁이든 C₂든 C 안이면 셉니다. ${name} <b>안쪽 에지는 양 끝에서 한 번씩 → ×2</b>, 가로지르는 에지는 ×1입니다.`;
        table.replaceChildren(UI.dataTable(['노드', '붙은 에지 (상대 노드: 유사도)', '합'], [...a.per.map(n => {
          const row = [h('button', { class: 'btn' + (focus === n.v ? ' primary' : ''), type: 'button', style: { padding: '0 8px' }, onclick: () => { focus = focus === n.v ? null : n.v; draw(); } }, 'v' + n.v), n.terms.map(t => `v${t.to}: ${t.s}`).join(' + '), n.sum];
          return row;
        }), [h('b', {}, `assoc(${name.replace('₁', '1').replace('₂', '2')}, C)`), a.per.map(n => n.sum).join(' + '), h('b', {}, a.total)]]));
      }
      const inner = s => EDGES.filter(([p, q]) => s.includes(p) && s.includes(q)).reduce((t, e) => t + e[2], 0);
      formula.textContent = (`${SPLITS[sp].name}:  C₁ = {${r.A.map(v => 'v' + v).join(', ')}},  C₂ = {${r.B.map(v => 'v' + v).join(', ')}}\n`
        + `cut = ${r.cutEdges.length > 1 ? r.cutEdges.map(e => e[2]).join(' + ') + ' = ' : ''}${r.cut}\n`
        + `assoc(C₁, C) = 2 × (C₁ 안쪽 ${inner(r.A)}) + cut ${r.cut} = ${r.a1.total}\n`
        + `assoc(C₂, C) = 2 × (C₂ 안쪽 ${inner(r.B)}) + cut ${r.cut} = ${r.a2.total}\n`
        + `ncut = ${frac(r.cut, r.a1.total)} + ${frac(r.cut, r.a2.total)} ≈ ${(r.cut / r.a1.total).toFixed(3)} + ${(r.cut / r.a2.total).toFixed(3)} = ${r.ncut.toFixed(3)}`
        + (sp === 2 ? '\n→ C₁이 v7 하나라 assoc이 7뿐 → 7/7 = 1 → ncut이 커져 불리' : '\n→ 두 조각 모두 assoc이 커서 ncut이 작음 → ncut 기준 최선')).replace(/₁/g, '1').replace(/₂/g, '2');
    }
    draw();
    return { panel };
  }
  return { C, EDGES, SPLITS, assoc, split, mount };
})();
if (typeof module !== 'undefined') module.exports = NcutAssoc;
