// Figure 5-22: the existing solver owns every capacity and cut decision.
const GraphCut3D = (() => {
  const fmt = v => v === 0 ? '0' : v < 0.0001 ? v.toExponential(2) : Number(v.toFixed(4)).toString();
  function execution(result) {
    const n = result.tlinks.length, S = n, T = n + 1;
    const capacity = Array.from({ length: n + 2 }, () => Array(n + 2).fill(0));
    result.nlinks.forEach(([p, q, w]) => { capacity[p][q] = w; capacity[q][p] = w; });
    result.tlinks.forEach(t => { capacity[S][t.p] = t.wS; capacity[t.p][T] = t.wT; });
    const trace = SEG.maxflow(capacity, S, T, { trace: true });
    const name = p => p === S ? 'S' : p === T ? 'T' : `화소(${Math.floor(p / 3)},${p % 3})`;
    let f = capacity.map(row => row.map(() => 0)), total = 0;
    const frames = [
      { phase: 'nodes', line: 1, title: '화소를 노드로 바꿉니다.', note: '3×3 영상의 화소 아홉 개를 가운데 평면에 놓습니다. 원 위의 숫자는 밝기입니다. 아직 선은 없습니다.' },
      { phase: 'neighbors', line: 1, title: '이웃 화소를 연결합니다.', note: '상하좌우 이웃 사이에 선을 만듭니다. 대각선으로는 연결하지 않습니다. 이 선은 두 화소를 서로 다른 영역으로 나눌 때의 비용을 갖습니다.' },
      { phase: 'seeds', line: 1, title: '사용자가 지정한 물체와 배경을 연결합니다.', note: 'O로 지정한 화소는 S와 100, T와 0으로 연결합니다. B로 지정한 화소는 반대로 연결합니다. 두 화소의 소속을 지키도록 만드는 큰 비용입니다.' },
      { phase: 'weights', line: 1, title: '모든 연결의 용량을 계산합니다.', note: '이웃 화소는 밝기 차이로 계산합니다. 지정하지 않은 화소의 S·T 연결은 확률로 계산합니다. 선을 선택하면 실제 대입식을 볼 수 있습니다.' },
      { phase: 'zero', line: 2, title: '모든 연결의 흐름을 0으로 시작합니다.', note: '이제 그래프가 완성됐습니다. 숫자의 분자는 현재 흐름이고 분모는 원래 용량입니다. 아직 물을 보내지 않았으므로 분자는 모두 0입니다.', f, total },
    ];
    trace.steps.forEach((step, i) => {
      const route = step.path.map(name).join(' → ');
      const remaining = step.path.slice(1).map((v, j) => capacity[step.path[j]][v] - f[step.path[j]][v]);
      frames.push({ phase: 'path', line: 2, title: `${i + 1}번째 경로에서 병목을 찾습니다.`, note: `${route}. 이 경로에서 남은 용량은 ${remaining.map(fmt).join(', ')}입니다. 가장 작은 값 ${fmt(step.b)}만큼 더 보낼 수 있습니다.`, path: step.path, f, total, bottleneck: step.b });
      frames.push({ phase: 'send', line: 2, title: `${i + 1}번째 경로로 ${fmt(step.b)}만큼 보냅니다.`, note: `${route}. 강조된 화살표를 따라 흐름을 갱신했습니다. 지금까지 보낸 양은 ${fmt(step.total)}입니다. 역방향 경로는 앞에서 보낸 흐름을 취소할 수 있습니다.`, path: step.path, f: step.f, total: step.total, bottleneck: step.b });
      f = step.f; total = step.total;
    });
    frames.push(
      { phase: 'reach', line: 2, title: '더 보낼 경로가 없습니다. 두 편을 정합니다.', note: `원래 용량에서 현재 흐름을 뺀 남은 용량으로 S에서 갈 수 있는 화소를 찾습니다. 이 화소는 주황색 S 편입니다. 나머지는 파란색 T 편입니다. 최대 흐름은 ${fmt(trace.total)}입니다.`, f, total },
      { phase: 'cut', line: 2, title: '두 편 사이를 끊어 최소 절단을 만듭니다.', note: 'S 편에서 T 편으로 건너가는 연결을 끊습니다. 점선과 ×가 그 연결입니다. 끊는 비용은 분모인 원래 용량을 더합니다. 용량 0인 연결도 포함됩니다.', f, total },
      { phase: 'image', line: 3, title: '절단 결과를 영상으로 바꿉니다.', note: 'S 편 화소는 물체로, T 편 화소는 배경으로 표시합니다. 원래 화소의 위치는 그대로입니다. 이것이 알고리즘 5-11의 출력입니다.', f, total },
    );
    return { frames, trace, capacity };
  }
  function mount(host, { image, seeds, pObj, pBg, onSelect, onParams }) {
    const { h } = UI;
    let result, lambda = 1, sigma = 1, selected = 4, edgeId = 'S-4', cut = false, filter = 'focus', allValues = false;
    let three, scene, camera, renderer, controls, group, resize, removal, stopped = false, edges = [], picks = [], labels = [];
    let frames = [], frame = { phase: 'nodes', line: 1 }, stepIndex = 0, run, runKey, timer;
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
      ...[['focus', '선택 화소의 연결'], ['all', '모든 연결'], ['pixel', '화소 사이만'], ['S', 'S 연결만'], ['T', 'T 연결만'], ['path', '이번 경로만'], ['cut', '잘리는 연결만']].map(([v, s]) => h('option', { value: v }, s)));
    const before = h('button', { class: 'btn', type: 'button', 'aria-pressed': 'true', onclick: () => setCut(false) }, '절단 전');
    const after = h('button', { class: 'btn', type: 'button', 'aria-pressed': 'false', onclick: () => setCut(true) }, '최소 절단 보기');
    const play = h('button', { class: 'btn', type: 'button', onclick: () => {
      if (timer) return stop();
      if (stepIndex === frames.length - 1) goStep(0);
      play.textContent = '일시정지';
      timer = setInterval(() => { if (!panel.isConnected || stepIndex >= frames.length - 1) return stop(); goStep(stepIndex + 1); }, +speed.value);
    } }, '자동 재생');
    const previous = h('button', { class: 'btn', type: 'button', onclick: () => { stop(); goStep(stepIndex - 1); } }, '이전 단계');
    const next = h('button', { class: 'btn', type: 'button', onclick: () => { stop(); goStep(stepIndex + 1); } }, '다음 단계');
    const speed = h('select', { 'aria-label': '입체 알고리즘 재생 속도', onchange: () => stop() }, h('option', { value: 2400 }, '천천히'), h('option', { value: 1200 }, '보통'), h('option', { value: 600 }, '빠르게'));
    const range = h('input', { type: 'range', min: 0, max: 0, value: 0, 'aria-label': '입체 알고리즘 실행 단계', onkeydown: e => { if (['ArrowLeft', 'ArrowRight'].includes(e.key)) e.stopPropagation(); }, oninput: e => { stop(); goStep(+e.target.value); } });
    const stepCount = h('span', { class: 'gc3d-step-count' });
    const stepTitle = h('p', { class: 'gc3d-step-title', 'aria-live': 'polite' });
    const stepNote = h('div', { class: 'gc3d-step-note', 'aria-live': 'polite' });
    const process = h('ol', { class: 'gc3d-process', 'aria-label': '알고리즘 5-11' },
      h('li', {}, '1. 그래프를 만든다'), h('li', {}, '2. 최소 절단을 찾는다'), h('li', {}, '3. 영상으로 바꾼다'));
    const timeline = h('div', { class: 'gc3d-timeline' }, process,
      h('div', { class: 'controls' }, h('button', { class: 'btn', type: 'button', onclick: () => { stop(); goStep(0); } }, '처음부터'), previous, play, next, UI.labeled('재생 속도', speed), stepCount),
      range, stepTitle);
    const lamSl = UI.slider({ label: 'λ', min: 0.1, max: 5, step: 0.1, value: lambda, id: 'gc3d-l', fmt: v => v.toFixed(1), oninput: v => { lambda = v; onParams?.({ lambda, sigma }); } });
    const sigSl = UI.slider({ label: 'σ', min: 0.5, max: 4, step: 0.5, value: sigma, id: 'gc3d-s', fmt: v => v.toFixed(1), oninput: v => { sigma = v; onParams?.({ lambda, sigma }); } });
    const viewButtons = h('div', { class: 'controls' }, lamSl, sigSl, before, after,
      UI.labeled('표시할 선', viewSelect),
      h('label', { class: 'gc3d-values' }, h('input', { type: 'checkbox', onchange: e => { allValues = e.target.checked; refresh(); } }), '모든 값 표시'),
      h('button', { class: 'btn', type: 'button', onclick: () => setCamera('oblique') }, '입체 시점'),
      h('button', { class: 'btn', type: 'button', onclick: () => setCamera('top') }, '위에서 보기'));
    const panel = h('section', { class: 'card gc3d', 'aria-label': '그림 5-22의 입체 그래프' }, title,
      h('p', { class: 'caption' }, '화소는 가운데 평면에 있습니다. 물체 S는 위쪽에 있고 배경 T는 아래쪽에 있습니다. 드래그하면 회전합니다. 화소나 선을 누르면 계산을 확인할 수 있습니다.'),
      timeline, viewButtons,
      h('div', { class: 'gc3d-legend' }, h('span', { class: 'gc3d-key gc3d-pixel' }, '실선 · 화소 사이'), h('span', { class: 'gc3d-key gc3d-S' }, '실선 · S와 연결'), h('span', { class: 'gc3d-key gc3d-T' }, '실선 · T와 연결'), h('span', { class: 'gc3d-key gc3d-path' }, '화살표 · 이번 경로'), h('span', { class: 'gc3d-key gc3d-cut' }, '점선과 × · 절단')),
      h('div', { class: 'gc3d-layout' }, stage, h('div', { class: 'gc3d-sidebar' },
        stepNote, UI.labeled('살펴볼 화소', nodeSelect), UI.labeled('계산할 연결', edgeSelect), detail)), summary,
      h('p', { class: 'caption' }, '기본 화면은 선택 화소의 S·T 비용을 표시합니다. 다른 선을 누르면 그 값이 표시됩니다. 좌표는 (행, 열)이며 0부터 셉니다. 명암 7의 확률 0.3과 0.01은 교재의 값입니다. 다른 명암의 확률은 이 실습에서 정한 값입니다. 선의 굵기는 식별을 돕는 표시입니다. 용량은 숫자로 비교하세요.'));
    host.append(panel);
    function stop() { clearInterval(timer); timer = null; play.textContent = '자동 재생'; }
    function goStep(index) {
      if (!frames.length) return;
      const oldPhase = frame.phase;
      stepIndex = Math.max(0, Math.min(frames.length - 1, index)); frame = frames[stepIndex];
      cut = frame.phase === 'cut' || frame.phase === 'image';
      before.setAttribute('aria-pressed', !cut); after.setAttribute('aria-pressed', cut);
      if (['path', 'send'].includes(frame.phase)) filter = 'path';
      else if (frame.phase === 'cut') filter = 'cut';
      else if (frame.phase === 'reach' || frame.phase === 'zero') filter = 'all';
      else if (['path', 'cut'].includes(filter)) filter = 'focus';
      viewSelect.value = filter;
      range.max = frames.length - 1; range.value = stepIndex;
      previous.disabled = stepIndex === 0; next.disabled = stepIndex === frames.length - 1;
      stepCount.textContent = `${stepIndex + 1} / ${frames.length}`;
      stepTitle.textContent = frame.title;
      stepNote.replaceChildren(h('strong', {}, frame.title), h('p', {}, frame.note));
      [...process.children].forEach((el, i) => { el.classList.toggle('active', i + 1 === frame.line); if (i + 1 === frame.line) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current'); });
      panel.dataset.phase = frame.phase; panel.dataset.step = stepIndex; panel.dataset.total = frame.total ?? 0;
      refresh();
      if (frame.phase === 'image') setCamera('top'); else if (oldPhase === 'image') setCamera('oblique');
      if (stepIndex === frames.length - 1) stop();
    }
    function objectSide() { return run ? run.trace.reach.slice(0, image.flat().length) : result.obj.flat(); }
    function arc(e) {
      const n = image.flat().length;
      return e.kind === 'pixel' ? [e.p, e.q] : e.kind === 'S' ? [n, e.p] : [e.p, n + 1];
    }
    function pathDirection(e) {
      const [a, b] = arc(e), path = frame.path || [];
      for (let i = 1; i < path.length; i++) {
        if (path[i - 1] === a && path[i] === b) return 1;
        if (path[i - 1] === b && path[i] === a) return -1;
      }
      return 0;
    }
    function selectEdges() {
      const obj = objectSide();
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
    function setCut(value) { stop(); goStep(frames.findIndex(f => f.phase === (value ? 'cut' : 'weights'))); }
    function explain() {
      const e = edges.find(e => e.id === edgeId) || edges.find(e => e.id === `S-${selected}`);
      edgeId = e.id;
      const v = image.flat()[e.p], sd = seeds.flat()[e.p], obj = objectSide()[e.p];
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
      let flowText = '';
      if (frame.f) {
        if (e.kind === 'pixel') {
          const fl = frame.f[e.p][e.q], remPQ = Math.max(0, e.weight - fl), remQP = Math.max(0, e.weight + fl);
          const coord = idx => `(${Math.floor(idx / 3)},${idx % 3})`;
          const dirText = Math.abs(fl) > 1e-12 ? (fl > 0 ? ` (${coord(e.p)}→${coord(e.q)})` : ` (${coord(e.q)}→${coord(e.p)})`) : '';
          flowText = `현재 흐름: ${fmt(Math.abs(fl))} / ${fmt(e.weight)}${dirText} · 남은 용량 ${fmt(remPQ)} / ${fmt(remQP)}`;
        } else {
          const [a, b] = arc(e), fl = frame.f[a][b], rem = Math.max(0, e.weight - fl);
          flowText = `흐름 / 용량: ${fmt(fl)} / ${fmt(e.weight)} (남은 용량 ${fmt(rem)})`;
        }
      }
      const dir = pathDirection(e);
      detail.replaceChildren(...[
        h('h3', {}, heading),
        h('p', { class: 'gc3d-equation' }, equation),
        flowText ? h('p', { class: 'gc3d-flow-info' }, flowText) : null,
        dir !== 0 ? h('p', { class: 'gc3d-path-note' }, `이번 경로에 포함 (${dir > 0 ? '정방향' : '역방향'}) · 병목 ${fmt(frame.bottleneck)}`) : null,
        h('p', {}, why),
        h('p', { class: cut && e.isCut ? 'gc3d-cut-note' : '' }, cut ? `${e.isCut ? '× 최소 절단에 포함됩니다.' : '이 연결은 유지됩니다.'}${e.weight === 0 ? ' 용량 0인 연결은 비용을 더하지 않습니다.' : ''}` : '아직 절단하지 않았습니다.'),
        h('p', {}, ['reach', 'cut', 'image'].includes(frame.phase) ? `선택 화소의 최종 소속: ${obj ? '물체 S 쪽' : '배경 T 쪽'}` : '화소의 최종 소속은 최대 흐름을 구한 뒤 결정합니다.'),
      ].filter(Boolean));
      const cutEdges = edges.filter(e => e.isCut && e.weight > 0), cost = cutEdges.reduce((s, e) => s + e.weight, 0);
      summary.textContent = cut ? `절단 비용 ${fmt(cost)} = 최대 흐름 ${fmt(run.trace.total)} · 양쪽 소속을 가르는 연결의 원래 용량을 더했습니다. 0인 연결도 절단에 포함될 수 있습니다.` : frame.phase === 'reach' ? `최대 흐름 ${fmt(run.trace.total)} · 남은 용량으로 S에서 갈 수 있는 화소(주황)와 T 쪽 화소(파랑)로 나눴습니다.` : frame.f ? `현재 총 흐름 ${fmt(frame.total)} · 선의 표시는 흐름/용량입니다. 화살표는 이번 경로의 진행 방향입니다.` : '현재는 그래프를 만드는 단계입니다. 화소를 선택하면 각 연결에 붙일 비용을 미리 확인할 수 있습니다.';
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
      lamSl.set(lambda); sigSl.set(sigma);
      if (options.selected !== undefined && options.selected !== selected) { selected = options.selected; edgeId = `S-${selected}`; }
      const key = JSON.stringify([lambda, sigma, r.tlinks, r.nlinks]);
      if (key !== runKey) {
        const hadRun = Boolean(runKey), prevPhase = frame.phase, prevStep = stepIndex;
        stop(); runKey = key; run = execution(r); frames = run.frames;
        let nextIdx = frames.findIndex(f => f.phase === 'weights');
        if (nextIdx < 0) nextIdx = 0;
        if (hadRun) {
          if (prevPhase === 'path' || prevPhase === 'send') {
            const zIdx = frames.findIndex(f => f.phase === 'zero'), rIdx = frames.findIndex(f => f.phase === 'reach');
            nextIdx = Math.min(Math.max(prevStep, zIdx), rIdx);
          } else {
            const pIdx = frames.findIndex(f => f.phase === prevPhase);
            if (pIdx >= 0) nextIdx = pIdx;
          }
        }
        goStep(nextIdx);
      }
      else refresh();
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
      const colors = { pixel: color('--muted'), S: color('--orange'), T: color('--neg'), cut: color('--bad'), path: color('--ok') };
      scene.background = color('--surface-2');
      function addLabel(text, position, cls) { const el = h('span', { class: `gc3d-label ${cls || ''}` }, text); overlay.append(el); labels.push({ el, position }); }
      const obj = objectSide(), showSides = ['reach', 'cut', 'image'].includes(frame.phase);
      for (let i = 0; i < 9; i++) {
        const seed = seeds.flat()[i];
        const c = showSides ? colors[obj[i] ? 'S' : 'T'] : seed && !['nodes', 'neighbors'].includes(frame.phase) ? colors[seed === 'O' ? 'S' : 'T'] : (i === selected ? color('--orange') : color('--faint'));
        const mesh = frame.phase === 'image' ? new three.Mesh(new three.BoxGeometry(1.8, .12, 1.8), new three.MeshStandardMaterial({ color: c, roughness: .7 })) : new three.Mesh(new three.SphereGeometry(i === selected ? .28 : .23, 24, 16), new three.MeshStandardMaterial({ color: c, roughness: .55 }));
        mesh.position.copy(point(i)); mesh.userData.node = i; group.add(mesh); picks.push(mesh);
        addLabel(`${image.flat()[i]}${frame.phase === 'image' ? obj[i] ? ' · 물체' : ' · 배경' : !['nodes', 'neighbors'].includes(frame.phase) && seed ? ' · ' + seed : ''}`, point(i).add(V(0, .46, 0)), i === selected ? 'gc3d-label-selected' : '');
      }
      for (const [name, pos] of ['nodes', 'neighbors', 'image'].includes(frame.phase) ? [] : [['S', S], ['T', T]]) {
        const mesh = new three.Mesh(new three.SphereGeometry(.37, 24, 16), new three.MeshStandardMaterial({ color: colors[name], roughness: .5 })); mesh.position.copy(pos); group.add(mesh);
        addLabel(`${name} · ${name === 'S' ? '물체' : '배경'}`, pos.clone().add(V(0, .62, 0)), `gc3d-label-${name}`);
      }
      const grid = new three.GridHelper(5.4, 2, color('--rule'), color('--rule')); grid.position.y = -.32; group.add(grid);
      for (const e of edges) {
        if (frame.phase === 'nodes' || frame.phase === 'image') continue;
        if (frame.phase === 'neighbors' && e.kind !== 'pixel') continue;
        if (frame.phase === 'seeds' && e.kind !== 'pixel' && !seeds.flat()[e.p]) continue;
        const local = e.p === selected || (e.kind === 'pixel' && e.q === selected), active = e.id === edgeId;
        const direction = pathDirection(e), onPath = direction !== 0;
        if (!['neighbors', 'seeds'].includes(frame.phase) && ((filter === 'focus' && !local) || (filter === 'pixel' && e.kind !== 'pixel') || (filter === 'S' && e.kind !== 'S') || (filter === 'T' && e.kind !== 'T') || (filter === 'path' && !onPath) || (filter === 'cut' && !e.isCut))) continue;
        const p = point(e.p), curve = e.kind === 'pixel' ? new three.LineCurve3(p, point(e.q)) : e.kind === 'S' ? new three.QuadraticBezierCurve3(S, V(p.x - 1.5, 2.7, p.z - .8), p) : new three.QuadraticBezierCurve3(p, V(p.x + 1.5, -2.7, p.z + .8), T);
        const isCut = cut && e.isCut;
        const col = isCut ? colors.cut : onPath ? colors.path : colors[e.kind], opacity = e.weight === 0 ? .45 : 1;
        const radius = onPath ? .075 : active ? .065 : e.kind === 'pixel' ? .035 : .025;
        if (isCut || e.weight === 0) {
          const segments = isCut ? 10 : 16;
          for (let k = 0; k < segments; k += 2) {
            const start = curve.getPoint(k / segments), end = curve.getPoint((k + .65) / segments);
            const line = new three.Mesh(new three.TubeGeometry(new three.LineCurve3(start, end), 1, radius, 6, false), new three.MeshBasicMaterial({ color: col, transparent: true, opacity })); line.userData.edge = e.id; group.add(line); picks.push(line);
          }
        } else {
          const mesh = new three.Mesh(new three.TubeGeometry(curve, e.kind === 'pixel' ? 1 : 28, radius, 8, false), new three.MeshBasicMaterial({ color: col })); mesh.userData.edge = e.id; group.add(mesh); picks.push(mesh);
        }
        if (onPath) {
          const t = direction > 0 ? .74 : .26, tangent = curve.getTangent(t).multiplyScalar(direction).normalize();
          const arrow = new three.Mesh(new three.ConeGeometry(.16, .36, 12), new three.MeshBasicMaterial({ color: colors.path }));
          arrow.position.copy(curve.getPoint(t)); arrow.quaternion.setFromUnitVectors(V(0, 1, 0), tangent); group.add(arrow);
        }
        const labelPoint = curve.getPoint(.5).add(V(0, .12, 0));
        const [a, b] = arc(e), text = frame.f && !cut ? `${fmt(Math.abs(frame.f[a][b]))}/${fmt(e.weight)}` : fmt(e.weight);
        const showValue = frame.phase === 'seeds' ? e.kind !== 'pixel' : frame.phase === 'neighbors' ? false : allValues || onPath || active || (e.kind !== 'pixel' && local);
        if (showValue) addLabel(`${isCut ? '× ' : ''}${text}`, labelPoint, `${isCut ? 'gc3d-label-cut' : 'gc3d-label-' + e.kind}${active ? ' gc3d-label-selected' : ''}`);
        else if (isCut) addLabel('×', labelPoint, 'gc3d-label-cut');
      }
      render();
    }
    const dispose = () => {
      stop(); stopped = true; resize?.disconnect(); removal?.disconnect(); controls?.dispose();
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
  return { mount, execution };
})();
if (typeof module !== 'undefined') module.exports = GraphCut3D;
