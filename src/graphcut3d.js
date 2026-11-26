// Figure 5-22: the existing solver owns every capacity and cut decision.
const GraphCut3D = (() => {
  const fmt = v => v === 0 ? '0' : v < 0.0001 ? v.toExponential(2) : Number(v.toFixed(4)).toString();
  function mount(host, { image, seeds, pObj, pBg, onSelect }) {
    const { h } = UI;
    let result, lambda = 1, sigma = 1, selected = 4, edgeId = 'S-4', cut = false, filter = 'focus', allValues = false;
    let three, scene, camera, renderer, controls, group, resize, removal, stopped = false, edges = [], picks = [], labels = [];
    const title = h('h2', {}, '그림 5-22를 입체로 보기');
    const stage = h('div', { class: 'gc3d-stage' });
    const overlay = h('div', { class: 'gc3d-labels', 'aria-hidden': 'true' });
    const loading = h('p', { class: 'gc3d-loading', role: 'status' }, '입체 그래프를 준비하고 있습니다.');
    stage.append(overlay, loading);
    const detail = h('div', { class: 'gc3d-detail', 'aria-live': 'polite' });
    const summary = h('p', { class: 'gc3d-summary', 'aria-live': 'polite' });
    const nodeSelect = h('select', { id: 'gc3d-node', onchange: e => chooseNode(+e.target.value) },
      ...image.flat().map((v, i) => h('option', { value: i, selected: i === selected }, `(${Math.floor(i / 3)}, ${i % 3}) · 밝기 ${v}${seeds.flat()[i] ? ' · ' + seeds.flat()[i] : ''}`)));
    const edgeSelect = h('select', { id: 'gc3d-edge', onchange: e => { edgeId = e.target.value; refresh(); } });
    const viewSelect = h('select', { id: 'gc3d-filter', onchange: e => { filter = e.target.value; refresh(); } },
      ...[['focus', '선택 화소의 연결'], ['all', '모든 연결'], ['pixel', '화소 사이만'], ['S', 'S 연결만'], ['T', 'T 연결만'], ['cut', '잘리는 연결만']].map(([v, s]) => h('option', { value: v }, s)));
    const before = h('button', { class: 'btn', type: 'button', 'aria-pressed': 'true', onclick: () => setCut(false) }, '절단 전');
    const after = h('button', { class: 'btn', type: 'button', 'aria-pressed': 'false', onclick: () => setCut(true) }, '최소 절단 보기');
    const viewButtons = h('div', { class: 'controls' }, before, after,
      UI.labeled('표시할 선', viewSelect),
      h('label', { class: 'gc3d-values' }, h('input', { type: 'checkbox', onchange: e => { allValues = e.target.checked; refresh(); } }), '모든 값 표시'),
      h('button', { class: 'btn', type: 'button', onclick: () => setCamera('oblique') }, '입체 시점'),
      h('button', { class: 'btn', type: 'button', onclick: () => setCamera('top') }, '위에서 보기'));
    const panel = h('section', { class: 'card gc3d', 'aria-label': '그림 5-22의 입체 그래프' }, title,
      h('p', { class: 'caption' }, '화소는 가운데 평면에 있습니다. 물체 S는 위쪽에 있고 배경 T는 아래쪽에 있습니다. 드래그하면 회전합니다. 화소나 선을 누르면 계산을 확인할 수 있습니다.'),
      viewButtons,
      h('div', { class: 'gc3d-legend' }, h('span', { class: 'gc3d-key gc3d-pixel' }, '실선 · 화소 사이'), h('span', { class: 'gc3d-key gc3d-S' }, '실선 · S와 연결'), h('span', { class: 'gc3d-key gc3d-T' }, '실선 · T와 연결'), h('span', { class: 'gc3d-key gc3d-cut' }, '점선과 × · 절단'), h('span', {}, '선 위 숫자 = 용량 = 끊는 비용')),
      h('div', { class: 'gc3d-layout' }, stage, h('div', { class: 'gc3d-sidebar' },
        UI.labeled('살펴볼 화소', nodeSelect), UI.labeled('계산할 연결', edgeSelect), detail)), summary,
      h('p', { class: 'caption' }, '기본 화면은 선택 화소의 S·T 비용을 표시합니다. 다른 선을 누르면 그 값이 표시됩니다. 좌표는 (행, 열)이며 0부터 셉니다. 명암 7의 확률 0.3과 0.01은 교재의 값입니다. 다른 명암의 확률은 이 실습에서 정한 값입니다. 선의 굵기는 식별을 돕는 표시입니다. 용량은 숫자로 비교하세요.'));
    host.append(panel);
    function selectEdges() {
      const obj = result.obj.flat();
      edges = result.nlinks.map(([p, q, w]) => ({ id: `p-${p}-${q}`, kind: 'pixel', p, q, weight: w, isCut: obj[p] !== obj[q] }));
      result.tlinks.forEach(t => {
        edges.push({ id: `S-${t.p}`, kind: 'S', p: t.p, weight: t.wS, isCut: !obj[t.p] });
        edges.push({ id: `T-${t.p}`, kind: 'T', p: t.p, weight: t.wT, isCut: !!obj[t.p] });
      });
    }
    const edgeName = e => e.kind === 'pixel' ? `밝기 ${image.flat()[e.p]} ↔ ${image.flat()[e.q]}` : `${e.kind === 'S' ? 'S → 화소' : '화소 → T'} · ${fmt(e.weight)}`;
    function chooseNode(p) {
      selected = p; edgeId = `S-${p}`; nodeSelect.value = p; onSelect(p); refresh();
    }
    function setCut(value) { cut = value; if (cut) { filter = 'cut'; viewSelect.value = filter; } else if (filter === 'cut') { filter = 'focus'; viewSelect.value = filter; } before.setAttribute('aria-pressed', !cut); after.setAttribute('aria-pressed', cut); refresh(); }
    function explain() {
      const e = edges.find(e => e.id === edgeId) || edges.find(e => e.id === `S-${selected}`);
      edgeId = e.id;
      const v = image.flat()[e.p], sd = seeds.flat()[e.p], obj = result.obj.flat()[e.p];
      let heading, equation, why;
      if (e.kind === 'pixel') {
        const other = image.flat()[e.q];
        heading = `밝기 ${v}인 화소와 밝기 ${other}인 화소`;
        equation = `exp(−(${v} − ${other})² / (2 × ${sigma}²)) = ${fmt(e.weight)}`;
        why = '밝기가 비슷할수록 이 연결의 비용이 큽니다. 두 화소를 다른 편으로 나누면 이 비용을 냅니다.';
      } else {
        heading = e.kind === 'S' ? 'S와 화소 사이의 연결' : '화소와 T 사이의 연결';
        if (sd) {
          equation = `${sd === 'O' ? '물체 O' : '배경 B'}로 지정 → 이 연결의 용량 ${fmt(e.weight)}`;
          why = sd === 'O' ? 'S 연결은 100이고 T 연결은 0입니다. 물체로 남기면 T 연결을 비용 0으로 끊습니다.' : 'S 연결은 0이고 T 연결은 100입니다. 배경으로 남기면 S 연결을 비용 0으로 끊습니다.';
        } else {
          const prob = e.kind === 'S' ? pBg[v] : pObj[v];
          const side = e.kind === 'S' ? '배경' : '물체';
          equation = `${lambda} × [−ln P(${v} | ${side})] = ${lambda} × [−ln ${prob}] = ${fmt(e.weight)}`;
          why = e.kind === 'S' ? '이 연결을 끊으면 화소는 S에서 떨어져 배경 T 쪽에 남습니다. 그래서 배경 확률로 끊는 비용을 계산합니다.' : '이 연결을 끊으면 화소는 T에서 떨어져 물체 S 쪽에 남습니다. 그래서 물체 확률로 끊는 비용을 계산합니다.';
        }
      }
      detail.replaceChildren(h('h3', {}, heading), h('p', { class: 'gc3d-equation' }, equation), h('p', {}, why),
        h('p', { class: cut && e.isCut ? 'gc3d-cut-note' : '' }, cut ? `${e.isCut ? '× 최소 절단에 포함됩니다.' : '이 연결은 유지됩니다.'}${e.weight === 0 ? ' 용량 0인 연결은 비용을 더하지 않습니다.' : ''}` : '아직 절단하지 않았습니다.'),
        h('p', {}, `선택 화소의 최종 소속: ${obj ? '물체 S 쪽' : '배경 T 쪽'}`));
      const cutEdges = edges.filter(e => e.isCut && e.weight > 0), cost = cutEdges.reduce((s, e) => s + e.weight, 0);
      summary.textContent = cut ? `절단 비용 ${fmt(cost)} = 최대 흐름 ${fmt(result.flow)} · 양쪽 소속을 가르는 연결의 원래 용량을 더했습니다. 0인 연결도 절단에 포함될 수 있습니다.` : '두 화소 사이의 선은 밝기의 유사도를 나타냅니다. S와 T에 연결된 선은 화소를 물체나 배경으로 정하는 비용을 나타냅니다.';
      panel.dataset.cutCost = cost; panel.dataset.flow = result.flow; panel.dataset.mode = cut ? 'cut' : 'before';
    }
    function refresh() {
      if (!result || stopped) return;
      selectEdges();
      const local = edges.filter(e => e.p === selected || (e.kind === 'pixel' && e.q === selected));
      edgeSelect.replaceChildren(...local.map(e => h('option', { value: e.id }, edgeName(e))));
      if (!local.some(e => e.id === edgeId)) edgeId = `S-${selected}`;
      edgeSelect.value = edgeId; nodeSelect.value = selected;
      explain(); if (scene) buildScene();
    }
    function update(r, options = {}) {
      result = r; lambda = options.lambda ?? lambda; sigma = options.sigma ?? sigma;
      if (options.selected !== undefined && options.selected !== selected) { selected = options.selected; edgeId = `S-${selected}`; }
      refresh();
    }
    function setCamera(view) {
      if (!camera) return;
      camera.position.set(...(view === 'top' ? [0, 14, .01] : [10, 8, 12]));
      controls.target.set(0, 0, 0); controls.update(); render();
    }
    function render() {
      if (!renderer || stopped) return;
      renderer.render(scene, camera);
      const w = stage.clientWidth, ht = stage.clientHeight;
      labels.forEach(({ el, position }) => {
        const p = position.clone().project(camera);
        el.style.left = `${(p.x + 1) * w / 2}px`; el.style.top = `${(1 - p.y) * ht / 2}px`;
        el.hidden = p.z > 1 || p.z < -1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1;
      });
    }
    function clearGroup() {
      if (group) { scene.remove(group); group.traverse(o => { o.geometry?.dispose(); if (o.material) o.material.dispose(); }); }
      group = new three.Group(); scene.add(group); picks = []; labels = []; overlay.replaceChildren();
    }
    function buildScene() {
      clearGroup();
      const V = (x, y, z) => new three.Vector3(x, y, z);
      const point = i => V((i % 3 - 1) * 2.15, 0, (Math.floor(i / 3) - 1) * 2.15);
      const S = V(-1.4, 4.7, -.5), T = V(1.4, -4.7, .5);
      const css = getComputedStyle(panel), color = token => new three.Color(css.getPropertyValue(token).trim());
      const colors = { pixel: color('--muted'), S: color('--orange'), T: color('--neg'), cut: color('--bad') };
      scene.background = color('--surface-2');
      function addLabel(text, position, cls) { const el = h('span', { class: `gc3d-label ${cls || ''}` }, text); overlay.append(el); labels.push({ el, position }); }
      const obj = result.obj.flat();
      for (let i = 0; i < 9; i++) {
        const mesh = new three.Mesh(new three.SphereGeometry(i === selected ? .28 : .23, 24, 16), new three.MeshStandardMaterial({ color: cut ? colors[obj[i] ? 'S' : 'T'] : (i === selected ? color('--orange') : color('--faint')), roughness: .55 }));
        mesh.position.copy(point(i)); mesh.userData.node = i; group.add(mesh); picks.push(mesh);
        addLabel(`${image.flat()[i]}${seeds.flat()[i] ? ' · ' + seeds.flat()[i] : ''}`, point(i).add(V(0, .46, 0)), i === selected ? 'gc3d-label-selected' : '');
      }
      for (const [name, pos] of [['S', S], ['T', T]]) {
        const mesh = new three.Mesh(new three.SphereGeometry(.37, 24, 16), new three.MeshStandardMaterial({ color: colors[name], roughness: .5 })); mesh.position.copy(pos); group.add(mesh);
        addLabel(`${name} · ${name === 'S' ? '물체' : '배경'}`, pos.clone().add(V(0, .62, 0)), `gc3d-label-${name}`);
      }
      const grid = new three.GridHelper(5.4, 2, color('--rule'), color('--rule')); grid.position.y = -.32; group.add(grid);
      for (const e of edges) {
        const local = e.p === selected || (e.kind === 'pixel' && e.q === selected), active = e.id === edgeId;
        if ((filter === 'focus' && !local) || (filter === 'pixel' && e.kind !== 'pixel') || (filter === 'S' && e.kind !== 'S') || (filter === 'T' && e.kind !== 'T') || (filter === 'cut' && !e.isCut)) continue;
        const p = point(e.p), curve = e.kind === 'pixel' ? new three.LineCurve3(p, point(e.q)) : e.kind === 'S' ? new three.QuadraticBezierCurve3(S, V(p.x - 1.5, 2.7, p.z - .8), p) : new three.QuadraticBezierCurve3(p, V(p.x + 1.5, -2.7, p.z + .8), T);
        const isCut = cut && e.isCut;
        const col = isCut ? colors.cut : colors[e.kind], opacity = e.weight === 0 ? .45 : 1;
        const radius = active ? .065 : e.kind === 'pixel' ? .035 : .025;
        if (isCut || e.weight === 0) {
          const segments = isCut ? 10 : 16;
          for (let k = 0; k < segments; k += 2) {
            const start = curve.getPoint(k / segments), end = curve.getPoint((k + .65) / segments);
            const line = new three.Mesh(new three.TubeGeometry(new three.LineCurve3(start, end), 1, radius, 6, false), new three.MeshBasicMaterial({ color: col, transparent: true, opacity })); line.userData.edge = e.id; group.add(line); picks.push(line);
          }
        } else {
          const mesh = new three.Mesh(new three.TubeGeometry(curve, e.kind === 'pixel' ? 1 : 28, radius, 8, false), new three.MeshBasicMaterial({ color: col })); mesh.userData.edge = e.id; group.add(mesh); picks.push(mesh);
        }
        const labelPoint = curve.getPoint(.5).add(V(0, .12, 0));
        if (allValues || active || (e.kind !== 'pixel' && local)) addLabel(`${isCut ? '× ' : ''}${fmt(e.weight)}`, labelPoint, `${isCut ? 'gc3d-label-cut' : 'gc3d-label-' + e.kind}${active ? ' gc3d-label-selected' : ''}`);
        else if (isCut) addLabel('×', labelPoint, 'gc3d-label-cut');
      }
      render();
    }
    const dispose = () => {
      stopped = true; resize?.disconnect(); removal?.disconnect(); controls?.dispose();
      if (group) group.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
      renderer?.dispose();
    };
    Promise.all([import('./vendor/three.module.js'), import('./vendor/OrbitControls.js')]).then(([THREE, { OrbitControls }]) => {
      if (!panel.isConnected) return;
      three = THREE;
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.domElement.setAttribute('aria-label', '입체 그래프. 드래그로 회전합니다. 아래 선택 목록으로도 각 연결을 확인할 수 있습니다.');
      stage.prepend(renderer.domElement); loading.remove(); scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(43, 1, .1, 100);
      scene.add(new THREE.AmbientLight(0xffffff, 2.1)); const lamp = new THREE.DirectionalLight(0xffffff, 3); lamp.position.set(3, 8, 5); scene.add(lamp);
      controls = new OrbitControls(camera, renderer.domElement); controls.minDistance = 8; controls.maxDistance = 28; controls.enablePan = false; controls.addEventListener('change', render);
      setCamera('oblique');
      const ray = new THREE.Raycaster(); let down;
      renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
      renderer.domElement.addEventListener('pointerup', e => {
        if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
        const r = renderer.domElement.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
        const hit = ray.intersectObjects(picks, false)[0]; if (!hit) return;
        if (hit.object.userData.node !== undefined) chooseNode(hit.object.userData.node);
        else { const edge = edges.find(x => x.id === hit.object.userData.edge); if (edge) { selected = edge.p; edgeId = edge.id; onSelect(selected); refresh(); } }
      });
      resize = new ResizeObserver(() => { const w = stage.clientWidth, ht = stage.clientHeight; if (!w || !ht) return; renderer.setSize(w, ht, false); camera.aspect = w / ht; camera.updateProjectionMatrix(); render(); }); resize.observe(stage);
      removal = new MutationObserver(() => { if (!panel.isConnected) dispose(); }); removal.observe(document.body, { childList: true, subtree: true });
      if (result) buildScene();
    }).catch(() => { loading.textContent = '이 기기에서는 입체 화면을 열 수 없습니다. 오른쪽 선택 목록과 계산식으로 연결을 확인할 수 있습니다.'; });
    return { update, panel };
  }
  return { mount };
})();
