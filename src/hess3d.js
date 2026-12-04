// det(H) vs trace(H) as height surfaces over one test image: same Hessian, product vs sum.
const Hess3D = (() => {
  const N = 64, SIG = 2, THR = 0.3;
  const fmt = (v, d = 2) => Number(v.toFixed(d)).toString();
  // Bright blob (top-left), vertical step edge (right), bright square with corners (bottom-left), flat floor.
  function sample() {
    return Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => {
      let v = 30 + 200 * Math.exp(-((x - 16) ** 2 + (y - 16) ** 2) / (2 * 3 ** 2));
      if (x >= 48) v += 160;
      if (y >= 38 && y <= 58 && x >= 10 && x <= 30) v += 160;
      return Math.min(255, v);
    }));
  }
  function createModel(image, cv) {
    const H = cv.hessian(image, SIG);
    const maxT = Math.max(...H.lap.flat().map(Math.abs), 1e-9), maxD = Math.max(...H.det.flat().map(Math.abs), 1e-9);
    let ex = 40, best = -1;
    for (let x = 40; x < 58; x++) if (Math.abs(H.lap[16][x]) > best) { best = Math.abs(H.lap[16][x]); ex = x; }
    let cy = 38, cx = 10, cb = -Infinity;
    for (let y = 34; y < 44; y++) for (let x = 6; x < 16; x++) if (H.det[y][x] > cb) { cb = H.det[y][x]; cy = y; cx = x; }
    const points = [['blob', '블롭', 16, 16], ['edge', '에지', 16, ex], ['corner', '코너', cy, cx], ['flat', '평탄', 48, 40]].map(([id, name, y, x]) => ({ id, name, y, x }));
    const count = (map, max) => map.flat().filter(v => Math.abs(v) >= THR * max).length;
    return { image, H, maxT, maxD, points, counts: { trace: count(H.lap, maxT), det: count(H.det, maxD) } };
  }
  function at(model, y, x, cv) {
    const { H } = model, dyy = H.dyy[y][x], dxx = H.dxx[y][x], dyx = H.dyx[y][x];
    const [l1, l2] = cv.eig2(dyy, dyx, dxx);
    return { dyy, dxx, dyx, trace: H.lap[y][x], det: H.det[y][x], l1, l2, nt: H.lap[y][x] / model.maxT, nd: H.det[y][x] / model.maxD };
  }
  function verdict(v) {
    const t = Math.abs(v.nt) >= THR, d = v.nd >= THR;
    if (t && d) return '두 방향 모두 휨 → trace와 det 둘 다 큼';
    if (t) return '한 방향만 휨 → trace는 크지만 det ≈ 0 (곱이라 한쪽이 0이면 0)';
    if (v.nd <= -THR) return '두 방향이 반대로 휨(안장점) → det 음수';
    return '거의 휘지 않음 → 둘 다 작음';
  }
  function mount() {
    const { h } = UI;
    const model = createModel(sample(), CV);
    let view = 'both', sel = model.points[1];
    let THREE, scene, camera, renderer, controls, group, resize, removal, themeObserver, stopped = false, picks = [], labels = [];
    const stage = h('div', { class: 'sift3d-stage' });
    const overlay = h('div', { class: 'sift3d-overlay', 'aria-hidden': 'true' });
    const loading = h('p', { class: 'sift3d-loading', role: 'status' }, '입체 화면을 준비하고 있습니다.');
    stage.append(overlay, loading);
    const title = h('h3'), note = h('p'), formula = h('div', { class: 'sift3d-formula mono' }), values = h('dl', { class: 'sift3d-values' }), detail = h('p', { class: 'note' });
    const calculation = HessianSteps.mount('3D 예제에서 고른 점: 의사 코드 계산');
    const table = h('div'), caption = h('p', { class: 'sift3d-caption' });
    const views = [['image', '원본 밝기'], ['trace', 'trace(H) = 합'], ['det', 'det(H) = 곱'], ['both', '나란히 비교']];
    const tabs = views.map(([id, text], n) => h('button', { class: 'sift3d-tab', type: 'button', 'aria-pressed': String(id === view), onclick: () => { view = id; refresh(); setCamera(false); } }, h('span', {}, String(n + 1)), text));
    const pointBtns = model.points.map(p => h('button', { class: 'btn', type: 'button', onclick: () => { sel = p; refresh(); } }, p.name));
    const panel = h('section', { class: 'card sift3d', 'aria-label': 'det(H)와 trace(H)를 입체로 비교하기' },
      h('div', { class: 'sift3d-heading' }, h('div', {}, h('h2', {}, 'det(H)와 trace(H)를 입체로 비교하기'), h('p', {}, '같은 헤시안 H에서 출발합니다. 대각 두 값을 더하면 trace입니다. 대각선 곱에서 혼합 미분의 제곱을 빼면 det입니다. 높이가 값입니다.')), h('span', { class: 'pill' }, 'Three.js')),
      h('nav', { class: 'sift3d-tabs', 'aria-label': '보기 선택' }, tabs),
      h('div', { class: 'sift3d-settings' }, h('span', { class: 'caption' }, '비교할 점'), ...pointBtns),
      h('div', { class: 'sift3d-layout' },
        h('div', { class: 'sift3d-visual' }, stage, h('div', { class: 'sift3d-camera controls' },
          h('button', { class: 'btn', type: 'button', onclick: () => setCamera(false) }, '입체로 보기'),
          h('button', { class: 'btn', type: 'button', onclick: () => setCamera(true) }, '위에서 보기'),
          h('span', { class: 'caption' }, '드래그로 회전 · 휠로 확대 · 면을 누르면 그 픽셀 값')), caption),
        h('div', { class: 'sift3d-explain' }, title, note, formula, values, detail)),
      h('button', { class: 'btn', type: 'button', onclick: () => calculation.panel.scrollIntoView({ block: 'start' }) }, '이 점의 계산 과정 보기'),
      calculation.panel, table,
      h('p', { class: 'sift3d-footnote' }, `σ = ${SIG}로 스무딩한 ${N}×${N} 예제 영상입니다. 높이와 색은 각 맵의 |최댓값|으로 나눈 값입니다(주황 +, 파랑 −). 밝은 블롭 중심에서 trace는 음수(골짜기), det는 양수(봉우리)입니다. 부호보다 크기를 보세요.`));
    function refresh() {
      if (stopped) return;
      tabs.forEach((b, n) => b.setAttribute('aria-pressed', String(views[n][0] === view)));
      pointBtns.forEach((b, n) => b.classList.toggle('primary', model.points[n] === sel));
      const v = at(model, sel.y, sel.x, CV);
      calculation.update({ image: model.image, H: model.H, sigma: SIG, y: sel.y, x: sel.x });
      title.textContent = `${sel.name || '선택한 픽셀'} (x=${sel.x}, y=${sel.y})`;
      note.textContent = verdict(v);
      formula.textContent = `H = | ${fmt(v.dyy)}  ${fmt(v.dyx)} |\n    | ${fmt(v.dyx)}  ${fmt(v.dxx)} |\n\ntrace = d_yy + d_xx = ${fmt(v.dyy)} + ${fmt(v.dxx)} = ${fmt(v.trace)}\ndet   = d_yy·d_xx − d_yx² = ${fmt(v.dyy)}×${fmt(v.dxx)} − ${fmt(v.dyx)}² = ${fmt(v.det)}`;
      values.replaceChildren(...[['고유값 λ1, λ2', `${fmt(v.l1)}, ${fmt(v.l2)}`], ['λ1 + λ2', `${fmt(v.l1 + v.l2)} = trace`], ['λ1 × λ2', `${fmt(v.l1 * v.l2)} = det`], ['trace / 최댓값', fmt(v.nt)], ['det / 최댓값', fmt(v.nd)]].flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]));
      detail.textContent = '고유값은 두 주된 방향의 휜 정도입니다. trace는 그 합, det는 그 곱입니다. 에지는 한 고유값만 커서 합은 남고 곱은 0이 됩니다. 직선 에지의 이상적인 경우에는 한 방향의 고유값이 0에 가까워 det가 작습니다. 실제 영상에서는 별도의 후보 판정도 필요합니다.';
      const rows = model.points.map(p => { const q = at(model, p.y, p.x, CV); return [p.name, fmt(q.dyy), fmt(q.dxx), fmt(q.dyx), fmt(q.nt), fmt(q.nd)]; });
      table.replaceChildren(h('h3', { style: { margin: '20px 0 8px' } }, '네 점 한눈에 보기 (최댓값으로 나눈 값)'), UI.dataTable(['점', 'd_yy', 'd_xx', 'd_yx', 'trace', 'det'], rows),
        h('p', { class: 'caption' }, `|값| ≥ ${THR}×최댓값인 픽셀 수: trace ${model.counts.trace}개, det ${model.counts.det}개. trace는 에지를 따라 줄 전체가 걸립니다.`));
      caption.textContent = view === 'image' ? '높이 = 원본 밝기. 블롭은 봉우리, 에지는 계단, 사각형은 고원입니다.' : view === 'trace' ? 'trace(H): 블롭에 깊은 골짜기, 에지를 따라 긴 능선과 골이 생깁니다.' : view === 'det' ? 'det(H): 블롭과 코너에만 봉우리가 서고, 에지는 거의 평평합니다.' : '왼쪽 trace(합), 오른쪽 det(곱). 오른쪽 에지 줄이 왼쪽에는 있고 오른쪽에는 없습니다.';
      if (THREE) buildScene();
    }
    function color(token) { return new THREE.Color(UI.tok(token)); }
    function label(text, pos, cls = '') { const el = h('span', { class: `sift3d-label ${cls}` }, text); overlay.append(el); labels.push({ el, pos: new THREE.Vector3(...pos) }); }
    function clearScene() {
      if (group) { scene.remove(group); group.traverse(o => { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m?.dispose()); }); }
      group = new THREE.Group(); scene.add(group); picks = []; labels = []; overlay.replaceChildren();
    }
    // Height surface: vertex (x, y) of the image sits at height value/max·amp.
    function surface(data, max, cx, size, amp, gray, name) {
      const geo = new THREE.PlaneGeometry(size, size, N - 1, N - 1), pos = geo.attributes.position, cols = new Float32Array(N * N * 3);
      const neg = color('--neg'), posC = color('--orange'), base = new THREE.Color(.62, .62, .62);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, t = data[y][x] / max;
        pos.setZ(i, t * amp);
        const c = gray ? new THREE.Color(t, t, t) : base.clone().lerp(t < 0 ? neg : posC, Math.min(1, Math.abs(t) * 1.4));
        cols.set([c.r, c.g, c.b], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3)); geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      mesh.rotation.x = -Math.PI / 2; mesh.position.x = cx; mesh.userData = { data, max, cx, size, amp, name }; group.add(mesh); picks.push(mesh);
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(size, size)), new THREE.LineBasicMaterial({ color: color('--rule') }));
      edge.rotation.x = -Math.PI / 2; edge.position.set(cx, -.01, 0); group.add(edge);
      label(name, [cx, -.2, size / 2 + .5], 'active');
      model.points.forEach(p => marker(p, mesh.userData, p === sel));
      if (!model.points.includes(sel)) marker(sel, mesh.userData, true);
    }
    function marker(p, s, active) {
      const wx = s.cx + (p.x + .5) / N * s.size - s.size / 2, wz = (p.y + .5) / N * s.size - s.size / 2, wy = s.data[p.y][p.x] / s.max * s.amp;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(active ? .17 : .11, 16, 12), new THREE.MeshBasicMaterial({ color: active ? new THREE.Color('#e6b94e') : color('--ink') }));
      ball.position.set(wx, wy + .12, wz); group.add(ball);
      if (p.name) label(`${p.name} ${fmt(s.data[p.y][p.x] / s.max)}`, [wx, wy + .55, wz], active ? 'center' : '');
    }
    function buildScene() {
      clearScene();
      const { H } = model;
      if (view === 'image') surface(model.image, 255, 0, 8, 2.2, true, '원본 밝기');
      else if (view === 'trace') surface(H.lap, model.maxT, 0, 8, 2.2, false, 'trace(H) = d_yy + d_xx');
      else if (view === 'det') surface(H.det, model.maxD, 0, 8, 2.2, false, 'det(H) = d_yy·d_xx − d_yx²');
      else { surface(H.lap, model.maxT, -4.4, 7.6, 2.2, false, 'trace(H) · 합'); surface(H.det, model.maxD, 4.4, 7.6, 2.2, false, 'det(H) · 곱'); }
      render();
    }
    function setCamera(top) {
      if (!camera) return;
      camera.position.set(...(top ? [0, view === 'both' ? 17 : 13, .01] : view === 'both' ? [0, 12, 18] : [6, 9, 12]));
      controls.target.set(0, 0, 0); controls.update(); render();
    }
    function render() {
      if (!renderer || stopped) return;
      renderer.setClearColor(color('--surface-2')); renderer.render(scene, camera);
      const w = stage.clientWidth, hh = stage.clientHeight;
      labels.forEach(({ el, pos }) => { const v = pos.clone().project(camera); el.style.left = `${(v.x + 1) / 2 * w}px`; el.style.top = `${(1 - v.y) / 2 * hh}px`; el.hidden = Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || v.z > 1; });
    }
    function dispose() {
      if (stopped) return; stopped = true;
      resize?.disconnect(); removal?.disconnect(); themeObserver?.disconnect(); controls?.dispose();
      if (group) { clearScene(); scene.remove(group); }
      renderer?.dispose(); renderer?.forceContextLoss();
    }
    refresh();
    Promise.all([import('./vendor/three.module.js'), import('./vendor/OrbitControls.js')]).then(([three, { OrbitControls }]) => {
      if (!panel.isConnected || stopped) return;
      THREE = three;
      renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.domElement.setAttribute('role', 'img'); renderer.domElement.setAttribute('aria-label', 'trace(H)와 det(H)를 높이로 나타낸 곡면. 값은 오른쪽 설명과 아래 표에서도 확인할 수 있습니다.');
      renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); loading.textContent = '입체 화면의 연결이 끊겼습니다. 설명과 표는 계속 사용할 수 있습니다.'; stage.append(loading); });
      stage.prepend(renderer.domElement); loading.remove();
      scene = new THREE.Scene(); scene.add(new THREE.AmbientLight(0xffffff, 1.6)); const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(4, 10, 6); scene.add(sun);
      camera = new THREE.PerspectiveCamera(42, 1, .1, 100);
      controls = new OrbitControls(camera, renderer.domElement); controls.minDistance = 6; controls.maxDistance = 40; controls.addEventListener('change', render);
      setCamera(false);
      const ray = new THREE.Raycaster(); let down;
      renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
      renderer.domElement.addEventListener('pointerup', e => {
        if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
        const box = renderer.domElement.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - box.left) / box.width * 2 - 1, -(e.clientY - box.top) / box.height * 2 + 1), camera);
        const hit = ray.intersectObjects(picks, false)[0]; if (!hit || !hit.uv) return;
        const x = Math.max(1, Math.min(N - 2, Math.round(hit.uv.x * (N - 1)))), y = Math.max(1, Math.min(N - 2, Math.round((1 - hit.uv.y) * (N - 1))));
        sel = model.points.find(p => p.x === x && p.y === y) || { name: '', y, x }; refresh();
      });
      resize = new ResizeObserver(() => { const w = stage.clientWidth, hh = stage.clientHeight; if (!w || !hh) return; renderer.setSize(w, hh, false); camera.aspect = w / hh; camera.updateProjectionMatrix(); render(); }); resize.observe(stage);
      removal = new MutationObserver(() => { if (!panel.isConnected) dispose(); }); removal.observe(document.body, { childList: true, subtree: true });
      themeObserver = new MutationObserver(() => refresh()); themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      buildScene();
    }).catch(() => {
      renderer?.dispose();
      loading.textContent = '이 환경에서는 WebGL 화면을 열 수 없습니다. 오른쪽 설명과 아래 표로 같은 값을 확인할 수 있습니다.';
      if (!loading.isConnected) stage.append(loading);
    });
    return { panel, dispose };
  }
  return { mount, sample, createModel, at, verdict, THR };
})();
if (typeof module !== 'undefined') module.exports = Hess3D;
