// A teaching view of the actual Gaussian/DoG arrays, rather than a canned animation.
const Sift3D = (() => {
  const phases = ['원본', '가우시안 6장', '다음 옥타브', 'DoG 5장', '스케일 공간', '26개 비교', '검출 결과'];
  const ids = ['source', 'gaussian', 'octave', 'dog', 'volume', 'neighbors', 'result'];
  const fmt = (v, digits = 3) => Number(v.toFixed(digits)).toString();
  function sample(kind = 'bright') {
    const n = 64;
    return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => {
      const a = Math.exp(-((x - 19) ** 2 + (y - 23) ** 2) / (2 * 2.5 ** 2));
      const b = Math.exp(-((x - 45) ** 2 + (y - 39) ** 2) / (2 * 5 ** 2));
      return kind === 'mixed' ? 128 + 115 * a - 115 * b : 25 + 220 * a + 220 * b;
    }));
  }
  function neighborhood(pyramid, candidate) {
    const { o, i, y, x } = candidate, dog = pyramid[o].dog, center = dog[i][y][x], cells = [];
    for (let d = -1; d <= 1; d++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (d === 0 && dy === 0 && dx === 0) continue;
      cells.push({ d, dy, dx, value: dog[i + d][y + dy][x + dx] });
    }
    const smaller = cells.filter(c => c.value < center).length;
    const larger = cells.filter(c => c.value > center).length;
    return { center, cells, smaller, larger, type: smaller === 26 ? 1 : larger === 26 ? -1 : 0 };
  }
  function createModel(image, cv) {
    const pyramid = cv.siftPyramid(image, 2);
    const candidates = cv.siftKeypoints(pyramid, 1, 10).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    // Keep a real inspectable sample even for an input without an accepted keypoint.
    const candidate = candidates[0] || { o: 0, i: 2, y: Math.floor(image.length / 2), x: Math.floor(image[0].length / 2) };
    const frames = [{ phase: 'source' }];
    for (let layer = 0; layer < 6; layer++) frames.push({ phase: 'gaussian', layer });
    frames.push({ phase: 'octave' });
    for (let layer = 0; layer < 5; layer++) frames.push({ phase: 'dog', layer });
    frames.push({ phase: 'volume' });
    for (let done = 0; done <= 26; done++) frames.push({ phase: 'neighbors', done });
    frames.push({ phase: 'result' });
    return { image, pyramid, candidates, candidate, frames };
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
    const range = h('input', { type: 'range', min: 0, max: model.frames.length - 1, value: 0, 'aria-label': 'SIFT 전체 과정', oninput: e => go(+e.target.value) });
    const tabs = ids.map((id, n) => h('button', { class: 'sift3d-tab', type: 'button', 'aria-pressed': String(n === 0), onclick: () => go(model.frames.findIndex(f => f.phase === id)) }, h('span', {}, String(n + 1)), phases[n]));
    const example = UI.select([['bright', '크기가 다른 밝은 점'], ['mixed', '밝은 점과 어두운 점']], 'bright', kind => {
      model = createModel(sample(kind), CV); candidate = { ...model.candidate }; inspected = null; fillCandidates(); refresh();
    }, 'sift3d-example');
    const pointSelect = h('select', { id: 'sift3d-point', 'aria-label': '비교할 점', onchange: () => {
      const choice = +pointSelect.value;
      candidate = choice === -1 ? { ...model.candidate, x: model.candidate.x + 2 } : { ...model.candidates[choice] };
      inspected = null; refresh();
    } });
    const neighborhoods = h('div', { class: 'sift3d-neighbor-grids' });
    const grids = h('details', { class: 'sift3d-grid-details' }, h('summary', {}, '26개 이웃을 숫자 격자로 확인하기'), neighborhoods);
    const panel = h('section', { class: 'card sift3d', 'aria-label': 'SIFT 검출을 입체로 따라가기' },
      h('div', { class: 'sift3d-heading' }, h('div', {}, h('h2', {}, 'SIFT 검출을 입체로 따라가기'), h('p', {}, '흐리게 만들고, 빼고, 주변과 비교합니다. 교재 35~37쪽의 과정을 직접 따라가 보세요.')), h('span', { class: 'pill' }, 'Three.js')),
      h('div', { class: 'sift3d-settings' }, UI.labeled('예제 영상', example), UI.labeled('비교할 점', pointSelect)),
      h('nav', { class: 'sift3d-tabs', 'aria-label': 'SIFT 과정 선택' }, tabs),
      h('div', { class: 'sift3d-layout' },
        h('div', { class: 'sift3d-visual' }, stage, h('div', { class: 'sift3d-camera controls' },
          h('button', { class: 'btn', type: 'button', onclick: () => setCamera(false) }, '입체로 보기'),
          h('button', { class: 'btn', type: 'button', onclick: () => setCamera(true) }, '위에서 보기'),
          h('span', { class: 'caption' }, '드래그로 회전 · 휠로 확대')), caption),
        h('div', { class: 'sift3d-explain' }, title, note, formula, values, detail, pixel)),
      h('div', { class: 'sift3d-navigation' }, prev, range, count, next, finish), grids,
      h('p', { class: 'sift3d-footnote' }, '높이는 실제 깊이가 아니라 스케일 순서입니다. 원본 밝기는 0~255입니다. DoG 색은 파랑이 음수, 주황이 양수, 회색이 0 부근입니다. 예제 영상에서 실제로 계산한 값을 표시합니다.'));
    function fillCandidates() {
      pointSelect.replaceChildren(...model.candidates.slice(0, 8).map((k, n) => h('option', { value: n }, `후보 ${n + 1}: 옥타브 ${k.o}, DoG ${k.i}, (${k.x}, ${k.y})`)), h('option', { value: -1 }, '첫 후보에서 두 칸 옆의 점'));
      if (!model.candidates.length) { pointSelect.replaceChildren(h('option', { value: -1 }, '영상 중앙의 점')); candidate = { ...model.candidate }; }
      pointSelect.value = model.candidates.length ? '0' : '-1';
    }
    function go(i) {
      const oldPhase = model.frames[index].phase;
      index = Math.max(0, Math.min(model.frames.length - 1, i)); inspected = null; refresh();
      if (oldPhase !== model.frames[index].phase) setCamera(false);
    }
    function stat(entries) { values.replaceChildren(...entries.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])); }
    function showGrids(N, done) {
      const O = model.pyramid[candidate.o];
      neighborhoods.replaceChildren(...[-1, 0, 1].map(d => {
        const table = h('table', { class: 'sift3d-grid' }, h('caption', {}, `DoG ${candidate.i + d}${d === 0 ? ' · 현재 층' : d < 0 ? ' · 작은 스케일' : ' · 큰 스케일'}`));
        const body = h('tbody');
        for (let dy = -1; dy <= 1; dy++) {
          const tr = h('tr');
          for (let dx = -1; dx <= 1; dx++) {
            const isCenter = d === 0 && dy === 0 && dx === 0;
            const order = N.cells.findIndex(c => c.d === d && c.dy === dy && c.dx === dx);
            const value = O.dog[candidate.i + d][candidate.y + dy][candidate.x + dx];
            const td = h('td', { class: isCenter ? 'sift3d-center' : order < done ? 'sift3d-checked' : '', 'aria-label': `${isCenter ? '검사할 X' : '이웃'}, 값 ${value}` }, (isCenter ? 'X ' : '') + fmt(value));
            tr.append(td);
          }
          body.append(tr);
        }
        table.append(body); return table;
      }));
    }
    function refresh() {
      if (stopped) return;
      const f = model.frames[index], p = ids.indexOf(f.phase), O = model.pyramid[0];
      const N = neighborhood(model.pyramid, candidate), done = f.phase === 'result' ? 26 : f.done || 0;
      const W = model.image[0].length, H = model.image.length, k = 2 ** (1 / 3);
      tabs.forEach((b, n) => b.setAttribute('aria-pressed', String(n === p)));
      count.textContent = `${index + 1} / ${model.frames.length}`; range.value = index;
      prev.disabled = index === 0; next.disabled = index === model.frames.length - 1;
      finish.hidden = f.phase !== 'neighbors';
      pixel.textContent = ''; detail.hidden = false; detail.className = 'note';
      grids.hidden = !['neighbors', 'result'].includes(f.phase); showGrids(N, done);
      caption.textContent = '각 평면은 영상 한 장입니다.';
      if (f.phase === 'source') {
        title.textContent = '먼저 밝기 값을 가진 원본을 준비합니다.';
        note.textContent = '작은 점과 큰 점을 함께 넣었습니다. 두 점은 서로 다른 스케일에서 강하게 반응합니다. 먼저 원본의 가로·세로 픽셀 수를 확인하세요.';
        formula.textContent = '원본 I(x, y)';
        stat([['영상 크기', `${W} × ${H} 픽셀`], ['가우시안 적용', '아직 적용하지 않음']]);
        detail.textContent = '다음 단계에서는 영상 크기를 유지하면서 밝기를 주변에 퍼뜨립니다.';
      } else if (f.phase === 'gaussian') {
        const i = f.layer, sig = O.sig[i], current = i ? O.sig[i - 1] : 0;
        title.textContent = `${i + 1}번째 가우시안 영상: σ = ${fmt(sig, 4)}`;
        note.textContent = '같은 옥타브에서는 픽셀 수가 줄지 않습니다. σ가 커질수록 경계가 더 넓게 흐려집니다. 강조한 평면이 현재 영상입니다.';
        formula.textContent = i ? `σ다음 = k × σ현재\n${fmt(sig, 4)} = 2^(1/3) × ${fmt(current, 4)}` : 'L(σ) = G(σ) ∗ I';
        stat([['영상 크기', `${W} × ${H} → 그대로`], ['누적 σ', fmt(sig, 4)], ['k', `${fmt(k, 4)} · 세 번 곱하면 2`]]);
        detail.textContent = i ? `앞 영상을 재사용할 때 추가할 σ = √(${fmt(sig, 4)}² − ${fmt(current, 4)}²) = ${fmt(Math.sqrt(sig ** 2 - current ** 2), 4)}입니다. 누적 σ가 아니라 추가할 σ를 필터에 사용해야 앞 영상에 흐림을 더해 목표 스케일을 만들 수 있습니다.` : '이 예제는 원본의 기존 흐림을 0으로 가정합니다. 누적 σ와 추가할 필터의 σ는 서로 다릅니다.';
      } else if (f.phase === 'octave') {
        title.textContent = 'σ = 3.2인 영상에서 픽셀을 한 칸씩 건너뜁니다.';
        note.textContent = '가우시안과 축소는 별개의 연산입니다. 이 단계에서 가로·세로 픽셀 수가 절반이 됩니다. 새 한 칸은 기존 두 칸 간격에 해당합니다.';
        formula.textContent = 'L₁(u, v; 1.6) = L₀(2u, 2v; 3.2)\nσ새 = 3.2 ÷ 2 = 1.6';
        stat([['기존 영상', `${W} × ${H}, σ = 3.2`], ['다음 옥타브', `${model.pyramid[1].gauss[0][0].length} × ${model.pyramid[1].gauss[0].length}, σ = 1.6`], ['1.6에서 바로 축소하면', '새 픽셀 기준 σ = 0.8']]);
        detail.textContent = '영상이 다시 선명해진 것이 아닙니다. 같은 흐림을 새 픽셀 단위로 재면 절반입니다. 다음 옥타브도 1.6에서 시작하도록 3.2 영상을 선택합니다.';
        caption.textContent = '왼쪽은 64×64, 오른쪽은 32×32입니다. 평면의 변 길이도 절반으로 표시했습니다.';
      } else if (f.phase === 'dog') {
        const i = f.layer, { x, y } = model.candidate;
        const low = O.gauss[i][y][x], high = O.gauss[i + 1][y][x];
        title.textContent = `DoG ${i}: 이웃한 가우시안 영상 두 장을 뺍니다.`;
        note.textContent = '왼쪽에서 강조한 두 영상의 같은 위치끼리 뺍니다. 오른쪽 평면이 그 결과입니다. 이 연산에서도 픽셀 수는 유지됩니다.';
        formula.textContent = `DoG ${i} = L(${fmt(O.sig[i + 1], 4)}) − L(${fmt(O.sig[i], 4)})`;
        stat([['가우시안 영상', '6장'], ['뺄 수 있는 이웃 쌍', '5쌍 → DoG 5장'], ['DoG 영상 크기', `${W} × ${H}`]]);
        detail.textContent = `예: 픽셀 (x=${x}, y=${y})에서 ${fmt(high)} − ${fmt(low)} = ${fmt(high - low)}입니다. 원본 밝기와 달리 DoG에는 음수도 생깁니다.`;
      } else if (f.phase === 'volume') {
        title.textContent = 'DoG를 쌓으면 위치와 스케일의 공간이 됩니다.';
        note.textContent = '가로·세로는 영상의 위치입니다. 높이는 스케일 순서입니다. 가운데 세 장의 각 픽셀을 검사합니다. 평면을 누르면 그 위치로 26개 비교를 시작합니다.';
        formula.textContent = '(x, y, 스케일)에서 지역 최대 또는 최소 찾기';
        stat([['현재 옥타브', String(candidate.o)], ['DoG 0, 4', '비교용 · 위아래 이웃이 부족함'], ['DoG 1, 2, 3', '특징점 후보를 검사하는 층'], ['비교에 쓰는 영상', '가우시안이 아니라 DoG']]);
        detail.textContent = '현재 층에서만 큰 값이어도 충분하지 않습니다. 바로 위·아래 스케일의 값보다도 커야 스케일 방향의 최대입니다. 작은 값도 같은 방법으로 검사합니다.';
      } else if (f.phase === 'neighbors') {
        title.textContent = `중심 X와 이웃을 비교합니다: ${done} / 26`;
        note.textContent = '원래 DoG의 3×3 영역 세 장을 확대했습니다. 중심 X는 비교 대상에서 제외합니다. 다음 단계를 누르면 이웃 하나씩 검사합니다.';
        formula.textContent = '같은 층 8개 + 작은 스케일 9개 + 큰 스케일 9개 = 26개';
        const checked = N.cells.slice(0, done), lower = checked.filter(c => c.value < N.center).length, higher = checked.filter(c => c.value > N.center).length;
        stat([['검사할 중심값 X', fmt(N.center)], ['X보다 작은 이웃', `${lower} / ${done}`], ['X보다 큰 이웃', `${higher} / ${done}`]]);
        if (!done) detail.textContent = '아직 비교하지 않았습니다. 숫자 격자를 펼치거나 입체 화면의 칸을 눌러 실제 값을 확인할 수 있습니다.';
        else {
          const n = N.cells[done - 1], rel = N.center > n.value ? '>' : N.center < n.value ? '<' : '=';
          detail.textContent = `${n.d < 0 ? '작은 스케일' : n.d > 0 ? '큰 스케일' : '같은 층'}의 이웃: X ${fmt(N.center)} ${rel} ${fmt(n.value)}. ${lower === done ? '지금까지 X가 모두보다 큽니다.' : higher === done ? '지금까지 X가 모두보다 작습니다.' : '지금까지의 비교에서 엄격한 극값 조건이 성립하지 않습니다.'}`;
        }
        caption.textContent = '높이는 스케일입니다. 금색 X가 중심입니다. 진한 테두리는 이번에 비교한 이웃입니다. 숫자는 DoG 값입니다.';
      } else {
        title.textContent = N.type === 1 ? '26개 모두보다 큽니다. 지역 최댓값 후보입니다.' : N.type === -1 ? '26개 모두보다 작습니다. 지역 최솟값 후보입니다.' : '26개보다 모두 크거나 작지 않습니다. 후보에서 제외합니다.';
        note.textContent = '같은 위치 주변뿐 아니라 이웃 스케일까지 비교했습니다. 다른 점도 선택해서 통과하는 점과 탈락하는 점을 비교해 보세요.';
        formula.textContent = N.type ? `X ${N.type > 0 ? '>' : '<'} 이웃 26개 모두` : '엄격한 지역 최대·최소 조건을 만족하지 않음';
        stat([['X보다 작은 이웃', `${N.smaller}개`], ['X보다 큰 이웃', `${N.larger}개`], ['X와 같은 이웃', `${26 - N.smaller - N.larger}개`], ['원본에서의 위치', `(${candidate.x * 2 ** candidate.o}, ${candidate.y * 2 ** candidate.o})`]]);
        detail.textContent = '여기까지는 SIFT 검출의 후보 선택 과정입니다. 실제 SIFT는 위치와 스케일을 정밀하게 다듬고 낮은 대비와 에지 응답을 제거합니다. 그 뒤 가우시안 영상의 경사로 방향과 기술자를 만듭니다.';
        caption.textContent = '표시한 원은 검사한 점의 스케일을 나타냅니다. 원의 크기는 밝기나 물체의 실제 깊이가 아닙니다.';
      }
      if (inspected) pixel.textContent = inspected;
      if (THREE) buildScene();
    }
    function setCamera(top) {
      if (!camera) return;
      const phase = model.frames[index].phase, flat = ['source', 'octave', 'result'].includes(phase);
      const targetY = flat ? 1 : 3;
      camera.up.set(0, 1, 0);
      camera.position.set(...(top ? [0, 22, .01] : flat ? [8, 12, 13] : phase === 'neighbors' ? [10, 10, 14] : [13, 13, 19]));
      controls.target.set(0, targetY, 0); controls.update(); render();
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
          const t = Math.min(1, Math.abs(v) / (max || 1)), c = v < 0 ? negative : positive;
          for (let j = 0; j < 3; j++) out.data[q + j] = Math.round(110 * (1 - t) + 255 * c[['r', 'g', 'b'][j]] * t);
        } else out.data[q] = out.data[q + 1] = out.data[q + 2] = Math.max(0, Math.min(255, Math.round(v)));
        out.data[q + 3] = 255;
      }));
      ctx.putImageData(out, 0, 0); const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.NearestFilter; return tex;
    }
    function line(a, b, col, width = 1) {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]);
      const obj = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: col, linewidth: width })); group.add(obj);
    }
    function plane(data, cx, cy, size, text, { signed = false, max = 1, opacity = 1, active = false, dogIndex } = {}) {
      const mat = new THREE.MeshBasicMaterial({ map: texture(data, signed, max), side: THREE.DoubleSide, transparent: opacity < 1, opacity, depthWrite: opacity === 1 });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat); mesh.rotation.x = -Math.PI / 2; mesh.position.set(cx, cy, 0); group.add(mesh);
      mesh.userData = { data, dogIndex }; picks.push(mesh);
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(size + .04, size + .04)), new THREE.LineBasicMaterial({ color: color(active ? '--orange' : '--rule') }));
      edge.rotation.x = -Math.PI / 2; edge.position.set(cx, cy + .015, 0); group.add(edge);
      label(text, [cx - size / 2, cy + .25, size / 2 + .1], active ? 'active' : '');
      return mesh;
    }
    function buildScene() {
      clearScene();
      const frame = model.frames[index], O = model.pyramid[0], phase = frame.phase;
      const scaleColor = color('--muted'), max = Math.max(...O.dog.flat(2).map(Math.abs), .001);
      if (phase === 'source') plane(model.image, 0, .1, 8, '원본 64 × 64');
      else if (phase === 'gaussian') {
        O.gauss.forEach((g, i) => plane(g, 0, i * 1.55, 7, `G${i} · σ ${fmt(O.sig[i], 4)} · 64×64`, { opacity: i === frame.layer ? 1 : .32, active: i === frame.layer }));
        line([-4.4, 0, 0], [-4.4, 9, 0], scaleColor); label('σ 증가', [-4.5, 9.5, 0]);
      } else if (phase === 'octave') {
        plane(O.gauss[3], -3.4, 1.2, 6, '옥타브 0 · 64×64 · σ 3.2', { active: true });
        plane(model.pyramid[1].gauss[0], 3.4, 1.2, 3, '옥타브 1 · 32×32 · σ 1.6', { active: true });
        line([-.2, 1.3, 0], [1.6, 1.3, 0], color('--orange')); label('픽셀 간격 ×2', [.7, 2.1, 0]);
      } else if (phase === 'dog') {
        const i = frame.layer;
        O.gauss.forEach((g, j) => plane(g, -3.5, j * 1.5, 5.3, `G${j} · σ ${fmt(O.sig[j], 2)}`, { opacity: j === i || j === i + 1 ? 1 : .2, active: j === i || j === i + 1 }));
        plane(O.dog[i], 3.5, (i + .5) * 1.5, 5.3, `DoG ${i} = G${i + 1} − G${i}`, { signed: true, max, active: true });
        line([-.8, i * 1.5, 0], [.8, (i + .5) * 1.5, 0], color('--orange'));
        line([-.8, (i + 1) * 1.5, 0], [.8, (i + .5) * 1.5, 0], color('--orange'));
      } else if (phase === 'volume') {
        model.pyramid[candidate.o].dog.forEach((d, i) => plane(d, 0, i * 1.9, 7, `DoG ${i} · ${i === 0 || i === 4 ? '비교용' : '후보 검사'}`, { signed: true, max, opacity: i === 0 || i === 4 ? .22 : .9, active: i === candidate.i }));
        line([-4.4, 0, 0], [-4.4, 8.5, 0], scaleColor); label('스케일', [-4.4, 9, 0]);
      } else if (phase === 'neighbors') {
        const N = neighborhood(model.pyramid, candidate), center = N.center, scale = Math.max(Math.abs(center), ...N.cells.map(c => Math.abs(c.value)), .001);
        const here = N.cells[(frame.done || 0) - 1];
        for (let d = -1; d <= 1; d++) {
          const base = (d + 1) * 2.9;
          label(`DoG ${candidate.i + d} · ${d === 0 ? '같은 층: 8개' : '9개'}`, [-4.3, base + .2, 2.8]);
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const isCenter = d === 0 && dy === 0 && dx === 0, value = model.pyramid[candidate.o].dog[candidate.i + d][candidate.y + dy][candidate.x + dx];
            const order = N.cells.findIndex(c => c.d === d && c.dy === dy && c.dx === dx), checked = order >= 0 && order < frame.done;
            const col = isCenter ? new THREE.Color('#e6b94e') : color(value < 0 ? '--neg' : '--orange').lerp(color('--surface'), .7 * (1 - Math.abs(value) / scale));
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.85, .12, 1.85), new THREE.MeshBasicMaterial({ color: col })); mesh.position.set(dx * 2.05, base, dy * 2.05); mesh.userData = { neighbor: { d, dy, dx, value, isCenter } }; group.add(mesh); picks.push(mesh);
            const selected = here && here.d === d && here.dy === dy && here.dx === dx;
            if (isCenter || selected || checked) {
              const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.95, .18, 1.95)), new THREE.LineBasicMaterial({ color: isCenter ? new THREE.Color('#e6b94e') : color(selected ? '--ink' : '--green') })); edge.position.copy(mesh.position); group.add(edge);
            }
            label(`${isCenter ? 'X ' : ''}${fmt(value, 1)}`, [dx * 2.05, base + .23, dy * 2.05], isCenter ? 'center' : checked ? 'checked' : '');
          }
        }
      } else {
        const { o, i, x, y } = candidate, g = model.image, width = g[0].length, height = g.length;
        plane(g, 0, .1, 8, '원본 위의 검사 위치', { active: true });
        const px = x * 2 ** o, py = y * 2 ** o, radius = Math.SQRT2 * model.pyramid[o].sig[i] * 2 ** o * 8 / width;
        const ring = new THREE.Mesh(new THREE.RingGeometry(radius, radius + .045, 64), new THREE.MeshBasicMaterial({ color: color(neighborhood(model.pyramid, candidate).type ? '--green' : '--bad'), side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2; ring.position.set((px + .5) / width * 8 - 4, .15, (py + .5) / height * 8 - 4); group.add(ring);
        label(`검사점 (${px}, ${py})`, [ring.position.x, .6, ring.position.z]);
      }
      if (phase !== 'neighbors') { label('x · 가로 위치', [3.7, -.4, 4.8]); label('y · 세로 위치', [-4.8, -.4, -3]); }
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
      renderer.domElement.setAttribute('role', 'img'); renderer.domElement.setAttribute('aria-label', 'SIFT의 영상 평면. 높이는 스케일입니다. 드래그로 회전할 수 있습니다. 계산값은 오른쪽 설명과 아래 숫자 격자에서도 확인할 수 있습니다.');
      renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); loading.textContent = '입체 화면의 연결이 끊겼습니다. 단계 설명과 숫자 격자는 계속 사용할 수 있습니다.'; stage.append(loading); });
      stage.prepend(renderer.domElement); loading.remove(); scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(42, 1, .1, 100);
      controls = new OrbitControls(camera, renderer.domElement); controls.enablePan = true; controls.minDistance = 8; controls.maxDistance = 42; controls.addEventListener('change', render);
      setCamera(false);
      const ray = new THREE.Raycaster(); let down;
      renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
      renderer.domElement.addEventListener('pointerup', e => {
        if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
        const box = renderer.domElement.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - box.left) / box.width * 2 - 1, -(e.clientY - box.top) / box.height * 2 + 1), camera);
        const hits = ray.intersectObjects(picks, false);
        const hit = model.frames[index].phase === 'volume'
          ? hits.find(h => h.object.userData.dogIndex > 0 && h.object.userData.dogIndex < 4)
          : hits[0];
        if (!hit) return;
        const data = hit.object.userData;
        if (data.neighbor) {
          const n = data.neighbor, c = neighborhood(model.pyramid, candidate).center;
          inspected = `${n.isCenter ? '중심 X' : `이웃 (Δ스케일=${n.d}, Δy=${n.dy}, Δx=${n.dx})`}: ${fmt(n.value)}${n.isCenter ? '' : ` · X ${c > n.value ? '>' : c < n.value ? '<' : '='} 이웃`}`;
          pixel.textContent = inspected; return;
        }
        if (!data.data || !hit.uv) return;
        const height = data.data.length, width = data.data[0].length;
        const x = Math.max(0, Math.min(width - 1, Math.floor(hit.uv.x * width))), y = Math.max(0, Math.min(height - 1, Math.floor((1 - hit.uv.y) * height)));
        if (model.frames[index].phase === 'volume' && data.dogIndex > 0 && data.dogIndex < 4 && x > 0 && x < width - 1 && y > 0 && y < height - 1) {
          candidate = { o: candidate.o, i: data.dogIndex, x, y }; pointSelect.value = ''; go(model.frames.findIndex(f => f.phase === 'neighbors')); return;
        }
        inspected = `선택한 픽셀 (x=${x}, y=${y}): ${fmt(data.data[y][x])}`; pixel.textContent = inspected;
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
  return { mount, sample, createModel, neighborhood };
})();
if (typeof module !== 'undefined') module.exports = Sift3D;
