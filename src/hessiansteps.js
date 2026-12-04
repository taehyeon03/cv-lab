// One-pixel trace of the exact finite differences used by CV.hessian.
const HessianSteps = (() => {
  const MASKS = {
    dyy: [[0, 1, 0], [0, -2, 0], [0, 1, 0]],
    dxx: [[0, 0, 0], [1, -2, 1], [0, 0, 0]],
    dyx: [[.25, 0, -.25], [0, 0, 0], [-.25, 0, .25]],
    lap: [[0, 1, 0], [1, -4, 1], [0, 1, 0]],
  };
  const CODE = [
    'I = 원본 영상; 선택한 점 = (y, x);',
    'L = GaussianBlur(I, σ);  // 이미 주어졌다면 생략',
    'c = L[y][x];',
    'dyy = L[y+1][x] - 2*c + L[y-1][x];',
    'dxx = L[y][x+1] - 2*c + L[y][x-1];',
    'dyx = (L[y+1][x+1] - L[y+1][x-1]',
    '       - L[y-1][x+1] + L[y-1][x-1]) / 4;',
    'H = [[dyy, dyx], [dyx, dxx]];',
    'diagonalProduct = dyy * dxx;',
    'mixedSquare = dyx * dyx;',
    'C_det = diagonalProduct - mixedSquare;  // 식 (4.12)',
    'C_LOG = dyy + dxx;                     // 식 (4.13)',
    'return H, C_det, C_LOG;',
  ];
  const fmt = n => Number(n.toFixed(5)).toString(), num = n => n < 0 ? `(${fmt(n)})` : fmt(n);
  function trace({ image, H, sigma, y, x }, cv) {
    const read = (a, j, i) => a[cv.clamp(j, 0, a.length - 1)][cv.clamp(i, 0, a[0].length - 1)];
    const patch = a => [-1, 0, 1].map(j => [-1, 0, 1].map(i => read(a, y + j, x + i)));
    const original = patch(image), smooth = patch(H.g), c = smooth[1][1];
    const dyy = smooth[2][1] - 2 * c + smooth[0][1];
    const dxx = smooth[1][2] - 2 * c + smooth[1][0];
    const dyx = (smooth[2][2] - smooth[2][0] - smooth[0][2] + smooth[0][0]) / 4;
    const product = dyy * dxx, square = dyx * dyx, det = product - square, lap = dyy + dxx;
    const kernel = sigma > 0 ? cv.gaussKernel2D(sigma) : [[1]], r = (kernel.length - 1) / 2;
    let weighted = 0;
    kernel.forEach((row, j) => row.forEach((w, i) => { weighted += w * read(image, y + j - r, x + i - r); }));
    const frames = [
      { phase: 'source', line: 1, active: [], formula: `선택한 점의 원본 밝기 I(${y}, ${x}) = ${fmt(original[1][1])}`, note: '여기서 밝기와 미분값은 다릅니다. 먼저 중심점을 기준으로 주변 값을 읽습니다.' },
      { phase: 'smooth', line: 2, active: [], formula: sigma > 0 ? `L(${y}, ${x}) = Σ(가우시안 가중치 × 원본 밝기) = ${fmt(c)}` : 'L = 주어진 3×3 밝기 격자 (추가 가우시안 없음)', note: sigma > 0 ? `σ=${sigma}인 ${kernel.length}×${kernel.length} 가우시안으로 영상을 스무딩합니다. 아래 3×3은 필터가 아니라 스무딩이 끝난 밝기 값입니다. 경계에서는 가장 가까운 픽셀을 반복합니다.` : '시험형 예제는 스무딩이 끝난 값을 주었다고 가정합니다. 다음 단계부터 3×3만으로 손계산할 수 있습니다.' },
      { phase: 'center', line: 3, active: [[1, 1]], formula: `c = L(${y}, ${x}) = ${fmt(c)}`, note: '중심점 한 곳의 헤시안을 구합니다. 주변 아홉 곳의 헤시안을 모두 구하는 문제가 아닙니다.' },
      { phase: 'dyy', line: 4, active: [[0, 1], [1, 1], [2, 1]], formula: `dyy = ${num(smooth[2][1])} − 2×${num(c)} + ${num(smooth[0][1])} = ${fmt(dyy)}`, note: '가운데 열에 세로 [1, −2, 1]을 적용합니다. 세로 방향의 2차 미분입니다. 1차 미분을 제곱한 값이 아닙니다.' },
      { phase: 'dxx', line: 5, active: [[1, 0], [1, 1], [1, 2]], formula: `dxx = ${num(smooth[1][2])} − 2×${num(c)} + ${num(smooth[1][0])} = ${fmt(dxx)}`, note: '가운데 행에 가로 [1, −2, 1]을 적용합니다. 가로 방향의 경사가 어떻게 바뀌는지 계산합니다.' },
      { phase: 'dyx', line: [6, 7], active: [[0, 0], [0, 2], [2, 0], [2, 2]], formula: `dyx = (${num(smooth[2][2])} − ${num(smooth[2][0])} − ${num(smooth[0][2])} + ${num(smooth[0][0])}) ÷ 4 = ${fmt(dyx)}`, note: '아래 행의 가로 경사에서 위 행의 가로 경사를 뺍니다. 픽셀 간격 1의 중앙차분에서 나누기 2가 두 번 들어가므로 분모가 4입니다.' },
      { phase: 'matrix', line: 8, active: [], formula: `H = [[${fmt(dyy)}, ${fmt(dyx)}], [${fmt(dyx)}, ${fmt(dxx)}]]`, note: '교재 순서에 맞춰 dyy를 왼쪽 위, dxx를 오른쪽 아래에 넣습니다. dyx는 나머지 두 칸에 넣습니다.' },
      { phase: 'product', line: 9, active: [], formula: `대각선 곱 = ${num(dyy)} × ${num(dxx)} = ${fmt(product)}`, note: '식 (4.12)의 첫 부분입니다. 여기서 끝내면 혼합 미분의 영향을 빠뜨립니다.' },
      { phase: 'square', line: 10, active: [], formula: `혼합 미분의 제곱 = ${num(dyx)}² = ${fmt(square)}`, note: '행렬식에서 빼야 할 값입니다. 두 비대각 원소가 같아서 두 원소의 곱이 dyx²가 됩니다.' },
      { phase: 'det', line: 11, active: [], formula: `C_det = ${num(product)} − ${num(square)} = ${fmt(det)}`, note: '식 (4.12)는 곱과 뺄셈을 사용합니다. 이 값은 H의 고유값 두 개를 곱한 값과 같습니다.' },
      { phase: 'lap', line: 12, active: [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1]], formula: `C_LOG = ${num(dyy)} + ${num(dxx)} = ${fmt(lap)}`, note: '식 (4.13)은 두 방향의 2차 미분을 더합니다. 두 마스크를 더한 십자형 라플라시안 마스크로도 같은 값을 구할 수 있습니다. 식 (4.12)와 다른 점수입니다.' },
      { phase: 'result', line: 13, active: [], formula: `det(H) = ${fmt(det)} / trace(H) = ${fmt(lap)}`, note: '두 점수는 같은 H에서 계산하지만 일반적으로 서로 다릅니다. 고유값의 곱은 det, 고유값의 합은 trace입니다.' },
    ];
    const all = { c, dyy, dxx, dyx, product, square, det, lap };
    const available = ['c', 'dyy', 'dxx', 'dyx', 'H', 'product', 'square', 'det', 'lap'];
    frames.forEach((f, i) => {
      f.vars = { y, x, σ: sigma };
      const n = i >= 11 ? 9 : Math.max(0, i - 1);
      available.slice(0, n).forEach(k => { f.vars[k] = k === 'H' ? `[[${fmt(dyy)}, ${fmt(dyx)}], [${fmt(dyx)}, ${fmt(dxx)}]]` : +all[k].toFixed(6); });
    });
    return { frames, original, smooth, kernel, weighted, ...all };
  }
  function explainer() {
    const { h } = UI;
    const tile = (title, key, note) => h('div', { class: 'hess-filter' }, h('h4', {}, title), UI.matrixEl(MASKS[key], 2), h('p', {}, note));
    return h('section', { class: 'card hess-filters', 'aria-label': '식 4.12와 4.13 및 미분 필터' },
      h('h2', {}, '식 (4.12)와 (4.13)은 무엇이 다를까?'),
      UI.dataTable(['비교', '식 (4.12): 헤시안 행렬식', '식 (4.13): 라플라시안 / LoG'], [
        ['계산', 'C_det = dyy·dxx − dyx²', 'C_LOG = dyy + dxx'],
        ['고유값으로 표현', 'λ1·λ2', 'λ1 + λ2'],
        ['강한 반응의 예', '두 방향 모두 휘는 밝거나 어두운 덩어리', '덩어리뿐 아니라 에지 주변에도 반응'],
        ['필터 한 번으로 계산?', '불가능: 미분값의 곱·제곱을 계산해야 함', '가능: 아래 십자형 마스크를 스무딩 영상에 적용'],
      ]),
      h('h3', {}, '맞아요. [1, −2, 1]은 2차 미분 필터입니다.'),
      h('p', {}, '아래 필터는 가우시안으로 스무딩한 영상 L에 적용합니다. 문제에서 스무딩이 끝난 격자를 주면 가우시안 계산은 생략합니다. x는 오른쪽, y는 아래쪽으로 증가하며 픽셀 간격은 1입니다.'),
      h('div', { class: 'hess-filter-grid' },
        tile('dxx: 가로 2차 미분', 'dxx', '가운데 행에 가로 [1, −2, 1]을 적용합니다.'),
        tile('dyy: 세로 2차 미분', 'dyy', '가운데 열에 세로 [1, −2, 1]을 적용합니다.'),
        tile('dyx: 혼합 미분', 'dyx', '대각선 네 칸을 사용합니다. 세로와 가로에서 한 번씩 2로 나누면 각 계수의 크기가 ¼ = 0.25가 됩니다.'),
        tile('dxx + dyy: 라플라시안', 'lap', '가로·세로 마스크를 더하면 가운데가 −4인 십자형 마스크가 됩니다.')),
      h('h3', {}, '혼합 미분 필터의 0.25는 어디서 나올까?'),
      h('p', {}, '가운데 5에서 혼합 미분을 구합니다. 왼쪽 열과 오른쪽 열의 기울기를 먼저 비교해 보세요.'),
      UI.matrixEl([[12, 9, 8], [6, 5, 6], [8, 9, 12]]),
      h('ol', {},
        h('li', {}, '세로 기울기는 아래 값에서 위 값을 빼고 거리 2로 나눕니다. 왼쪽 열은 (8 − 12) ÷ 2 = −2입니다. 오른쪽 열은 (12 − 8) ÷ 2 = 2입니다.'),
        h('li', {}, '오른쪽 열의 기울기에서 왼쪽 열의 기울기를 뺍니다. 두 열 사이도 2칸이므로 (2 − (−2)) ÷ 2 = 2입니다.')),
      h('p', {}, '두 나눗셈을 합치면 [(12 − 8) − (8 − 12)] ÷ 4입니다. 이 식을 각 모서리의 밝기에 나눠 곱하면 오른쪽 아래와 왼쪽 위는 +¼, 오른쪽 위와 왼쪽 아래는 −¼입니다. 필터는 이 계수를 소수 ±0.25로 적어 둔 것입니다.'),
      h('p', { class: 'note' }, 'dyy는 y 방향으로 두 번 미분한 값입니다. 해리스에서 쓴 (dy)²처럼 1차 미분을 제곱한 값과 구분하세요. 이 페이지는 위 마스크를 사용하며, 라플라시안의 부호가 반대인 마스크를 쓰는 자료도 있습니다.'));
  }
  function mount(title = '선택한 점의 헤시안: 의사 코드 계산') {
    const { h } = UI;
    let last, data, frame, mode = 'image';
    const location = h('p', { class: 'caption' }), formula = h('pre', { class: 'hess-current-formula' }), matrix = h('div'), mask = h('div'), grid = h('div');
    const selected = h('button', { class: 'btn', type: 'button', 'aria-pressed': 'true', onclick: () => { if (last) { mode = 'image'; load(last); } } }, '선택한 영상의 점');
    const manual = h('button', { class: 'btn', type: 'button', 'aria-pressed': 'false', onclick: () => {
      mode = 'manual'; const image = [[12, 9, 8], [6, 5, 6], [8, 9, 12]];
      load({ image, H: CV.hessian(image, 0), sigma: 0, y: 1, x: 1 });
    } }, '3×3 손계산 예제 · 가우시안 생략');
    const st = UI.Stepper({ code: CODE, title: '헤시안 계산 의사 코드', render: f => { frame = f; draw(); } });
    st.panel.classList.add('hess-code');
    const panel = h('section', { class: 'hess-calculation', 'aria-label': title }, h('h3', {}, title),
      h('div', { class: 'controls' }, selected, manual), location,
      h('div', { class: 'hess-calc-layout' }, h('div', { class: 'hess-calc-left' }, grid, mask, formula, matrix,
        h('p', { class: 'caption' }, '격자는 소수 다섯째 자리까지 표시합니다. 계산에는 반올림하기 전 값을 사용합니다. 파란 칸은 이번 단계에서 읽는 밝기 값입니다.')), st.panel));
    function draw() {
      if (!data || !frame) return;
      const source = frame.phase === 'source', patch = source ? data.original : data.smooth;
      const table = h('table', { class: 'hess-patch' }, h('caption', {}, source ? '원본의 3×3 밝기 값' : '스무딩이 끝난 3×3 밝기 값 L'));
      patch.forEach((row, y) => { const tr = h('tr'); row.forEach((v, x) => tr.append(h('td', { class: frame.active.some(([j, i]) => j === y && i === x) ? 'hess-active' : '' }, h('span', {}, fmt(v)), y === 1 && x === 1 ? h('small', {}, '중심') : null))); table.append(tr); });
      grid.replaceChildren(table);
      const activeMask = MASKS[frame.phase];
      mask.replaceChildren(h('h4', {}, activeMask ? '이번에 적용하는 마스크' : frame.phase === 'smooth' ? '먼저 적용한 가우시안' : '이번 단계'),
        activeMask ? UI.matrixEl(activeMask, 2) : h('p', {}, frame.phase === 'smooth' ? (mode === 'manual' ? '없음 · 격자가 이미 주어진 문제입니다.' : `σ=${last.sigma}, ${data.kernel.length}×${data.kernel.length}의 정규화된 가우시안 가중치를 원본 영상에 적용합니다.`) : '오른쪽 의사 코드에서 강조한 줄을 실행합니다.'));
      formula.textContent = frame.formula;
      const show = ['matrix', 'product', 'square', 'det', 'lap', 'result'].includes(frame.phase);
      matrix.replaceChildren(...(show ? [h('p', {}, 'H (교재의 y, x 순서)'), UI.matrixEl([[data.dyy, data.dyx], [data.dyx, data.dxx]], 4)] : []));
    }
    function load(args) {
      data = trace(args, CV); selected.setAttribute('aria-pressed', String(mode === 'image')); manual.setAttribute('aria-pressed', String(mode === 'manual'));
      location.textContent = mode === 'manual' ? '시험형 예제: 스무딩이 끝난 3×3 격자에서 가운데 5인 점의 H와 두 점수를 구합니다.' : `현재 영상의 (y=${args.y}, x=${args.x}), σ=${args.sigma}. 점을 바꾸면 계산도 처음부터 갱신됩니다.`;
      st.load(data.frames);
    }
    function update(args) {
      if (last && last.H === args.H && last.y === args.y && last.x === args.x && last.sigma === args.sigma) return;
      last = args; mode = 'image'; load(args);
    }
    return { panel, update, stop: st.stop };
  }
  return { trace, mount, explainer, MASKS, CODE };
})();
if (typeof module !== 'undefined') module.exports = HessianSteps;
