// SURF in 3D: animated scenes (Three.js) that replay how SURF works, step by step.
// Each scene has a timeline t ∈ [0, 1] split into "beats"; play/pause, scrub, jump between beats, orbit the camera.
// Pure helpers are exported for tests; mount() needs the browser (UI, CV, SurfWalk globals).
const SurfAnim = (() => {
  const SW = typeof SurfWalk !== 'undefined' ? SurfWalk : require('./surfwalk.js');
  const clamp01 = v => Math.max(0, Math.min(1, v));
  const ease = v => { v = clamp01(v); return v * v * (3 - 2 * v); };
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---- scene 1: continuous Gaussian 2nd derivative → 9×9 box filter ----
  const BOX_BEATS = [0, 0.22, 0.47, 0.72];
  const REF = { yy: Math.abs(SW.gauss2('yy', 0, 0)), xx: Math.abs(SW.gauss2('xx', 0, 0)), xy: SW.gauss2('xy', 1.2, 1.2) };
  // height of the morphing surface at continuous (x, y) ∈ [−4.5, 4.5]², in "weight units" (box weights at t = 1)
  function boxHeight(kind, x, y, t) {
    const A = kind === 'xy' ? 1 : 2, cx = Math.max(-4, Math.min(4, Math.round(x))), cy = Math.max(-4, Math.min(4, Math.round(y)));
    const cont = SW.gauss2(kind, x, y) / REF[kind] * A, samp = SW.gauss2(kind, cx, cy) / REF[kind] * A;
    const sign1 = SW.boxWeight(kind, cx, cy, -1), box = SW.boxWeight(kind, cx, cy, -2);
    if (t < BOX_BEATS[1]) return ease(t / 0.2) * cont;
    if (t < BOX_BEATS[2]) return lerp(cont, samp, ease((t - BOX_BEATS[1]) / 0.2));
    if (t < BOX_BEATS[3]) return lerp(samp, sign1, ease((t - BOX_BEATS[2]) / 0.2));
    return lerp(sign1, box, ease((t - BOX_BEATS[3]) / 0.2));
  }
  // weight sum of the 9×9 stage shown at time t (only meaningful once the cells are constant)
  function boxSumAt(kind, t) { let s = 0; for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) s += boxHeight(kind, x, y, t); return s; }

  // ---- scene 2: integral image columns ----
  const INT_BEATS = [0, 0.15, 0.6, 0.82];
  const INT_RECT = [2, 1, 5, 4];
  function integralModel() {
    let s = 11; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const f = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => Math.floor(r() * 10)));
    const ii = SW.integral(f), [y0, x0, y1, x1] = INT_RECT, at = (y, x) => (y < 0 || x < 0 ? 0 : ii[y + 1][x + 1]);
    const D = at(y1, x1), B = at(y0 - 1, x1), C = at(y1, x0 - 1), A = at(y0 - 1, x0 - 1);
    let direct = 0; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) direct += f[y][x];
    return { f, ii, D, B, C, A, direct, corners: { D: [y1, x1], B: [y0 - 1, x1], C: [y1, x0 - 1], A: [y0 - 1, x0 - 1] } };
  }
  // 0 → shows f(y,x); 1 → shows ii(y,x). Cells turn into their running sum in raster order.
  function integralMix(k, t) {
    if (t < INT_BEATS[1]) return 0;
    const p = (t - INT_BEATS[1]) / (INT_BEATS[2] - INT_BEATS[1]) * 64;
    return clamp01(p - k);
  }

  // ---- scene 3: filter sizes ----
  const SCALE_L = [9, 15, 21, 27, 39, 51];
  // fractional index into SCALE_L at time t (holds a moment on each size)
  function scaleIndex(t) { const u = clamp01(t) * (SCALE_L.length - 1); const i = Math.min(SCALE_L.length - 2, Math.floor(u)); const f = u - i; return i + ease(Math.min(1, Math.max(0, (f - 0.35) / 0.5))); }

  // ---- scene 4: orientation window angle ----
  const ORI_BEATS = [0, 0.12, 0.85];
  const oriPhi = t => (t < ORI_BEATS[1] ? 0 : clamp01((t - ORI_BEATS[1]) / (ORI_BEATS[2] - ORI_BEATS[1])) * 360);

  // ---- scene 5: descriptor ----
  const DESC_BEATS = [0, 0.18, 0.4, 0.72];

  const SCENES = [
    { id: 'box', name: '곡면 → 박스', dur: 16000, beats: BOX_BEATS },
    { id: 'integral', name: '적분 영상', dur: 16000, beats: INT_BEATS },
    { id: 'scale', name: '스케일 공간', dur: 15000, beats: [0, 0.2, 0.4, 0.6, 0.8, 1] },
    { id: 'orient', name: '방향 창', dur: 12000, beats: ORI_BEATS },
    { id: 'desc', name: '64차원 기술자', dur: 13000, beats: DESC_BEATS },
  ];
  // the finished state of beat i (scale: exactly the i-th filter size)
  const beatTarget = (scene, i) => (scene.id === 'scale' ? i / (SCALE_L.length - 1) : i + 1 < scene.beats.length ? scene.beats[i + 1] - 0.005 : 1);
  const beatAt = (scene, t) => { let b = 0; scene.beats.forEach((s, i) => { if (t >= s - 1e-9) b = i; }); return b; };

  function mount() {
    const { h } = UI;
    let THREE, scene, camera, renderer, controls, group, resize, removal, themeObserver, raf = 0, stopped = false, last = 0;
    let building = false, si = 0, t = 0, playing = false, speed = 1, chain = true, kind = 'yy';
    let labels = [], dyn = {};
    const INT = integralModel();
    const stage = h('div', { class: 'sift3d-stage surfanim-stage' });
    const overlay = h('div', { class: 'sift3d-overlay', 'aria-hidden': 'true' });
    const loading = h('p', { class: 'sift3d-loading', role: 'status' }, '입체 화면을 준비하고 있습니다.');
    stage.append(overlay, loading);
    const title = h('h3'), note = h('p'), formula = h('div', { class: 'sift3d-formula mono' }), values = h('dl', { class: 'sift3d-values' }), detail = h('p', { class: 'note', 'aria-live': 'polite' });
    const caption = h('p', { class: 'sift3d-caption' });
    const playBtn = h('button', { class: 'btn primary surfanim-play', type: 'button', onclick: () => toggle() }, '▶ 재생');
    const prog = h('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': '장면 진행', oninput: e => { pause(); t = +e.target.value / 1000; update(); } });
    const beatBox = h('div', { class: 'surfanim-beats', role: 'group', 'aria-label': '장면 안의 단계' });
    const speedSeg = UI.segmented([[0.5, '0.5×'], [1, '1×'], [2, '2×']], 1, v => { speed = v; }, '재생 속도');
    const chainBox = h('input', { type: 'checkbox', id: 'surfanim-chain', checked: true }); chainBox.addEventListener('change', () => { chain = chainBox.checked; });
    const kindSeg = UI.segmented([['yy', 'Dyy'], ['xy', 'Dxy']], 'yy', v => { kind = v; build(); }, '마스크');
    const kindWrap = h('span', { class: 'ctl' }, h('span', {}, '마스크'), kindSeg);
    const count = h('output', { class: 'mono', 'aria-live': 'polite' });
    const prev = h('button', { class: 'btn', type: 'button', onclick: () => goScene(si - 1) }, '이전 장면');
    const next = h('button', { class: 'btn primary', type: 'button', onclick: () => goScene(si + 1) }, '다음 장면');
    const tabs = SCENES.map((s, n) => h('button', { class: 'sift3d-tab', type: 'button', 'aria-pressed': String(n === 0), onclick: () => goScene(n) }, h('span', {}, String(n + 1)), s.name));
    const panel = h('section', { class: 'card sift3d surfanim', 'aria-label': 'SURF를 입체 애니메이션으로 따라가기' },
      h('div', { class: 'sift3d-heading' }, h('div', {}, h('h2', {}, 'SURF를 입체 애니메이션으로 따라가기'), h('p', {}, '재생을 누르면 장면이 움직이고, 막대를 끌거나 단계 버튼을 눌러 원하는 순간에 멈출 수 있습니다. 화면을 드래그하면 돌려 볼 수 있습니다.')), h('span', { class: 'pill' }, 'Three.js')),
      h('nav', { class: 'sift3d-tabs', 'aria-label': 'SURF 장면 선택' }, tabs),
      h('div', { class: 'sift3d-layout' },
        h('div', { class: 'sift3d-visual' }, stage,
          h('div', { class: 'surfanim-player' }, playBtn, prog, speedSeg),
          beatBox,
          h('div', { class: 'sift3d-camera controls' }, kindWrap,
            h('button', { class: 'btn', type: 'button', onclick: () => setCamera(false) }, '입체로 보기'),
            h('button', { class: 'btn', type: 'button', onclick: () => setCamera(true) }, '위에서 보기'),
            h('span', { class: 'ctl' }, chainBox, h('label', { for: 'surfanim-chain' }, '끝나면 다음 장면')),
            h('span', { class: 'caption' }, '드래그로 회전 · 휠로 확대')), caption),
        h('div', { class: 'sift3d-explain' }, title, note, formula, values, detail)),
      h('div', { class: 'sift3d-navigation' }, prev, count, next),
      h('p', { class: 'sift3d-footnote' }, '높이와 색은 실제로 계산한 값입니다. 주황은 양수(+), 파랑은 음수(−)입니다. 바닥 평면이 영상이고, 영상 좌표의 y(아래 방향)는 화면 앞쪽 방향입니다.'));

    const stat = rows => values.replaceChildren(...rows.flatMap(([a, b]) => [h('dt', {}, a), h('dd', { class: 'mono' }, b)]));
    const f2 = (v, d = 2) => (Math.abs(v) < 5e-10 ? '0' : (v < 0 ? '−' : '') + Math.abs(v).toFixed(d));

    // ---------- explanations ----------
    function explain() {
      const sc = SCENES[si], b = beatAt(sc, t);
      beatBox.querySelectorAll('button').forEach((btn, i) => btn.setAttribute('aria-pressed', String(i === b)));
      if (sc.id === 'box') {
        const isD = kind !== 'xy', S = boxSumAt(kind, t);
        const T = [
          ['① 연속 함수가 솟아오른다', `σ=1.2인 G${kind}를 높이로 그린 곡면입니다. ${isD ? '가운데 골(음수)과 양옆 둔덕(양수) 세 띠가 보입니다. 골과 둔덕의 경계는 |y| = σ입니다.' : '네 사분면이 번갈아 솟고 꺼집니다. 두 축 위는 높이가 정확히 0입니다.'}`, isD ? 'Gyy = (y²/σ⁴ − 1/σ²)·G(x,y)\n∬ Gyy dx dy = 0' : 'Gxy = (x·y/σ⁴)·G(x,y)'],
          ['② 9×9 칸마다 한 값으로 (샘플링)', '곡면이 칸마다 평평한 계단으로 바뀝니다. 각 칸의 높이는 칸 중심 정수 좌표의 값입니다. 아직 칸마다 높이가 다 달라서, 이대로면 칸 81개를 하나씩 곱해야 합니다.', '샘플 → 81개의 서로 다른 실수\n비용 ∝ L² (L = 마스크 크기)'],
          ['③ 같은 부호끼리 묶어 상수 상자로', isD ? '양수 칸은 +1, 음수 칸은 −1로 평평하게 깎습니다. 바깥 |x|≥3 열은 0으로 버리고, 세 띠를 3줄씩 같은 길이로 맞춥니다. 그런데 양수 부피(30)가 음수 부피(15)의 두 배라 균형이 깨집니다.' : '네 덩어리를 3×3 상자 ±1로 만들고, 가운데 십자와 테두리는 0입니다. 대칭이라 이미 합이 0입니다.', isD ? '양수 30칸 × (+1) = +30\n음수 15칸 × (−1) = −15\n합 = +15  → 평탄한 곳에서도 반응' : '+9 − 9 − 9 + 9 = 0'],
          ['④ 가운데를 −2로 깊게 판다', isD ? '가운데 상자만 두 배 깊이로 내려가 음수 부피가 30이 됩니다. 이제 양수와 음수 부피가 같아서 합이 0입니다. 연속 곡면의 적분이 0인 것과 같은 성질입니다.' : 'Dxy는 ±1 그대로가 최종 마스크입니다. 대신 det(H)에서 0.9를 곱해 크기를 보정합니다.', isD ? '30·(+1) + 15·w = 0  ⇒  w = −2' : 'det ≈ Dxx·Dyy − (0.9·Dxy)²\n0.9 = (1/√3)·(√90/√36)'],
        ][b];
        title.textContent = T[0]; note.textContent = T[1]; formula.textContent = T[2];
        stat([['마스크', `D${kind} 9×9 (σ=1.2)`], ['지금 보이는 칸 높이의 합', b >= 2 ? f2(S, 1) : '—'], ['가운데 칸 높이', f2(boxHeight(kind, 0, 0, t), 2)]]);
        detail.innerHTML = b === 3 ? (isD ? '<b>−2는 넓이의 비(30:15)에서 나온 설계값</b>입니다. 상자 안 값이 상수라서 다음 장면의 적분 영상으로 상자 하나를 네 번 조회해 더할 수 있습니다.' : 'Dxy 상자의 크기(노름 6)가 Dyy(노름 √90)보다 작게 근사되어 0.9로 맞춥니다.') : '바닥 격자 한 칸이 영상의 화소 하나입니다. 막대를 끌어 원하는 단계에서 멈춰 보세요.';
        caption.textContent = '곡면 높이 = 마스크 가중치. 주황 +, 파랑 −.';
      } else if (sc.id === 'integral') {
        const k = Math.min(63, Math.max(0, Math.floor((t - INT_BEATS[1]) / (INT_BEATS[2] - INT_BEATS[1]) * 64))), y = k >> 3, x = k & 7;
        const T = [
          ['① 영상의 밝기를 기둥으로', '8×8 영상 f의 화소 값(0~9)을 기둥 높이로 세웠습니다. 표시한 상자(행 2–5, 열 1–4) 안의 합을 구하려고 합니다.', 'f(y, x) = 화소 밝기'],
          ['② 왼쪽 위부터 누적합으로 쌓기', '래스터 순서로 지나가며 각 기둥을 ii(y,x) = 왼쪽 위 직사각형 전체의 합으로 바꿉니다. 오른쪽 아래로 갈수록 기둥이 높아집니다. 이 표는 영상 한 장당 한 번만 만듭니다.', `ii(y,x) = f(y,x) + ii(y−1,x) + ii(y,x−1) − ii(y−1,x−1)\n지금: (${y}, ${x}) → ii = ${INT.ii[y + 1][x + 1]}`],
          ['③ 상자 합에는 기둥 네 개만 필요', '상자 오른쪽 아래 D에서 위쪽 B와 왼쪽 C를 빼고, 두 번 빠진 A를 더합니다. 나머지 기둥은 보지 않습니다.', `합 = D − B − C + A\n   = ${INT.D} − ${INT.B} − ${INT.C} + ${INT.A}`],
          ['④ 크기와 상관없이 조회 네 번', `결과 ${INT.D - INT.B - INT.C + INT.A}은 16칸을 직접 더한 값(${INT.direct})과 같습니다. 상자가 99×99여도 조회는 네 번입니다. 그래서 SURF는 마스크를 키워도 계산량이 같습니다.`, `D − B − C + A = ${INT.D - INT.B - INT.C + INT.A}\n9×9 Dyy = 큰 상자 − 3×가운데 상자 → 조회 8번`],
        ][b];
        title.textContent = T[0]; note.textContent = T[1]; formula.textContent = T[2];
        stat([['D, B, C, A', `${INT.D}, ${INT.B}, ${INT.C}, ${INT.A}`], ['직접 더하기', `16칸, 덧셈 15번 = ${INT.direct}`], ['적분 영상', '조회 4번, 덧셈·뺄셈 3번']]);
        detail.innerHTML = '③부터는 필요한 네 기둥만 굵게 남깁니다. 초록 기둥(D, A)은 더하고 빨간 기둥(B, C)은 뺍니다. 기둥 높이는 ii 값입니다.';
        caption.textContent = b < 1 ? '기둥 높이 = 화소 값 f' : '기둥 높이 = 누적합 ii';
      } else if (sc.id === 'scale') {
        const u = scaleIndex(t), i = Math.round(u), L = SCALE_L[i], l = L / 3, d = dyn.scale;
        const best = d ? d.at[i].indexOf(Math.max(...d.at[i])) : 0;
        title.textContent = `영상은 그대로, 마스크를 ${L}×${L}로 키운다`;
        note.textContent = 'SIFT는 영상을 줄이지만 SURF는 영상을 그대로 두고 상자 마스크를 키웁니다. 바닥은 크기가 다른 블롭 A·B·C·D이고, 위의 곡면은 각 위치의 det(H) 응답입니다. 마스크가 블롭 크기와 맞을 때 그 블롭 위에 봉우리가 가장 높이 솟습니다.';
        formula.textContent = `L = 3l,  σ = 1.2 × L / 9 = ${(1.2 * L / 9).toFixed(1)}\n옥타브 1: 9, 15, 21, 27 (+6)\n옥타브 2: 15, 27, 39, 51 (+12)\n응답은 L²으로 나눠 크기별로 공정하게 비교`;
        stat([['마스크', `${L}×${L} (l=${l}, 폭 ${2 * l - 1})`], ['가장 강한 블롭', d ? `${SW.BLOBS[best].name} (σ=${SW.BLOBS[best].s})` : '—'], ['비용', '크기와 무관 (적분 영상)']]);
        detail.innerHTML = '세 띠의 길이가 같고 중심 화소가 있으려면 띠마다 2화소씩, 모두 <b>6</b>씩 커져야 합니다. 바닥 위의 색 상자가 지금 크기의 D<sub>yy</sub> 마스크입니다.';
        caption.textContent = '곡면 높이 = det(H) 응답 (L² 정규화)';
      } else if (sc.id === 'orient') {
        const d = dyn.orient, phi = d && beatAt(SCENES[3], t) >= 2 ? d.best.phi : oriPhi(t), cur = d ? SW.windowSum(d.pts, phi) : null;
        const T = [
          ['① 하르 응답을 (dx, dy) 평면에 찍는다', '특징점 주변 반지름 6s 안에서 s 간격으로 크기 4s 하르 웨이블릿 응답을 구하고, σ=2s 가우시안으로 가중해 점으로 찍었습니다. 에지 방향 쪽으로 점이 몰려 있습니다.', 'dx = 오른쪽 상자 − 왼쪽 상자\ndy = 아래 상자 − 위 상자'],
          ['② 60° 창을 한 바퀴 돌린다', '부채꼴 창 안에 들어온 점들의 벡터를 더합니다(파란 화살표). 창 가장자리를 따라 세워지는 벽의 높이가 그 각도에서의 합 벡터 길이입니다.', `창 φ = ${Math.round(phi)}°\n합 = Σ_{창 안} (dx, dy)`],
          ['③ 가장 긴 합 벡터가 방향', `벽이 가장 높았던 곳, 즉 합 벡터가 가장 긴 방향(주황 화살표)이 특징점의 방향입니다. 다음 장면의 기술자 창을 이 방향으로 돌려서 회전 불변을 얻습니다.`, '방향 = argmax_φ ‖ Σ_{창 φ} (dx, dy) ‖'],
        ][b];
        title.textContent = T[0]; note.textContent = T[1]; formula.textContent = T[2];
        stat([['창 φ', `${Math.round(phi)}°, 점 ${cur ? cur.n : 0}개`], ['찾은 방향', d ? `${d.best.ang.toFixed(1)}°` : '—'], ['실제 에지 방향', '35°']]);
        detail.innerHTML = '창 폭을 π/3(60°)로 넓게 잡아 잡음에 흔들리지 않습니다. 회전 불변이 필요 없으면 이 단계를 생략한 <b>U-SURF</b>를 씁니다.';
        caption.textContent = '바닥 = (dx, dy) 평면, 벽 높이 = 창 안 합 벡터의 길이';
      } else {
        const T = [
          ['① 방향에 맞춘 20s × 20s 창', '특징점 방향으로 돌린 정사각형 창을 4×4 부분 영역으로 나눕니다. 각 영역은 5s × 5s입니다.', '창 = 20s × 20s → 4 × 4 영역'],
          ['② 영역마다 5×5개 하르 응답', '영역마다 25개 지점에서 크기 2s 하르 응답 dx, dy를 구하고, 창 중심 기준 σ=3.3s 가우시안으로 가중합니다.', '지점 수 = 16 영역 × 25 = 400'],
          ['③ 영역마다 막대 4개', '각 영역에서 Σdx, Σdy, Σ|dx|, Σ|dy| 네 값을 막대로 세웁니다. 균일한 영역은 낮고, 에지·블롭이 지나가는 영역은 높습니다. 음수 값은 바닥 아래로 내려갑니다.', 'v = ( Σdx, Σdy, Σ|dx|, Σ|dy| )'],
          ['④ 한 줄로 이어 64차원', '16개 영역의 네 값을 차례로 이어 붙이면 64차원 벡터가 됩니다. 마지막에 길이 1로 정규화하므로 대비가 달라도 같은 벡터가 됩니다.', '기술자 = [v₁, v₂, …, v₁₆] ∈ ℝ⁶⁴\n‖기술자‖ = 1'],
        ][b];
        title.textContent = T[0]; note.textContent = T[1]; formula.textContent = T[2];
        stat([['막대 색', '주황 Σdx · 파랑 Σdy · 초록 Σ|dx| · 빨강 Σ|dy|'], ['차원', '4 × 4 × 4 = 64']]);
        detail.innerHTML = '부호 합과 절댓값 합을 같이 적어야 “줄무늬(Σdx≈0, Σ|dx| 큼)”와 “점점 밝아짐(둘 다 큼)”이 구별됩니다.';
        caption.textContent = '바닥 = 영상 패치, 막대 = 정규화한 기술자 값';
      }
      kindWrap.hidden = sc.id !== 'box';
      prog.value = Math.round(t * 1000);
    }

    // ---------- three.js helpers ----------
    const color = tok => new THREE.Color(UI.tok(tok));
    function label(text, pos, cls = '') { const el = h('span', { class: `sift3d-label ${cls}` }, text); overlay.append(el); const L = { el, pos: new THREE.Vector3(...pos) }; labels.push(L); return L; }
    function clearScene() {
      if (group) { scene.remove(group); group.traverse(o => { o.geometry?.dispose(); const m = Array.isArray(o.material) ? o.material : [o.material]; m.forEach(x => { x?.map?.dispose(); x?.dispose(); }); }); }
      group = new THREE.Group(); scene.add(group); overlay.replaceChildren(); labels = []; dyn = {};
    }
    function grayTexture(img, scale = 1) {
      const H = img.length, W = img[0].length, c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d'), d = x.createImageData(W, H);
      for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) { const g = Math.max(0, Math.min(255, Math.round(img[y][i] * scale))), k = (y * W + i) * 4; d.data[k] = d.data[k + 1] = d.data[k + 2] = g; d.data[k + 3] = 255; }
      x.putImageData(d, 0, 0); const tex = new THREE.CanvasTexture(c); tex.magFilter = THREE.NearestFilter; tex.colorSpace = THREE.SRGBColorSpace; return tex;
    }
    function signedColor(v, vmax, out) { const base = color('--cell-bg'), tgt = color(v >= 0 ? '--pos' : '--neg'); out.copy(base).lerp(tgt, Math.min(1, Math.abs(v) / vmax) ** 0.8); return out; }
    function lineLoop(points, tok, opacity = 1) { const g = new THREE.BufferGeometry().setFromPoints(points.map(p => new THREE.Vector3(...p))); return new THREE.LineLoop(g, new THREE.LineBasicMaterial({ color: color(tok), transparent: opacity < 1, opacity })); }
    function arrow(from, dir, len, tok) { const a = new THREE.ArrowHelper(new THREE.Vector3(...dir).normalize(), new THREE.Vector3(...from), Math.max(0.01, len), color(tok), Math.min(0.6, len * 0.3 + 0.05), 0.3); return a; }

    // ---------- scene builders ----------
    function buildBox() {
      const N = 9 * 12, geo = new THREE.PlaneGeometry(9, 9, N, N); geo.rotateX(-Math.PI / 2);
      const cols = new Float32Array(geo.attributes.position.count * 3); geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); group.add(mesh);
      const grid = new THREE.GridHelper(9, 9, color('--faint'), color('--rule')); grid.position.y = -2.4; group.add(grid);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ color: color('--surface-2'), transparent: true, opacity: 0.5, side: THREE.DoubleSide })); floor.rotateX(-Math.PI / 2); floor.position.y = -2.41; group.add(floor);
      const zero = lineLoop([[-4.5, 0, -4.5], [4.5, 0, -4.5], [4.5, 0, 4.5], [-4.5, 0, 4.5]], '--ink', 0.5); group.add(zero);
      label('높이 0', [5.1, 0, -4.5]); label('x →', [4.9, -2.4, 0]); label('y ↓', [0, -2.4, 5.1]);
      const lc = label('', [0, 0, 0], 'center'), lp = label('', [0, 0, 0]);
      const tmp = new THREE.Color(), pos = geo.attributes.position, Z = 0.9;
      dyn.box = tt => {
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getZ(i), v = boxHeight(kind, x, y, tt);
          pos.setY(i, v * Z); signedColor(v, 2, tmp); cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
        }
        pos.needsUpdate = true; geo.attributes.color.needsUpdate = true; geo.computeVertexNormals();
        const isD = kind !== 'xy', cv = boxHeight(kind, isD ? 0 : -2, isD ? 0 : -2, tt);
        lc.pos.set(isD ? 0 : -2, cv * Z + (cv < 0 ? -0.35 : 0.35), isD ? 0 : -2); lc.el.textContent = (isD ? '가운데 ' : '왼쪽 위 ') + f2(cv, 2);
        const pv = boxHeight(kind, isD ? 0 : 2, isD ? -3 : 2, tt); lp.pos.set(isD ? 0 : 2, pv * Z + 0.35, isD ? -3 : 2); lp.el.textContent = (isD ? '위 띠 ' : '오른쪽 아래 ') + f2(pv, 2);
      };
    }
    function buildIntegral() {
      const S = 1, n = 64, fH = 0.3, iiH = 0.022;
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.82, 1, 0.82), new THREE.MeshLambertMaterial(), n); group.add(mesh);
      const grid = new THREE.GridHelper(8, 8, color('--faint'), color('--rule')); group.add(grid);
      const [y0, x0, y1, x1] = INT_RECT, cxw = x => (x - 3.5) * S, czw = y => (y - 3.5) * S;
      const area = new THREE.Mesh(new THREE.PlaneGeometry((x1 - x0 + 1) * S, (y1 - y0 + 1) * S), new THREE.MeshBasicMaterial({ color: color('--hl'), transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
      area.rotateX(-Math.PI / 2); area.position.set((cxw(x0) + cxw(x1)) / 2, 0.01, (czw(y0) + czw(y1)) / 2); group.add(area);
      const outline = lineLoop([[cxw(x0) - .5, .02, czw(y0) - .5], [cxw(x1) + .5, .02, czw(y0) - .5], [cxw(x1) + .5, .02, czw(y1) + .5], [cxw(x0) - .5, .02, czw(y1) + .5]], '--ink'); group.add(outline);
      const cornerOf = {}; Object.entries(INT.corners).forEach(([k, [y, x]]) => { if (y >= 0 && x >= 0) cornerOf[y * 8 + x] = k; });
      const cl = Object.entries(INT.corners).filter(([, [y, x]]) => y >= 0 && x >= 0).map(([k, [y, x]]) => ({ k, y, x, L: label(k, [0, 0, 0], 'center') }));
      const cur = label('', [0, 0, 0]);
      label('x →', [4.6, 0, -4.2]); label('y ↓', [-4.4, 0, 4.6]);
      const m = new THREE.Matrix4(), c = new THREE.Color(), base = color('--leaf'), fcol = color('--faint'), iic = color('--neg'), good = color('--ok'), bad = color('--bad'), dim = color('--rule');
      dyn.integral = tt => {
        const b = beatAt(SCENES[1], tt), showCorners = b >= 2;
        for (let k = 0; k < n; k++) {
          const y = k >> 3, x = k & 7, mix = integralMix(k, tt), grow = tt < INT_BEATS[1] ? ease(tt / 0.12) : 1;
          const hgt = Math.max(0.02, lerp(INT.f[y][x] * fH, INT.ii[y + 1][x + 1] * iiH, ease(mix)) * grow);
          const thin = showCorners && !cornerOf[k] ? 0.14 : 1; m.makeScale(thin, hgt, thin); m.setPosition(cxw(x), hgt / 2, czw(y)); mesh.setMatrixAt(k, m);
          if (showCorners) { const lab = cornerOf[k]; c.copy(lab ? (lab === 'D' || lab === 'A' ? good : bad) : dim); }
          else c.copy(fcol).lerp(base, 0.4).lerp(iic, ease(mix) * 0.8);
          mesh.setColorAt(k, c);
        }
        mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        cl.forEach(({ k, y, x, L }) => { L.el.hidden = !showCorners; L.pos.set(cxw(x), INT.ii[y + 1][x + 1] * iiH + 0.45, czw(y)); L.el.textContent = `${k} = ${INT.ii[y + 1][x + 1]}`; L.hidden = !showCorners; });
        const k = Math.floor((tt - INT_BEATS[1]) / (INT_BEATS[2] - INT_BEATS[1]) * 64);
        if (b === 1 && k >= 0 && k < 64) { const y = k >> 3, x = k & 7; cur.hidden = false; cur.pos.set(cxw(x), INT.ii[y + 1][x + 1] * iiH * ease(integralMix(k, tt)) + 0.5, czw(y)); cur.el.textContent = `ii(${y},${x})`; }
        else cur.hidden = true;
        if (b >= 3) { cur.hidden = false; cur.pos.set(cxw(x1) + 2, 6.5, czw(y0)); cur.el.textContent = `${INT.D} − ${INT.B} − ${INT.C} + ${INT.A} = ${INT.D - INT.B - INT.C + INT.A}`; }
      };
    }
    function buildScale() {
      const img = SW.blobImage(), H = img.length, W = img[0].length, ii = CV.integral(img), U = 0.05;
      const maps = SCALE_L.map(L => CV.surfDet(ii, L, H, W)), at = maps.map(mp => SW.BLOBS.map(b => mp[b.y][b.x])), mx = Math.max(...at.flat());
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(W * U, H * U), new THREE.MeshBasicMaterial({ map: grayTexture(img, 255) })); ground.rotateX(-Math.PI / 2); group.add(ground);
      const step = 2, gw = Math.floor(W / step), gh = Math.floor(H / step), geo = new THREE.PlaneGeometry(W * U, H * U, gw - 1, gh - 1); geo.rotateX(-Math.PI / 2);
      const cols = new Float32Array(geo.attributes.position.count * 3); geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      const surf = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.88 })); surf.position.y = 0.05; group.add(surf);
      const fp = new THREE.Group(); group.add(fp);
      const slab = tok => new THREE.Mesh(new THREE.BoxGeometry(1, 0.06, 1), new THREE.MeshBasicMaterial({ color: color(tok), transparent: true, opacity: 0.55 }));
      const parts = [slab('--pos'), slab('--neg'), slab('--pos')]; parts.forEach(p => fp.add(p));
      const frame = lineLoop([[-.5, .04, -.5], [.5, .04, -.5], [.5, .04, .5], [-.5, .04, .5]], '--ink'); fp.add(frame);
      SW.BLOBS.forEach(b => label(b.name, [(b.x - W / 2) * U, 0, (b.y - H / 2) * U - 1.2]));
      const lL = label('', [0, 0, 0], 'center');
      dyn.scale = { at };
      const pos = geo.attributes.position, tmp = new THREE.Color(), base = color('--cell-bg'), hot = color('--orange'), cool = color('--neg');
      dyn.scaleUpdate = tt => {
        const u = scaleIndex(tt), i0 = Math.floor(u), i1 = Math.min(SCALE_L.length - 1, i0 + 1), fr = u - i0, A = maps[i0], B = maps[i1];
        for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
          const y = Math.min(H - 1, j * step), x = Math.min(W - 1, i * step), v = lerp(A[y][x], B[y][x], fr) / mx, k = j * gw + i;
          pos.setY(k, Math.max(-0.4, v) * 3.2); tmp.copy(base).lerp(v >= 0 ? hot : cool, Math.min(1, Math.abs(v) * 1.4) ** 0.7); cols[k * 3] = tmp.r; cols[k * 3 + 1] = tmp.g; cols[k * 3 + 2] = tmp.b;
        }
        pos.needsUpdate = true; geo.attributes.color.needsUpdate = true; geo.computeVertexNormals();
        const L = lerp(SCALE_L[i0], SCALE_L[i1], fr), l = L / 3, ir = Math.round(u), best = at[ir].indexOf(Math.max(...at[ir])), bb = SW.BLOBS[best];
        fp.position.set((bb.x - W / 2) * U, 0.03, (bb.y - H / 2) * U);
        const w = (2 * l - 1) * U, lob = l * U;
        parts[0].scale.set(w, 1, lob); parts[0].position.set(0, 0, -lob);
        parts[1].scale.set(w, 1, lob); parts[1].position.set(0, 0, 0);
        parts[2].scale.set(w, 1, lob); parts[2].position.set(0, 0, lob);
        frame.scale.set(L * U, 1, L * U);
        lL.pos.set(fp.position.x, 3.6, fp.position.z); lL.el.textContent = `L = ${SCALE_L[ir]}`;
      };
    }
    function buildOrient() {
      const patch = SW.orientPatch(35, 12), pts = SW.haarSamples(patch), { best, trace, step } = SW.bestOrientation(pts);
      const mx = Math.max(...pts.map(p => Math.hypot(p.dx, p.dy))) || 1, R = 4.6, sc = R / mx, tmax = Math.max(...trace) || 1;
      dyn.orient = { pts, best };
      const disc = new THREE.Mesh(new THREE.CircleGeometry(R + 0.3, 64), new THREE.MeshBasicMaterial({ color: color('--surface-2'), side: THREE.DoubleSide })); disc.rotateX(-Math.PI / 2); group.add(disc);
      const axes = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([[-R - .5, 0, 0], [R + .5, 0, 0], [0, 0, -R - .5], [0, 0, R + .5]].map(p => new THREE.Vector3(...p).setY(0.01))), new THREE.LineBasicMaterial({ color: color('--faint') })); group.add(axes);
      label('dx →', [R + 1, 0, 0]); label('dy ↓', [0, 0, R + 1]);
      const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshLambertMaterial(), pts.length); group.add(dots);
      const m = new THREE.Matrix4(); pts.forEach((p, i) => { m.makeTranslation(p.dx * sc, 0.1, p.dy * sc); dots.setMatrixAt(i, m); });
      const wedgeMat = new THREE.MeshBasicMaterial({ color: color('--neg'), transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false });
      let wedge = null;
      // wall: height = window-sum length at each angle, drawn up to the current angle
      const wallN = trace.length, wallPos = new Float32Array(wallN * 2 * 3), wallIdx = [];
      for (let i = 0; i < wallN - 1; i++) { const a = i * 2, b = a + 1, c2 = a + 2, d = a + 3; wallIdx.push(a, c2, b, b, c2, d); }
      const wallGeo = new THREE.BufferGeometry(); wallGeo.setAttribute('position', new THREE.BufferAttribute(wallPos, 3)); wallGeo.setIndex(wallIdx);
      const wall = new THREE.Mesh(wallGeo, new THREE.MeshBasicMaterial({ color: color('--orange'), transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })); group.add(wall);
      for (let i = 0; i < wallN; i++) { const a = i * step * Math.PI / 180, x = Math.cos(a) * (R + 0.3), z = Math.sin(a) * (R + 0.3); wallPos.set([x, 0, z, x, 0, z], i * 6); }
      let curArrow = null, bestArrow = null;
      const lb = label('', [0, 0, 0], 'center');
      const inC = color('--neg'), outC = color('--faint');
      dyn.orientUpdate = tt => {
        const b = beatAt(SCENES[3], tt), phi = b >= 2 ? best.phi : oriPhi(tt), show = b >= 1;
        if (wedge) { group.remove(wedge); wedge.geometry.dispose(); }
        // CircleGeometry measures angles counter-clockwise in its own XY plane; after rotating to XZ (y down → +z) use −angle
        wedge = new THREE.Mesh(new THREE.CircleGeometry(R + 0.3, 24, -(phi + 30) * Math.PI / 180, Math.PI / 3), wedgeMat); wedge.rotateX(-Math.PI / 2); wedge.position.y = 0.02; wedge.visible = show; group.add(wedge);
        pts.forEach((p, i) => { const a = Math.atan2(p.dy, p.dx) * 180 / Math.PI, d = ((a - phi) % 360 + 540) % 360 - 180; dots.setColorAt(i, show && Math.abs(d) <= 30 ? inC : outC); });
        if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
        const upto = show ? Math.floor(phi / step) : -1;
        for (let i = 0; i < wallN; i++) wallPos[i * 6 + 4] = i <= upto ? trace[i] / tmax * 2.2 : 0;
        wallGeo.attributes.position.needsUpdate = true;
        if (curArrow) { group.remove(curArrow); curArrow.dispose?.(); curArrow = null; }
        if (bestArrow) { group.remove(bestArrow); bestArrow.dispose?.(); bestArrow = null; }
        const cur = SW.windowSum(pts, phi);
        if (show && cur.len) { curArrow = arrow([0, 0.15, 0], [cur.sx, 0, cur.sy], cur.len / tmax * R, '--neg'); group.add(curArrow); }
        if (b >= 2) { bestArrow = arrow([0, 0.2, 0], [best.sx, 0, best.sy], R + 0.6, '--orange'); group.add(bestArrow); lb.hidden = false; const a = best.ang * Math.PI / 180; lb.pos.set(Math.cos(a) * (R + 1.3), 0.4, Math.sin(a) * (R + 1.3)); lb.el.textContent = `방향 ${best.ang.toFixed(1)}°`; }
        else { lb.hidden = !show; const a = phi * Math.PI / 180; lb.pos.set(Math.cos(a) * (R + 1.2), 0.4, Math.sin(a) * (R + 1.2)); lb.el.textContent = `φ = ${Math.round(phi)}°`; }
      };
    }
    function buildDesc() {
      const patch = SW.descPatch('mixed'), D = SW.descriptor(patch), N = patch.length, U = 0.1, half = N * U / 2, pad = 4 * U, cell = 20 * U;
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(N * U, N * U), new THREE.MeshBasicMaterial({ map: grayTexture(patch), transparent: true, opacity: 0.92, side: THREE.DoubleSide })); ground.rotateX(-Math.PI / 2); group.add(ground);
      const gp = []; for (let k = 0; k <= 4; k++) { const v = -half + pad + k * cell; gp.push([v, .02, -half + pad], [v, .02, half - pad], [-half + pad, .02, v], [half - pad, .02, v]); }
      group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(gp.map(p => new THREE.Vector3(...p))), new THREE.LineBasicMaterial({ color: color('--hl') })));
      const samp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 6, 5), new THREE.MeshBasicMaterial({ color: color('--hl') }), 400); group.add(samp);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
      let k = 0; for (let by = 0; by < 4; by++) for (let bx = 0; bx < 4; bx++) for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) { m.makeTranslation(-half + pad + bx * cell + (i * 4 + 2) * U, 0.05, -half + pad + by * cell + (j * 4 + 2) * U); samp.setMatrixAt(k++, m); }
      const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), 64); group.add(bars);
      const toks = ['--orange', '--neg', '--green', '--bad'], cs = toks.map(color);
      const umax = Math.max(...D.unit.map(Math.abs)) || 1, HMAX = 3;
      for (let n = 0; n < 64; n++) bars.setColorAt(n, cs[n % 4]);
      const lrow = label('64차원 벡터', [0, 0, half + 2.2]);
      dyn.descUpdate = tt => {
        const b = beatAt(SCENES[4], tt); samp.visible = b >= 1;
        const rise = ease((tt - DESC_BEATS[2]) / 0.2), fly = ease((tt - DESC_BEATS[3]) / 0.2);
        for (let n = 0; n < 64; n++) {
          const r = Math.floor(n / 4), c = n % 4, bx = r % 4, by = Math.floor(r / 4);
          const gx = -half + pad + bx * cell + (c % 2 ? 0.72 : 0.28) * cell, gz = -half + pad + by * cell + (c < 2 ? 0.3 : 0.7) * cell;
          const lx = -half + 0.2 + n * (N * U - 0.4) / 63, lz = half + 1.2;
          const v = D.unit[n] / umax * HMAX * rise, hgt = Math.max(0.02, Math.abs(v));
          pv.set(lerp(gx, lx, fly), v / 2, lerp(gz, lz, fly)); sv.set(lerp(0.5, 0.1, fly), hgt, lerp(0.5, 0.1, fly));
          m.compose(pv, q, sv); bars.setMatrixAt(n, m);
        }
        bars.visible = rise > 0; bars.instanceMatrix.needsUpdate = true; if (bars.instanceColor) bars.instanceColor.needsUpdate = true;
        lrow.hidden = fly <= 0.5;
      };
    }

    // ---------- driving ----------
    function build() {
      if (!THREE) return;
      building = true; clearScene();
      ({ box: buildBox, integral: buildIntegral, scale: buildScale, orient: buildOrient, desc: buildDesc })[SCENES[si].id]();
      setCamera(false, true); building = false; update();
    }
    function apply() {
      const id = SCENES[si].id;
      if (id === 'box') dyn.box && dyn.box(t);
      else if (id === 'integral') dyn.integral && dyn.integral(t);
      else if (id === 'scale') dyn.scaleUpdate && dyn.scaleUpdate(t);
      else if (id === 'orient') dyn.orientUpdate && dyn.orientUpdate(t);
      else dyn.descUpdate && dyn.descUpdate(t);
    }
    function update() { explain(); if (THREE && group) { apply(); render(); } }
    function render() {
      // skip renders while a scene is half built: InstancedMesh colours must exist before its shader compiles
      if (!renderer || stopped || building) return;
      renderer.setClearColor(color('--surface-2')); renderer.render(scene, camera);
      const w = stage.clientWidth, ht = stage.clientHeight;
      labels.forEach(L => { const v = L.pos.clone().project(camera); L.el.style.left = `${(v.x + 1) / 2 * w}px`; L.el.style.top = `${(1 - v.y) / 2 * ht}px`; L.el.hidden = L.hidden || Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || v.z > 1; });
    }
    function setCamera(top, quiet) {
      if (!camera) return;
      const id = SCENES[si].id, P = { box: [12, 7.5, 6.5], integral: [5, 14, 11], scale: [0, 9, 12], orient: [6, 9, 9], desc: [8, 9, 12] }[id];
      const tgt = { box: [0, -0.4, 0], integral: [0, 1.4, 0], scale: [0, 0.5, 0], orient: [0, 0, 0], desc: [0, 0.4, 0.8] }[id];
      camera.position.set(...(top ? [tgt[0], 20, tgt[2] + 0.01] : P)); controls.target.set(...tgt); controls.update(); if (!quiet) render();
    }
    function fillBeats() {
      const sc = SCENES[si], names = {
        box: ['① 연속', '② 샘플링', '③ 부호 상자', '④ −2로 균형'], integral: ['① 밝기 기둥', '② 누적합', '③ 네 기둥', '④ 결과'],
        scale: SCALE_L.map(L => `${L}×${L}`), orient: ['① 응답 점', '② 창 돌리기', '③ 방향 결정'], desc: ['① 4×4 창', '② 하르 샘플', '③ 막대 4개', '④ 64차원'],
      }[sc.id];
      beatBox.replaceChildren(...sc.beats.map((s, i) => h('button', { class: 'sift3d-tab', type: 'button', onclick: () => { pause(); t = beatTarget(sc, i); update(); } }, names[i])));
    }
    function goScene(n) {
      pause(); si = Math.max(0, Math.min(SCENES.length - 1, n)); t = 0;
      tabs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === si)));
      count.textContent = `${si + 1} / ${SCENES.length}`; prev.disabled = si === 0; next.disabled = si === SCENES.length - 1;
      fillBeats(); if (THREE) build(); else explain();
    }
    function frame(now) {
      raf = 0; if (!playing || stopped) return;
      const dt = Math.min(100, now - (last || now)); last = now;
      t = Math.min(1, t + dt * speed / SCENES[si].dur); update();
      if (t >= 1) { if (chain && si < SCENES.length - 1) { setTimeout(() => { if (playing && !stopped) { goScene(si + 1); play(); } }, 900); } else pause(); return; }
      raf = requestAnimationFrame(frame);
    }
    function play() { if (stopped) return; if (t >= 1) t = 0; playing = true; last = 0; playBtn.textContent = '❚❚ 일시정지'; if (!raf) raf = requestAnimationFrame(frame); }
    function pause() { playing = false; playBtn.textContent = '▶ 재생'; if (raf) cancelAnimationFrame(raf); raf = 0; }
    function toggle() { playing ? pause() : (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches ? (t = Math.min(1, beatEnd()), update()) : play()); }
    function beatEnd() { const sc = SCENES[si]; return beatTarget(sc, Math.min(sc.beats.length - 1, beatAt(sc, t) + (t >= beatTarget(sc, beatAt(sc, t)) - 1e-6 ? 1 : 0))); }
    panel.addEventListener('keydown', e => { if (e.target.closest('input, select, textarea')) return; if (e.key === ' ') { toggle(); e.preventDefault(); } });
    function dispose() {
      if (stopped) return; stopped = true; pause();
      resize?.disconnect(); removal?.disconnect(); themeObserver?.disconnect(); controls?.dispose();
      if (group) clearScene(); renderer?.dispose(); renderer?.forceContextLoss();
    }
    goScene(0);
    Promise.all([import('./vendor/three.module.js'), import('./vendor/OrbitControls.js')]).then(([three, { OrbitControls }]) => {
      if (!panel.isConnected || stopped) return;
      THREE = three;
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.domElement.setAttribute('role', 'img'); renderer.domElement.setAttribute('aria-label', 'SURF 과정을 보여 주는 입체 장면. 드래그로 회전할 수 있습니다. 같은 내용이 오른쪽 설명에 있습니다.');
      renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); loading.textContent = '입체 화면의 연결이 끊겼습니다. 오른쪽 설명과 아래의 단계별 패널은 계속 사용할 수 있습니다.'; stage.append(loading); });
      stage.prepend(renderer.domElement); loading.remove();
      scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x667766, 1.6)); const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(6, 12, 8); scene.add(sun);
      controls = new OrbitControls(camera, renderer.domElement); controls.minDistance = 4; controls.maxDistance = 40; controls.addEventListener('change', render);
      resize = new ResizeObserver(() => { const w = stage.clientWidth, ht = stage.clientHeight; if (!w || !ht) return; renderer.setSize(w, ht, false); camera.aspect = w / ht; camera.updateProjectionMatrix(); render(); }); resize.observe(stage);
      removal = new MutationObserver(() => { if (!panel.isConnected) dispose(); }); removal.observe(document.body, { childList: true, subtree: true });
      themeObserver = new MutationObserver(() => build()); themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      build();
    }).catch(() => {
      renderer?.dispose();
      loading.textContent = '이 환경에서는 WebGL 화면을 열 수 없습니다. 오른쪽 설명과 아래의 단계별 패널로 같은 내용을 볼 수 있습니다.';
      if (!loading.isConnected) stage.append(loading);
    });
    return { panel, dispose, goScene, play, pause, setT: v => { t = v; update(); }, state: () => ({ si, t, playing }) };
  }
  return { mount, beatTarget, boxHeight, boxSumAt, integralModel, integralMix, scaleIndex, oriPhi, beatAt, SCENES, SCALE_L, BOX_BEATS };
})();
if (typeof module !== 'undefined') module.exports = SurfAnim;
