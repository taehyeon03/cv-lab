// SURF extremum search in 3D: the image stays the same size while the box mask grows,
// det(H) maps are stacked by mask size, and each candidate is compared with 26 neighbours.
const Surf3D = (() => {
  const phases = ['원본', '마스크 키우기', 'det(H) 계산', '스케일 공간', '임계값', '26개 비교', '검출 결과'];
  const ids = ['source', 'masks', 'hessian', 'volume', 'threshold', 'neighbors', 'result'];
  const N = 72, THR = 0.02, WGT = 0.9;
  const fmt = (v, digits = 4) => Number(v.toFixed(digits)).toString();
  // Two blobs sized so that one peaks at the 15×15 mask and the other at the 21×21 mask.
  function sample(kind = 'bright') {
    return Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => {
      const a = Math.exp(-((x - 22) ** 2 + (y - 24) ** 2) / (2 * 2.5 ** 2));
      const b = Math.exp(-((x - 47) ** 2 + (y - 46) ** 2) / (2 * 4.2 ** 2));
      return kind === 'mixed' ? 0.5 + 0.45 * a - 0.45 * b : 0.1 + 0.85 * a + 0.85 * b;
    }));
  }
  // Mask responses at one pixel, exactly as CV.surfDet computes them.
  function responses(ii, L, y, x, cv) {
    const B = cv.surfBoxes(L), area = L * L;
    const resp = list => list.reduce((s, [y0, x0, y1, x1, wt]) => s + wt * cv.boxSum(ii, y + y0, x + x0, y + y1, x + x1), 0) / area;
    const dyy = resp(B.yy), dxx = resp(B.xx), dyx = resp(B.yx);
    return { dyy, dxx, dyx, det: dyy * dxx - (WGT * dyx) ** 2 };
  }
  // Integral-image lookups one det(H) needs: every box costs four corners; shared corners are read once.
  function lookups(L, cv) {
    const boxes = Object.values(cv.surfBoxes(L)).flat(), seen = new Set();
    boxes.forEach(([y0, x0, y1, x1]) => [[y0 - 1, x0 - 1], [y0 - 1, x1], [y1, x0 - 1], [y1, x1]].forEach(p => seen.add(p.join(','))));
    return { boxes: boxes.length, reads: boxes.length * 4, distinct: seen.size };
  }
  function neighborhood(maps, c) {
    const { l, y, x } = c, center = maps[l][y][x], cells = [];
    for (let d = -1; d <= 1; d++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (d === 0 && dy === 0 && dx === 0) continue;
      cells.push({ d, dy, dx, value: maps[l + d][y + dy][x + dx] });
    }
    const smaller = cells.filter(n => n.value < center).length, larger = cells.filter(n => n.value > center).length;
    // det(H) is positive for bright and dark blobs alike, so SURF keeps only maxima.
    return { center, cells, smaller, larger, type: smaller === 26 ? 1 : 0 };
  }
  function detect(maps, sizes, limit) {
    const kps = [];
    for (let l = 1; l <= 2; l++) {
      const b = (sizes[l + 1] - 1) / 2 + 1;
      for (let y = b; y < N - b; y++) for (let x = b; x < N - b; x++) {
        if (maps[l][y][x] < limit) continue;
        if (neighborhood(maps, { l, y, x }).type) kps.push({ l, y, x, L: sizes[l], v: maps[l][y][x], s: 1.2 * sizes[l] / 9 });
      }
    }
    return kps.sort((a, b) => b.v - a.v);
  }
  function createModel(image, cv) {
    const ii = cv.integral(image), sizes = cv.surfSizes(0);
    const maps = sizes.map(L => cv.surfDet(ii, L, N, N, WGT));
    const max = Math.max(...maps.flat(2)), limit = THR * max;
    const candidates = detect(maps, sizes, limit);
    const candidate = candidates[0] || { l: 1, y: N / 2, x: N / 2 };
    const frames = [{ phase: 'source' }];
    for (let layer = 0; layer < 4; layer++) frames.push({ phase: 'masks', layer });
    frames.push({ phase: 'hessian' }, { phase: 'volume' }, { phase: 'threshold' });
    for (let done = 0; done <= 26; done++) frames.push({ phase: 'neighbors', done });
    frames.push({ phase: 'result' });
    return { image, ii, sizes, maps, max, limit, candidates, candidate, frames };
  }
  function mount() {
    const { h } = UI;
    let model = createModel(sample(), CV), candidate = { ...model.candidate }, index = 0, inspected = null;
    let THREE, scene, camera, renderer, controls, group, resize, removal, themeObserver, stopped = false;
    let picks = [], labels = [];
    const stage = h('div', { class: 'sift3d-stage' });
    const overlay = h('div', { class: 'sift3d-overlay', 'aria-hidden': 'true' });
    const loading = h('p', { class: 'sift3d-loading', role: 'status' }, '입체 화면을 준비하고 있습니다.');
    stage.append(overlay, loading);
    const title = h('h3'), note = h('p'), formula = h('div', { class: 'sift3d-formula mono' });
    const values = h('dl', { class: 'sift3d-values' });
    const detail = h('p', { class: 'note', 'aria-live': 'polite' });
    const pixel = h('p', { class: 'sift3d-pixel mono' });
    const caption = h('p', { class: 'sift3d-caption' });
    const count = h('output', { class: 'mono', 'aria-live': 'polite' });
    const prev = h('button', { class: 'btn', type: 'button', onclick: () => go(index - 1) }, '이전 단계');
    const next = h('button', { class: 'btn primary', type: 'button', onclick: () => go(index + 1) }, '다음 단계');
    const finish = h('button', { class: 'btn', type: 'button', onclick: () => go(model.frames.findIndex(f => f.phase === 'result')) }, '비교 결과 보기');
    const range = h('input', { type: 'range', min: 0, max: model.frames.length - 1, value: 0, 'aria-label': 'SURF 극점 찾기 전체 과정', oninput: e => go(+e.target.value) });
    const tabs = ids.map((id, n) => h('button', { class: 'sift3d-tab', type: 'button', 'aria-pressed': String(n === 0), onclick: () => go(model.frames.findIndex(f => f.phase === id)) }, h('span', {}, String(n + 1)), phases[n]));
    const example = UI.select([['bright', '크기가 다른 밝은 점'], ['mixed', '밝은 점과 어두운 점']], 'bright', kind => {
      model = createModel(sample(kind), CV); candidate = { ...model.candidate }; inspected = null; fillCandidates(); refresh();
    }, 'surf3d-example');
    const pointSelect = h('select', { id: 'surf3d-point', 'aria-label': '비교할 점', onchange: () => {
      const choice = +pointSelect.value;
      candidate = choice === -1 ? { ...model.candidate, x: model.candidate.x + 2 } : { ...model.candidates[choice] };
      inspected = null; refresh();
    } });
    const neighborhoods = h('div', { class: 'sift3d-neighbor-grids' });
    const grids = h('details', { class: 'sift3d-grid-details' }, h('summary', {}, '26개 이웃을 숫자 격자로 확인하기'), neighborhoods);
    const panel = h('section', { class: 'card sift3d', 'aria-label': 'SURF 극점 찾기를 입체로 따라가기' },
      h('div', { class: 'sift3d-heading' }, h('div', {}, h('h2', {}, 'SURF 극점 찾기를 입체로 따라가기'), h('p', {}, '영상은 그대로 두고 마스크만 키워 det(H) 맵을 쌓은 뒤, 위·아래 마스크 크기까지 26개 이웃과 비교합니다.')), h('span', { class: 'pill' }, 'Three.js')),
      h('div', { class: 'sift3d-settings' }, UI.labeled('예제 영상', example), UI.labeled('비교할 점', pointSelect)),
      h('nav', { class: 'sift3d-tabs', 'aria-label': 'SURF 과정 선택' }, tabs),
      h('div', { class: 'sift3d-layout' },
        h('div', { class: 'sift3d-visual' }, stage, h('div', { class: 'sift3d-camera controls' },
          h('button', { class: 'btn', type: 'button', onclick: () => setCamera(false) }, '입체로 보기'),
          h('button', { class: 'btn', type: 'button', onclick: () => setCamera(true) }, '위에서 보기'),
          h('span', { class: 'caption' }, '드래그로 회전 · 휠로 확대')), caption),
        h('div', { class: 'sift3d-explain' }, title, note, formula, values, detail, pixel)),
      h('div', { class: 'sift3d-navigation' }, prev, range, count, next, finish), grids,
      h('p', { class: 'sift3d-footnote' }, '높이는 실제 깊이가 아니라 마스크 크기 순서입니다. 원본 밝기는 0~1입니다. det(H) 색 진하기는 |값|/최댓값의 제곱근이며, 주황이 양수(블롭), 파랑이 음수(안장점·에지), 회색이 0 부근입니다. 예제 영상에서 실제로 계산한 값을 표시합니다.'));
    function fillCandidates() {
      pointSelect.replaceChildren(...model.candidates.slice(0, 8).map((k, n) => h('option', { value: n }, `후보 ${n + 1}: 마스크 ${k.L}×${k.L}, (${k.x}, ${k.y})`)), h('option', { value: -1 }, '첫 후보에서 두 칸 옆의 점'));
      if (!model.candidates.length) { pointSelect.replaceChildren(h('option', { value: -1 }, '영상 중앙의 점')); candidate = { ...model.candidate }; }
      pointSelect.value = model.candidates.length ? '0' : '-1';
    }
    function go(i) {
      const oldPhase = model.frames[index].phase;
      index = Math.max(0, Math.min(model.frames.length - 1, i)); inspected = null; refresh();
      if (oldPhase !== model.frames[index].phase) setCamera(false);
    }
    function stat(entries) { values.replaceChildren(...entries.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])); }
    function showGrids(Nb, done) {
      neighborhoods.replaceChildren(...[-1, 0, 1].map(d => {
        const L = model.sizes[candidate.l + d];
        const table = h('table', { class: 'sift3d-grid' }, h('caption', {}, `${L}×${L} 마스크${d === 0 ? ' · 현재 층' : d < 0 ? ' · 작은 마스크' : ' · 큰 마스크'}`));
        const body = h('tbody');
        for (let dy = -1; dy <= 1; dy++) {
          const tr = h('tr');
          for (let dx = -1; dx <= 1; dx++) {
            const isCenter = d === 0 && dy === 0 && dx === 0;
            const order = Nb.cells.findIndex(c => c.d === d && c.dy === dy && c.dx === dx);
            const value = model.maps[candidate.l + d][candidate.y + dy][candidate.x + dx];
            tr.append(h('td', { class: isCenter ? 'sift3d-center' : order < done ? 'sift3d-checked' : '', 'aria-label': `${isCenter ? '검사할 X' : '이웃'}, 값 ${value}` }, (isCenter ? 'X ' : '') + fmt(value * 1000, 2)));
          }
          body.append(tr);
        }
        table.append(body); return table;
      }));
    }
    function refresh() {
      if (stopped) return;
      const f = model.frames[index], p = ids.indexOf(f.phase), Nb = neighborhood(model.maps, candidate), done = f.phase === 'result' ? 26 : f.done || 0;
      const L = model.sizes[candidate.l], cost = lookups(L, CV);
      tabs.forEach((b, n) => b.setAttribute('aria-pressed', String(n === p)));
      count.textContent = `${index + 1} / ${model.frames.length}`; range.value = index;
      prev.disabled = index === 0; next.disabled = index === model.frames.length - 1;
      finish.hidden = f.phase !== 'neighbors';
      pixel.textContent = ''; detail.className = 'note';
      grids.hidden = !['neighbors', 'result'].includes(f.phase); showGrids(Nb, done);
      caption.textContent = '각 평면은 영상 한 장입니다.';
      if (f.phase === 'source') {
        title.textContent = '원본 영상과 적분 영상을 한 번 만듭니다.';
        note.textContent = '크기가 다른 점 두 개를 넣었습니다. 작은 점은 작은 마스크에서, 큰 점은 큰 마스크에서 가장 강하게 반응할 것입니다.';
        formula.textContent = 'ii(y, x) = Σ f(y\', x\')   (y\' ≤ y, x\' ≤ x)';
        stat([['영상 크기', `${N} × ${N} 픽셀`], ['적분 영상', '한 번만 계산 · 이후 재사용'], ['이번 옥타브 마스크', model.sizes.map(s => `${s}`).join(', ')]]);
        detail.textContent = 'SIFT는 여기서 영상을 흐리게 하고 줄입니다. SURF는 영상을 건드리지 않습니다. 다음 단계에서 마스크 크기만 바꿉니다.';
      } else if (f.phase === 'masks') {
        const Lm = model.sizes[f.layer], c = lookups(Lm, CV);
        title.textContent = `${Lm}×${Lm} 마스크로 모든 픽셀의 det(H)를 구합니다.`;
        note.textContent = '왼쪽 원본의 사각형이 마스크가 덮는 범위입니다. 오른쪽에 같은 크기(72×72)의 det(H) 맵이 한 장씩 쌓입니다. 영상은 한 번도 줄지 않았습니다.';
        formula.textContent = `L = ${model.sizes.join(' → ')}   (증가폭 6)\ns = 1.2 × L / 9 = ${fmt(1.2 * Lm / 9, 3)}`;
        stat([['마스크 크기', `${Lm} × ${Lm}`], ['맵 크기', `${N} × ${N} → 그대로`], ['일반 컨볼루션이라면', `픽셀당 ${Lm * Lm * 3}번 곱셈`], ['적분 영상 조회', `픽셀당 ${c.distinct}번 (마스크 크기와 무관)`]]);
        detail.textContent = '마스크가 커질수록 더 큰 블롭에 반응합니다. 가장자리에서는 마스크가 영상 밖으로 나가므로 값을 0으로 둡니다. 그래서 큰 마스크일수록 맵 테두리의 빈 띠가 넓어집니다.';
        caption.textContent = '왼쪽: 원본과 마스크 범위. 오른쪽: 마스크 크기별 det(H) 맵 네 장. 강조한 평면이 현재 크기입니다.';
      } else if (f.phase === 'hessian') {
        const r = responses(model.ii, L, candidate.y, candidate.x, CV);
        title.textContent = `한 픽셀 (${candidate.x}, ${candidate.y})에서 det(H)를 계산합니다.`;
        note.textContent = `${L}×${L} 크기의 D_yy, D_xx, D_yx 마스크를 같은 위치에 댑니다. 각 마스크는 상수 값 상자 몇 개이므로 상자 합의 가중합으로 끝납니다.`;
        formula.textContent = `det(H) = D_yy·D_xx − (0.9·D_yx)²\n= ${fmt(r.dyy)} × ${fmt(r.dxx)} − (0.9 × ${fmt(r.dyx)})²\n= ${fmt(r.det, 5)}`;
        stat([['D_yy (상자 3개)', fmt(r.dyy)], ['D_xx (상자 3개)', fmt(r.dxx)], ['D_yx (상자 4개)', fmt(r.dyx)], ['상자 합 조회', `상자 ${cost.boxes}개 × 4 = ${cost.reads}번 → 겹치는 모서리 빼면 ${cost.distinct}번`]]);
        detail.textContent = 'D_yy와 D_xx가 같은 부호로 크고 D_yx가 작으면 det가 큰 양수입니다. 이것이 블롭입니다. 에지처럼 한 방향만 크면 det가 작고, 안장점이면 음수입니다. 0.9는 박스 근사 오차를 보정하는 가중치입니다. 값은 마스크 넓이 L²로 나눠 크기가 달라도 비교할 수 있게 했습니다.';
        caption.textContent = '흰색 +1, 파랑 −1/−2, 회색 0. 세 마스크의 응답을 식에 넣으면 이 픽셀의 det(H) 하나가 나옵니다.';
      } else if (f.phase === 'volume') {
        title.textContent = 'det(H) 맵을 마스크 크기 순서로 쌓으면 스케일 공간이 됩니다.';
        note.textContent = '가로·세로는 위치, 높이는 마스크 크기입니다. 맨 아래(9)와 맨 위(27)는 비교용입니다. 위·아래가 모두 있는 가운데 두 장(15, 21)에서만 극점을 찾습니다. 평면을 누르면 그 위치로 26개 비교를 시작합니다.';
        formula.textContent = '(x, y, L)에서 지역 최댓값 찾기';
        stat([['비교용 층', `${model.sizes[0]}, ${model.sizes[3]}`], ['극점을 찾는 층', `${model.sizes[1]}, ${model.sizes[2]}`], ['비교에 쓰는 값', '원본이 아니라 det(H)'], ['SIFT와 차이', 'DoG 5장 → det(H) 4장']]);
        detail.textContent = 'SIFT는 DoG에서 최대와 최소를 모두 찾습니다. det(H)는 밝은 블롭과 어두운 블롭 모두 양수이므로 SURF는 최댓값만 찾으면 됩니다. "밝은 점과 어두운 점" 예제로 바꿔 확인해 보세요.';
      } else if (f.phase === 'threshold') {
        const v = model.maps[candidate.l][candidate.y][candidate.x];
        title.textContent = '임계값보다 작은 응답은 비교 전에 버립니다.';
        note.textContent = `왼쪽은 ${L}×${L} 층의 det(H) 전체, 오른쪽은 임계값을 넘는 값만 남긴 맵입니다. 평탄한 곳, 에지, 안장점(음수)은 여기서 대부분 사라집니다.`;
        formula.textContent = `det(H) ≥ T = ${THR} × max\nT = ${THR} × ${fmt(model.max, 5)} = ${fmt(model.limit, 6)}`;
        stat([['검사할 점의 det', fmt(v, 6)], ['통과 여부', v >= model.limit ? '통과 → 26개 비교로' : '탈락'], ['이 층에서 통과한 픽셀', `${model.maps[candidate.l].flat().filter(x => x >= model.limit).length}개 / ${N * N}`]]);
        detail.textContent = '26개 비교는 비싸지 않지만 노이즈에도 지역 최댓값은 생깁니다. 응답이 약한 점을 먼저 버리면 의미 있는 블롭만 남습니다. 임계값을 낮추면 키포인트가 늘고, 높이면 줄어듭니다.';
        caption.textContent = '오른쪽 맵에서 남은 주황 덩어리가 극점 후보입니다.';
      } else if (f.phase === 'neighbors') {
        title.textContent = `중심 X와 이웃을 비교합니다: ${done} / 26`;
        note.textContent = '세 det(H) 맵의 3×3 영역을 확대했습니다. 위는 큰 마스크, 아래는 작은 마스크입니다. 다음 단계를 누르면 이웃 하나씩 검사합니다.';
        formula.textContent = `같은 층 8개 + ${model.sizes[candidate.l - 1]}×${model.sizes[candidate.l - 1]} 층 9개 + ${model.sizes[candidate.l + 1]}×${model.sizes[candidate.l + 1]} 층 9개 = 26개`;
        const checked = Nb.cells.slice(0, done), lower = checked.filter(c => c.value < Nb.center).length;
        stat([['검사할 중심값 X', fmt(Nb.center, 6)], ['X보다 작은 이웃', `${lower} / ${done}`], ['X 이상인 이웃', `${done - lower} / ${done}`]]);
        if (!done) detail.textContent = '아직 비교하지 않았습니다. 숫자 격자를 펼치거나 입체 화면의 칸을 눌러 실제 값을 확인할 수 있습니다. 격자 숫자는 보기 쉽게 1000을 곱했습니다.';
        else {
          const n = Nb.cells[done - 1], rel = Nb.center > n.value ? '>' : Nb.center < n.value ? '<' : '=';
          detail.textContent = `${n.d < 0 ? '작은 마스크' : n.d > 0 ? '큰 마스크' : '같은 층'}의 이웃: X ${fmt(Nb.center, 6)} ${rel} ${fmt(n.value, 6)}. ${lower === done ? '지금까지 X가 모두보다 큽니다.' : '이웃 중 X 이상인 값이 있어 최댓값이 아닙니다.'}`;
        }
        caption.textContent = '높이는 마스크 크기입니다. 금색 X가 중심입니다. 초록 테두리는 비교한 이웃, 진한 테두리는 이번에 비교한 이웃입니다. 숫자는 det(H) × 1000입니다.';
      } else {
        const s = 1.2 * L / 9, next = CV.surfSizes(1);
        title.textContent = Nb.type ? '26개 모두보다 큽니다. SURF 키포인트입니다.' : '26개 모두보다 크지 않습니다. 후보에서 제외합니다.';
        note.textContent = `통과한 점은 위치 (x, y)와 그 점을 가장 잘 잡은 마스크 크기 L을 함께 얻습니다. 원은 모든 키포인트이고, 굵은 원이 지금 검사한 점입니다.`;
        formula.textContent = Nb.type ? `X > 이웃 26개 모두\ns = 1.2 × ${L} / 9 = ${fmt(s, 3)}` : '엄격한 지역 최대 조건을 만족하지 않음';
        stat([['X보다 작은 이웃', `${Nb.smaller}개`], ['X 이상인 이웃', `${26 - Nb.smaller}개`], ['이 예제의 키포인트', `${model.candidates.length}개`], ['키포인트별 마스크', model.candidates.map(k => `${k.L}`).join(', ') || '없음']]);
        detail.textContent = `작은 점은 작은 마스크, 큰 점은 큰 마스크에서 최대가 됩니다. 이것이 스케일 불변성입니다. 더 큰 블롭은 다음 옥타브(${next.join(', ')})에서 찾습니다. 원 논문은 이후 위치·스케일을 보간해 다듬고, Haar 응답으로 방향과 기술자를 만듭니다.`;
        caption.textContent = '원 반지름은 √2·s입니다. 원의 크기는 밝기나 실제 깊이가 아니라 검출된 스케일입니다.';
      }
      if (inspected) pixel.textContent = inspected;
      if (THREE) buildScene();
    }
    function setCamera(top) {
      if (!camera) return;
      const phase = model.frames[index].phase, flat = ['source', 'hessian', 'threshold', 'result'].includes(phase);
      camera.up.set(0, 1, 0);
      camera.position.set(...(top ? [0, 17, .01] : ['hessian', 'threshold'].includes(phase) ? [0, 13, 12] : flat ? [0, 11, 9] : phase === 'neighbors' ? [9, 9, 12] : phase === 'masks' ? [0, 10, 15] : [9, 10, 13]));
      controls.target.set(0, flat ? 1 : 3, 0); controls.update(); render();
    }
    function clearScene() {
      if (group) {
        scene.remove(group);
        group.traverse(o => { o.geometry?.dispose(); const mats = Array.isArray(o.material) ? o.material : [o.material]; mats.forEach(m => { m?.map?.dispose(); m?.dispose(); }); });
      }
      group = new THREE.Group(); scene.add(group); picks = []; labels = []; overlay.replaceChildren();
    }
    function color(token) { return new THREE.Color(UI.tok(token)); }
    function label(text, pos, cls = '') {
      const el = h('span', { class: `sift3d-label ${cls}` }, text); overlay.append(el); labels.push({ el, pos: new THREE.Vector3(...pos) });
    }
    function texture(data, signed, max) {
      const height = data.length, width = data[0].length, canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d'), out = ctx.createImageData(width, height);
      const negative = color('--neg'), positive = color('--orange');
      data.forEach((row, y) => row.forEach((v, x) => {
        const q = (y * width + x) * 4;
        if (signed) {
          const t = Math.sqrt(Math.min(1, Math.abs(v) / (max || 1))), c = v < 0 ? negative : positive;
          for (let j = 0; j < 3; j++) out.data[q + j] = Math.round(110 * (1 - t) + 255 * c[['r', 'g', 'b'][j]] * t);
        } else out.data[q] = out.data[q + 1] = out.data[q + 2] = Math.max(0, Math.min(255, Math.round(v * 255)));
        out.data[q + 3] = 255;
      }));
      ctx.putImageData(out, 0, 0); const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.NearestFilter; return tex;
    }
    function maskTexture(L, which) {
      const m = CV.surfMask(L, which), canvas = document.createElement('canvas'); canvas.width = canvas.height = L;
      const ctx = canvas.getContext('2d'), out = ctx.createImageData(L, L), neg = color('--neg');
      m.forEach((row, y) => row.forEach((v, x) => {
        const q = (y * L + x) * 4, rgb = v > 0 ? [245, 245, 245] : v < 0 ? [0, 1, 2].map(j => Math.round(255 * neg[['r', 'g', 'b'][j]] * (v === -2 ? 1 : .75))) : [120, 120, 120];
        out.data.set([...rgb, 255], q);
      }));
      ctx.putImageData(out, 0, 0); const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; return tex;
    }
    function line(a, b, col) {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]);
      group.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: col })));
    }
    function outline(cx, cy, cz, size, col) {
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(size, size)), new THREE.LineBasicMaterial({ color: col }));
      edge.rotation.x = -Math.PI / 2; edge.position.set(cx, cy, cz); group.add(edge);
    }
    function plane(data, cx, cy, size, text, { signed = false, max = 1, opacity = 1, active = false, layer, map } = {}) {
      const mat = new THREE.MeshBasicMaterial({ map: map || texture(data, signed, max), side: THREE.DoubleSide, transparent: opacity < 1, opacity, depthWrite: opacity === 1 });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat); mesh.rotation.x = -Math.PI / 2; mesh.position.set(cx, cy, 0); group.add(mesh);
      mesh.userData = { data, layer }; picks.push(mesh);
      outline(cx, cy + .015, 0, size + .04, color(active ? '--orange' : '--rule'));
      label(text, [cx - size / 2, cy + .25, size / 2 + .1], active ? 'active' : '');
      return mesh;
    }
    // world position of image pixel (x, y) on a plane centred at (cx, cy) with side `size`
    const at = (x, y, cx, cy, size) => [cx + (x + .5) / N * size - size / 2, cy, (y + .5) / N * size - size / 2];
    function buildScene() {
      clearScene();
      const frame = model.frames[index], phase = frame.phase, scaleColor = color('--muted');
      const max = Math.max(...model.maps.flat(2).map(Math.abs), 1e-9), L = model.sizes[candidate.l];
      if (phase === 'source') plane(model.image, 0, .1, 8, `원본 ${N} × ${N}`);
      else if (phase === 'masks') {
        const Lm = model.sizes[frame.layer], src = model.candidate;
        plane(model.image, -3.6, 0, 5.6, `원본 · 마스크 ${Lm}×${Lm}`, { active: true });
        const [mx, , mz] = at(src.x, src.y, -3.6, 0, 5.6);
        const side = Lm / N * 5.6, foot = new THREE.Mesh(new THREE.PlaneGeometry(side, side), new THREE.MeshBasicMaterial({ color: color('--orange'), transparent: true, opacity: .35, side: THREE.DoubleSide, depthWrite: false }));
        foot.rotation.x = -Math.PI / 2; foot.position.set(mx, .05, mz); group.add(foot); outline(mx, .06, mz, side, color('--orange'));
        label(`${Lm}×${Lm}`, [mx, .5, mz - side / 2], 'active');
        model.maps.forEach((m, j) => plane(m, 3.4, j * 1.7, 5.6, `det(H) · ${model.sizes[j]}×${model.sizes[j]}`, { signed: true, max, opacity: j === frame.layer ? 1 : j < frame.layer ? .3 : .08, active: j === frame.layer }));
        line([-.6, .1, 0], [.4, frame.layer * 1.7, 0], color('--orange'));
        line([6.5, 0, 0], [6.5, 5.6, 0], scaleColor); label('마스크 크기', [6.5, 6.1, 0]);
      } else if (phase === 'hessian') {
        const r = responses(model.ii, L, candidate.y, candidate.x, CV);
        [['yy', 'D_yy', r.dyy], ['xx', 'D_xx', r.dxx], ['yx', 'D_yx', r.dyx]].forEach(([which, name, v], j) => {
          plane(null, (j - 1) * 4.4, .1, 3.8, `${name} = ${fmt(v)}`, { map: maskTexture(L, which), active: true });
        });
        label(`det = ${fmt(r.dyy)}·${fmt(r.dxx)} − (0.9·${fmt(r.dyx)})² = ${fmt(r.det, 5)}`, [0, .2, 3.2], 'center');
      } else if (phase === 'volume') {
        model.maps.forEach((m, j) => plane(m, 0, j * 2.2, 7, `${model.sizes[j]}×${model.sizes[j]} · ${j === 0 || j === 3 ? '비교용' : '극점 검사'}`, { signed: true, max, opacity: j === 0 || j === 3 ? .22 : .9, active: j === candidate.l, layer: j }));
        line([-4.4, 0, 0], [-4.4, 7.2, 0], scaleColor); label('마스크 크기 ↑', [-4.4, 7.7, 0]);
      } else if (phase === 'threshold') {
        const m = model.maps[candidate.l], kept = m.map(row => row.map(v => (v >= model.limit ? v : 0)));
        plane(m, -3.4, .1, 6, `${L}×${L} det(H) 전체`, { signed: true, max });
        plane(kept, 3.4, .1, 6, `det ≥ T 만 남김`, { signed: true, max, active: true });
        const [px, , pz] = at(candidate.x, candidate.y, 3.4, .1, 6);
        outline(px, .2, pz, .35, new THREE.Color('#e6b94e'));
      } else if (phase === 'neighbors') {
        const Nb = neighborhood(model.maps, candidate), scale = Math.max(Math.abs(Nb.center), ...Nb.cells.map(c => Math.abs(c.value)), 1e-9);
        const here = Nb.cells[(frame.done || 0) - 1];
        for (let d = -1; d <= 1; d++) {
          const base = (d + 1) * 2.9, Ld = model.sizes[candidate.l + d];
          label(`${Ld}×${Ld} · ${d === 0 ? '같은 층: 8개' : '9개'}`, [-4.3, base + .2, 2.8]);
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const isCenter = d === 0 && dy === 0 && dx === 0, value = model.maps[candidate.l + d][candidate.y + dy][candidate.x + dx];
            const order = Nb.cells.findIndex(c => c.d === d && c.dy === dy && c.dx === dx), checked = order >= 0 && order < frame.done;
            const col = isCenter ? new THREE.Color('#e6b94e') : color(value < 0 ? '--neg' : '--orange').lerp(color('--surface'), .7 * (1 - Math.abs(value) / scale));
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.85, .12, 1.85), new THREE.MeshBasicMaterial({ color: col })); mesh.position.set(dx * 2.05, base, dy * 2.05); mesh.userData = { neighbor: { d, dy, dx, value, isCenter } }; group.add(mesh); picks.push(mesh);
            const selected = here && here.d === d && here.dy === dy && here.dx === dx;
            if (isCenter || selected || checked) {
              const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.95, .18, 1.95)), new THREE.LineBasicMaterial({ color: isCenter ? new THREE.Color('#e6b94e') : color(selected ? '--ink' : '--green') })); edge.position.copy(mesh.position); group.add(edge);
            }
            label(`${isCenter ? 'X ' : ''}${fmt(value * 1000, 2)}`, [dx * 2.05, base + .23, dy * 2.05], isCenter ? 'center' : checked ? 'checked' : '');
          }
        }
      } else {
        plane(model.image, 0, .1, 8, '원본 위의 키포인트', { active: true });
        const ring = (k, col, width) => {
          const r = Math.SQRT2 * 1.2 * k.L / 9 * 8 / N, mesh = new THREE.Mesh(new THREE.RingGeometry(r, r + width, 64), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
          const [x, , z] = at(k.x, k.y, 0, .15, 8); mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, .2, z); group.add(mesh); return mesh;
        };
        model.candidates.forEach(k => ring(k, color('--orange'), .08));
        const mine = ring({ ...candidate, L }, color(neighborhood(model.maps, candidate).type ? '--green' : '--bad'), .12);
        label(`검사점 (${candidate.x}, ${candidate.y}) · L ${L}`, [mine.position.x, .6, mine.position.z]);
      }
      if (!['neighbors', 'hessian'].includes(phase)) { label('x · 가로 위치', [3.7, -.4, 4.8]); label('y · 세로 위치', [-4.8, -.4, -3]); }
      render();
    }
    function render() {
      if (!renderer || stopped) return;
      renderer.setClearColor(color('--surface-2')); renderer.render(scene, camera);
      const w = stage.clientWidth, height = stage.clientHeight;
      labels.forEach(({ el, pos }) => { const v = pos.clone().project(camera); el.style.left = `${(v.x + 1) / 2 * w}px`; el.style.top = `${(1 - v.y) / 2 * height}px`; el.hidden = Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || v.z > 1; });
    }
    function dispose() {
      if (stopped) return; stopped = true;
      resize?.disconnect(); removal?.disconnect(); themeObserver?.disconnect(); controls?.dispose();
      if (group) { clearScene(); scene.remove(group); }
      renderer?.dispose(); renderer?.forceContextLoss();
    }
    fillCandidates(); refresh();
    Promise.all([import('./vendor/three.module.js'), import('./vendor/OrbitControls.js')]).then(([three, { OrbitControls }]) => {
      if (!panel.isConnected || stopped) return;
      THREE = three;
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.domElement.setAttribute('role', 'img'); renderer.domElement.setAttribute('aria-label', 'SURF의 det(H) 맵. 높이는 마스크 크기입니다. 드래그로 회전할 수 있습니다. 계산값은 오른쪽 설명과 아래 숫자 격자에서도 확인할 수 있습니다.');
      renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); loading.textContent = '입체 화면의 연결이 끊겼습니다. 단계 설명과 숫자 격자는 계속 사용할 수 있습니다.'; stage.append(loading); });
      stage.prepend(renderer.domElement); loading.remove(); scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(42, 1, .1, 100);
      controls = new OrbitControls(camera, renderer.domElement); controls.enablePan = true; controls.minDistance = 8; controls.maxDistance = 42; controls.addEventListener('change', render);
      setCamera(false);
      const ray = new THREE.Raycaster(); let down;
      renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
      renderer.domElement.addEventListener('pointerup', e => {
        if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
        const box = renderer.domElement.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - box.left) / box.width * 2 - 1, -(e.clientY - box.top) / box.height * 2 + 1), camera);
        const hits = ray.intersectObjects(picks, false), phase = model.frames[index].phase;
        const hit = phase === 'volume' ? hits.find(o => o.object.userData.layer === 1 || o.object.userData.layer === 2) : hits[0];
        if (!hit) return;
        const data = hit.object.userData;
        if (data.neighbor) {
          const n = data.neighbor, c = neighborhood(model.maps, candidate).center;
          inspected = `${n.isCenter ? '중심 X' : `이웃 (Δ마스크=${n.d}, Δy=${n.dy}, Δx=${n.dx})`}: ${fmt(n.value, 6)}${n.isCenter ? '' : ` · X ${c > n.value ? '>' : c < n.value ? '<' : '='} 이웃`}`;
          pixel.textContent = inspected; return;
        }
        if (!data.data || !hit.uv) return;
        const x = Math.max(0, Math.min(N - 1, Math.floor(hit.uv.x * N))), y = Math.max(0, Math.min(N - 1, Math.floor((1 - hit.uv.y) * N)));
        if (phase === 'volume') {
          candidate = { l: data.layer, x: Math.max(1, Math.min(N - 2, x)), y: Math.max(1, Math.min(N - 2, y)) };
          pointSelect.value = ''; go(model.frames.findIndex(f => f.phase === 'neighbors')); return;
        }
        inspected = `선택한 픽셀 (x=${x}, y=${y}): ${fmt(data.data[y][x], 6)}`; pixel.textContent = inspected;
      });
      resize = new ResizeObserver(() => { const w = stage.clientWidth, height = stage.clientHeight; if (!w || !height) return; renderer.setSize(w, height, false); camera.aspect = w / height; camera.updateProjectionMatrix(); render(); }); resize.observe(stage);
      removal = new MutationObserver(() => { if (!panel.isConnected) dispose(); }); removal.observe(document.body, { childList: true, subtree: true });
      themeObserver = new MutationObserver(() => refresh()); themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      buildScene();
    }).catch(() => {
      renderer?.dispose();
      loading.textContent = '이 환경에서는 WebGL 화면을 열 수 없습니다. 단계 설명과 아래 숫자 격자로 같은 계산을 확인할 수 있습니다.';
      if (!loading.isConnected) stage.append(loading);
    });
    return { panel, dispose };
  }
  return { mount, sample, createModel, neighborhood, responses, lookups };
})();
if (typeof module !== 'undefined') module.exports = Surf3D;
