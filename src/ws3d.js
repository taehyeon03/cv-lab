// Fig 5-16 in 3D: edge strength as terrain, water rising level by level, dams where two lakes meet,
// and a second mode that replays Algorithm 5-9's priority queue on the same terrain. Plays automatically.
const WS3D = (() => {
  const F = [2, 2, 2, 2, 6, 8, 9, 8, 8, 4, 2, 1, 2, 4, 4, 4];
  const WALL = 6, LV = 5;
  // edge strength |f(x+1) − f(x)|; both image borders are walls (Fig 5-16 leaves positions 0 and 15 dry)
  function terrain(f = F) { const e = f.map((v, i) => (i + 1 < f.length ? Math.abs(f[i + 1] - v) : Infinity)); e[0] = Infinity; return e; }
  // flood frames with basins renumbered left to right (유역1..4 as in the figure)
  function flood(e, seg) {
    const frames = seg.floodLevels(e, LV), last = frames[LV - 1].lab, order = [];
    last.forEach(v => { if (v && !order.includes(v)) order.push(v); });
    return frames.map(fr => ({ level: fr.level, lab: fr.lab.map(v => (v ? order.indexOf(v) + 1 : 0)), dam: fr.dam.slice() }));
  }
  function queueSteps(e, seg) {
    const r = seg.meyer([e], { trace: true }), order = [];
    r.lab[0].forEach(v => { if (v && !order.includes(v)) order.push(v); });
    const rn = v => (v ? order.indexOf(v) + 1 : 0);
    return r.steps.map(s => ({ kind: s.kind, x: s.x, ls: (s.ls || []).map(rn), got: rn(s.got || 0), added: (s.added || []).map(a => a[1]), lab: s.lab[0].map(rn), queue: s.queue.map(q => [q[1], q[2]]) }));
  }
  const LEVEL_NOTE = {
    0: '에지 강도를 높이로 세운 지형입니다. 양 끝(0, 15)은 가장 높은 벽으로 둡니다.',
    1: '<b>수위 1</b>: 바닥에 구멍을 뚫어 물을 주입 → 높이 0인 곳에 <b>유역 1, 2, 4의 호수</b>가 생깁니다.',
    2: '<b>수위 2</b>: 높이 1인 곳까지 잠깁니다 → <b>유역 3</b>도 호수가 됩니다.',
    3: '<b>수위 3</b>: 유역 3과 4가 위치 12에서 넘쳐 만나려 합니다 → 둘 사이에 <b>댐</b>을 쌓습니다.',
    4: '<b>수위 4</b>: 높이 3인 곳이 없어 변화가 없습니다.',
    5: '<b>수위 5</b>: 유역 1·2가 위치 3에서, 2·3이 위치 8에서 만납니다 → <b>댐 2개</b>. 최고 수위라 멈춥니다. <b>댐(3, 8, 12) = 워터셰드 = 분할 경계</b>.',
  };
  function mount() {
    const { h } = UI;
    const e = terrain(), FR = flood(e, SEG), QS = queueSteps(e, SEG), N = F.length;
    let mode = 'flood', playing = true, speed = 1, t0 = performance.now(), tPaused = 0, qi = 0, qT = 0;
    let THREE, scene, camera, renderer, controls, group, raf, resize, removal, themeObserver, stopped = false, labels = [];
    let cols = [], water = [], dams = [], levelPlane, ring, levelLabel, lastQ = -1;
    const stage = h('div', { class: 'sift3d-stage ws3d-stage' });
    const overlay = h('div', { class: 'sift3d-overlay', 'aria-hidden': 'true' });
    const loading = h('p', { class: 'sift3d-loading', role: 'status' }, '입체 화면을 준비하고 있습니다.');
    stage.append(overlay, loading);
    const note = h('p', { class: 'ws3d-note', 'aria-live': 'polite' }), qbox = h('div', { class: 'ws3d-queue' });
    const strip = h('table', { class: 'kmh-table ws3d-strip' });
    const playBtn = h('button', { class: 'btn primary', type: 'button', onclick: () => setPlaying(!playing) }, '일시정지');
    const restart = h('button', { class: 'btn', type: 'button', onclick: () => { t0 = performance.now(); tPaused = 0; qi = 0; qT = 0; } }, '처음부터');
    const modeSeg = UI.segmented([['flood', '① 물 채우기 (그림 5-16)'], ['queue', '② 우선순위 큐 (알고리즘 5-9)']], 'flood', v => { mode = v; t0 = performance.now(); tPaused = 0; qi = 0; qT = 0; build(); });
    const speedSeg = UI.segmented([['0.5', '느리게'], ['1', '보통'], ['2', '빠르게']], '1', v => { speed = +v; });
    const panel = h('section', { class: 'card sift3d', 'aria-label': '워터셰드 애니메이션' },
      h('div', { class: 'sift3d-heading' }, h('div', {}, h('h2', {}, '워터셰드를 입체로 보기'), h('p', {}, '그림 5-16의 1차원 영상입니다. 에지 강도를 높이로 세우고, 물을 채우며 호수가 만나는 곳에 댐을 쌓습니다. 자동으로 반복 재생됩니다.')), h('span', { class: 'pill' }, 'Three.js')),
      h('div', { class: 'controls' }, modeSeg), h('div', { class: 'controls' }, playBtn, restart, speedSeg, h('span', { class: 'caption' }, '드래그로 회전 · 휠로 확대')),
      stage, note, qbox, h('div', { class: 'kmh-scroll' }, strip),
      h('p', { class: 'sift3d-footnote' }, '높이 = 에지 강도 |f(x+1) − f(x)|. 색 = 유역 번호(1 파랑, 2 청록, 3 보라, 4 초록), 빨강 = 댐(워터셰드). 원래는 물을 한 칸씩 채우지만, 알고리즘 5-9는 우선순위 큐로 낮은 화소부터 꺼내 같은 결과를 훨씬 적은 연산으로 얻습니다.'));
    function setPlaying(v) { playing = v; playBtn.textContent = v ? '일시정지' : '재생'; if (v) t0 = performance.now() - tPaused; else tPaused = performance.now() - t0; }
    const color = token => new THREE.Color(UI.tok(token));
    const BASIN = ['#3b82f6', '#14b8a6', '#8b5cf6', '#22c55e'];
    const xAt = i => (i - (N - 1) / 2) * 1.05;
    function label(text, pos, cls = '') { const el = h('span', { class: `sift3d-label ${cls}` }, text); overlay.append(el); labels.push({ el, pos: new THREE.Vector3(...pos) }); return el; }
    function drawStrip(lab, dam, cur) {
      const row = (name, cell) => h('tr', {}, h('th', {}, name), ...F.map((_, i) => cell(i)));
      strip.replaceChildren(h('tbody', {},
        row('위치', i => h('td', { class: i === cur ? 'cur' : '' }, String(i))),
        row('f', i => h('td', {}, String(F[i]))),
        row('에지 강도', i => h('td', {}, isFinite(e[i]) ? String(e[i]) : '벽')),
        row('결과', i => { const v = lab[i], d = dam[i]; return h('td', { class: d ? 'dam' : '', style: v && !d ? { background: `color-mix(in srgb, ${BASIN[v - 1]} 30%, var(--surface))` } : null }, d ? '댐' : v ? `유역${v}` : ''); })));
    }
    function clear() {
      if (group) { scene.remove(group); group.traverse(o => { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m?.dispose()); }); }
      group = new THREE.Group(); scene.add(group); labels = []; overlay.replaceChildren(); cols = []; water = []; dams = [];
    }
    function build() {
      if (!THREE) return;
      clear();
      for (let i = 0; i < N; i++) {
        const hgt = isFinite(e[i]) ? Math.max(e[i], 0.06) : WALL;
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.95, hgt, 0.95), new THREE.MeshLambertMaterial({ color: isFinite(e[i]) ? new THREE.Color('#a08a6a') : new THREE.Color('#6b6b6b') }));
        col.position.set(xAt(i), hgt / 2, 0); group.add(col); cols.push(col);
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.93, 1, 0.93), new THREE.MeshLambertMaterial({ color: new THREE.Color(BASIN[0]), transparent: true, opacity: 0.72 }));
        w.visible = false; group.add(w); water.push(w);
        const d = new THREE.Mesh(new THREE.BoxGeometry(0.97, 1, 0.97), new THREE.MeshLambertMaterial({ color: new THREE.Color('#e5484d') }));
        d.visible = false; group.add(d); dams.push(d);
        label(String(i), [xAt(i), -0.45, 0.6]);
        if (isFinite(e[i])) label(String(e[i]), [xAt(i), hgt + 0.25, 0.55], 'checked');
      }
      for (let l = 1; l <= LV; l++) label(`수위 ${l}`, [xAt(0) - 1.2, l, 0]);
      levelPlane = new THREE.Mesh(new THREE.PlaneGeometry(N * 1.05 + 0.6, 1.6), new THREE.MeshBasicMaterial({ color: color('--neg'), transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
      levelPlane.rotation.x = -Math.PI / 2; group.add(levelPlane);
      ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 8, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color('#e6b94e') }));
      ring.rotation.x = -Math.PI / 2; ring.visible = false; group.add(ring);
      levelLabel = label('', [xAt(N - 1) + 1.3, 0, 0], 'center');
      levelPlane.visible = mode === 'flood'; levelLabel.hidden = mode !== 'flood'; lastQ = -1; note.dataset.k = '';
      if (mode === 'flood') qbox.replaceChildren();
    }
    // flood mode: λ rises 0 → 5 with a pause on each whole level, then holds and restarts
    function floodState(sec) {
      const rise = 1.3, hold = 1.6, per = rise + hold, total = LV * per + 3;
      const s = sec % total; let lam, L;
      if (s >= LV * per) { lam = LV + 0.15; L = LV; } else { L = Math.floor(s / per) + 1; const u = s - (L - 1) * per; lam = (L - 1) + Math.min(1, u / rise) + (u >= rise ? 0.15 : 0); }
      return { lam, L, settled: lam >= L };
    }
    function paintFlood(sec) {
      const { lam, L, settled } = floodState(sec), fr = FR[L - 1];
      for (let i = 0; i < N; i++) {
        const top = Math.min(lam, LV + 0.15), base = isFinite(e[i]) ? e[i] : WALL;
        const wet = fr.lab[i] && !fr.dam[i] && base < top, dam = fr.dam[i] && base < top;
        water[i].visible = !!wet;
        if (wet) { const hh = top - base; water[i].scale.y = hh; water[i].position.set(xAt(i), base + hh / 2, 0); water[i].material.color.set(BASIN[fr.lab[i] - 1]); }
        dams[i].visible = !!dam;
        if (dam) { const hh = LV + 0.4 - base; dams[i].scale.y = hh; dams[i].position.set(xAt(i), base + hh / 2, 0); }
      }
      levelPlane.position.set(0, Math.min(lam, LV + 0.15), 0); levelLabel.textContent = `수위 ${Math.min(lam, LV).toFixed(1)}`;
      labels.find(l => l.el === levelLabel).pos.y = Math.min(lam, LV + 0.15);
      const key = settled ? L : L - 1;
      if (note.dataset.k !== String(key)) { note.dataset.k = String(key); note.innerHTML = LEVEL_NOTE[key] || LEVEL_NOTE[0]; drawStrip(FR[Math.max(0, key - 1)].lab.map((v, i) => (key ? v : 0)), FR[Math.max(0, key - 1)].dam.map(d => key ? d : false)); }
    }
    function paintQueue() {
      const s = QS[qi];
      for (let i = 0; i < N; i++) {
        const v = s.lab[i], base = isFinite(e[i]) ? e[i] : WALL, isDam = s.kind === 'pop' && i === s.x && s.got === 0 ? true : QS.slice(0, qi + 1).some(p => p.kind === 'pop' && p.x === i && p.got === 0);
        water[i].visible = !!v;
        if (v) { water[i].scale.y = 0.35; water[i].position.set(xAt(i), base + 0.18, 0); water[i].material.color.set(BASIN[v - 1]); }
        dams[i].visible = isDam;
        if (isDam) { dams[i].scale.y = 0.6; dams[i].position.set(xAt(i), base + 0.3, 0); }
      }
      ring.visible = s.kind === 'pop';
      if (s.kind === 'pop') ring.position.set(xAt(s.x), (isFinite(e[s.x]) ? e[s.x] : 0) + 0.05, 0);
      const chip = ([x, v], hl) => h('span', { class: 'ws3d-chip' + (hl ? ' hl' : '') }, `${x}(${v})`);
      qbox.replaceChildren(h('b', {}, '우선순위 큐 (위치(에지 강도), 작은 것부터) '), ...(s.queue.length ? s.queue.map(q => chip(q, s.added.includes(q[0]))) : [h('span', { class: 'caption' }, '비었음 → 종료')]));
      if (s.kind === 'init') note.innerHTML = '<b>시작</b>: 최저점(높이 0인 평지)에 유역 번호 1~4를 매기고, 그 <b>이웃 화소</b>를 에지 강도 순서로 큐에 넣습니다.';
      else {
        const why = s.ls.length === 1 ? `이웃의 유역 번호가 <b>${s.ls[0]} 하나</b> → 유역 ${s.got}` : `이웃의 유역 번호가 <b>${s.ls.slice().sort().join('·')}</b>로 서로 다름 → <b>댐(워터셰드)</b>`;
        note.innerHTML = `<b>꺼냄: 위치 ${s.x} (강도 ${e[s.x]})</b> — ${why}.` + (s.added.length ? ` 번호 없는 이웃 <b>${s.added.join(', ')}</b>을 큐에 넣습니다(노란 칸).` : '') + (qi === QS.length - 1 ? ' <b>큐가 비었으므로 끝. 결과는 물 채우기와 같습니다.</b>' : '');
      }
      drawStrip(s.lab, s.lab.map((_, i) => QS.slice(0, qi + 1).some(p => p.kind === 'pop' && p.x === i && p.got === 0)), s.kind === 'pop' ? s.x : -1);
    }
    function frame(now) {
      if (stopped) return;
      raf = requestAnimationFrame(frame);
      if (!group || !panel.offsetParent) return; // nothing to draw while the page is hidden
      const sec = ((playing ? now - t0 : tPaused) / 1000) * speed;
      if (mode === 'flood') paintFlood(sec);
      else {
        const per = 2.2, total = QS.length * per + 2.5;
        qi = Math.min(QS.length - 1, Math.floor((sec % total) / per));
        if (qi !== lastQ) { lastQ = qi; paintQueue(); }
      }
      controls.update(); renderer.setClearColor(color('--surface-2')); renderer.render(scene, camera);
      const w = stage.clientWidth, hh = stage.clientHeight;
      labels.forEach(({ el, pos }) => { const v = pos.clone().project(camera); el.style.left = `${(v.x + 1) / 2 * w}px`; el.style.top = `${(1 - v.y) / 2 * hh}px`; el.hidden = el === levelLabel && mode !== 'flood' ? true : Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05 || v.z > 1; });
    }
    function dispose() {
      if (stopped) return; stopped = true; cancelAnimationFrame(raf);
      resize?.disconnect(); removal?.disconnect(); themeObserver?.disconnect(); controls?.dispose();
      if (group) clear();
      renderer?.dispose(); renderer?.forceContextLoss();
    }
    drawStrip(new Array(N).fill(0), new Array(N).fill(false), -1); note.innerHTML = LEVEL_NOTE[0];
    Promise.all([import('./vendor/three.module.js'), import('./vendor/OrbitControls.js')]).then(([three, { OrbitControls }]) => {
      if (!panel.isConnected || stopped) return;
      THREE = three;
      renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.domElement.setAttribute('role', 'img'); renderer.domElement.setAttribute('aria-label', '그림 5-16의 에지 강도 지형과 수위 애니메이션. 아래 표에 같은 결과가 숫자로 나옵니다.');
      stage.prepend(renderer.domElement); loading.remove();
      scene = new THREE.Scene(); scene.add(new THREE.AmbientLight(0xffffff, 1.5)); const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(4, 12, 8); scene.add(sun);
      camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200); camera.position.set(0, 9, 19);
      controls = new OrbitControls(camera, renderer.domElement); controls.target.set(0, 2.2, 0); controls.minDistance = 8; controls.maxDistance = 45; controls.update();
      resize = new ResizeObserver(() => { const w = stage.clientWidth, hh = stage.clientHeight; if (!w || !hh) return; renderer.setSize(w, hh, false); camera.aspect = w / hh; camera.updateProjectionMatrix(); }); resize.observe(stage);
      removal = new MutationObserver(() => { if (!panel.isConnected) dispose(); }); removal.observe(document.body, { childList: true, subtree: true });
      themeObserver = new MutationObserver(() => build()); themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      build(); raf = requestAnimationFrame(frame);
    }).catch(() => { loading.textContent = '이 환경에서는 WebGL 화면을 열 수 없습니다. 아래 표로 같은 결과를 확인할 수 있습니다.'; });
    return { panel, dispose };
  }
  return { F, terrain, flood, queueSteps, mount };
})();
if (typeof module !== 'undefined') module.exports = WS3D;
