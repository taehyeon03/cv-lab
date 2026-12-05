// SURF walkthrough: where the box-filter weights (+1, −2, +1 and 0.9) come from,
// then integral image, filter-size scale space, orientation and the 64-d descriptor.
// Pure functions are exported for tests; mount() builds the panel (browser only).
const SurfWalk = (() => {
  const SIG = 1.2;
  const OCT_SIZES = [9, 15, 21, 27, 39, 51, 75, 99];

  // ---------- pure math ----------
  // Gaussian second derivatives (image coordinates: x right, y down)
  function gauss2(kind, x, y, s = SIG) {
    const s2 = s * s, s4 = s2 * s2, g = Math.exp(-(x * x + y * y) / (2 * s2)) / (2 * Math.PI * s2);
    if (kind === 'yy') return (y * y / s4 - 1 / s2) * g;
    if (kind === 'xx') return (x * x / s4 - 1 / s2) * g;
    return (x * y / s4) * g;
  }
  // weight of the 9×9 box filter at offset (x, y) from the centre; mid = middle-lobe weight (SURF: −2)
  function boxWeight(kind, x, y, mid = -2) {
    if (Math.abs(x) > 4 || Math.abs(y) > 4) return 0;
    if (kind === 'yy') return Math.abs(x) > 2 ? 0 : Math.abs(y) <= 1 ? mid : 1;
    if (kind === 'xx') return Math.abs(y) > 2 ? 0 : Math.abs(x) <= 1 ? mid : 1;
    if (!x || !y || Math.abs(x) > 3 || Math.abs(y) > 3) return 0;
    return Math.sign(x * y);
  }
  const grid9 = f => Array.from({ length: 9 }, (_, i) => Array.from({ length: 9 }, (_, j) => f(j - 4, i - 4)));
  const frob = M => Math.sqrt(M.flat().reduce((s, v) => s + v * v, 0));
  const sum = M => M.flat().reduce((s, v) => s + v, 0);
  // Frobenius norms of the size-L (=3l) box filters: Dyy has 2·l(2l−1) cells of +1 and l(2l−1) cells of −2
  const boxNorms = l => ({ yy: Math.sqrt(6 * l * (2 * l - 1)), xy: 2 * l });
  // w = (‖Lxy‖/‖Lyy‖)·(‖Dyy‖/‖Dxy‖) with ‖Lxy‖/‖Lyy‖ = 1/√3 for a Gaussian  ⇒  w = √((2l−1)/(2l))
  const weightFor = l => Math.sqrt((2 * l - 1) / (2 * l));
  // ‖Gxy‖/‖Gyy‖ of the sampled (2r+1)² kernels
  function sampledRatio(s = SIG, r = 4) {
    let a = 0, b = 0;
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { a += gauss2('xy', x, y, s) ** 2; b += gauss2('yy', x, y, s) ** 2; }
    return Math.sqrt(a / b);
  }
  // response of the 9×9 Dyy (middle weight mid) on a patch of brightness b whose middle three rows are darker by dark
  const dyyResponse = (mid, b, dark = 0) => 30 * b + 15 * mid * (b - dark);

  // integral image helpers (same convention as CV.integral: ii[y+1][x+1] = Σ f[0..y][0..x])
  function integral(f) {
    const h = f.length, w = f[0].length, ii = Array.from({ length: h + 1 }, () => new Float64Array(w + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += f[y][x]; ii[y + 1][x + 1] = ii[y][x + 1] + row; } }
    return ii;
  }
  const boxSum = (ii, y0, x0, y1, x1) => ii[y1 + 1][x1 + 1] - ii[y0][x1 + 1] - ii[y1 + 1][x0] + ii[y0][x0];
  // Dyy at size L = 3l as two box sums: whole (2l−1)×L box minus 3 × middle box
  function dyyTwoBoxes(ii, y, x, l) {
    const half = (3 * l - 1) / 2, a = l - 1, b = (l - 1) / 2;
    return boxSum(ii, y - half, x - a, y + half, x + a) - 3 * boxSum(ii, y - b, x - a, y + b, x + a);
  }

  // blob test image for the scale demo
  const BLOBS = [{ x: 28, y: 60, s: 1.4, name: 'A' }, { x: 72, y: 60, s: 2.6, name: 'B' }, { x: 132, y: 60, s: 4.2, name: 'C' }, { x: 205, y: 60, s: 6.6, name: 'D' }];
  function blobImage(W = 260, H = 120) {
    return Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => {
      let v = 60; for (const b of BLOBS) v += 150 * Math.exp(-((x - b.x) ** 2 + (y - b.y) ** 2) / (2 * b.s * b.s));
      return v / 255;
    }));
  }

  // seeded smooth noise
  function noiseField(n, seed, amp) {
    let s = seed >>> 0; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296 - 0.5);
    const raw = Array.from({ length: n }, () => Array.from({ length: n }, r));
    return raw.map((row, y) => row.map((_, x) => {
      let t = 0, c = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const yy = y + j, xx = x + i; if (yy >= 0 && yy < n && xx >= 0 && xx < n) { t += raw[yy][xx]; c++; } }
      return amp * t / c * 4;
    }));
  }

  // ---- orientation: Haar responses of size 4s at step s inside radius 6s, Gaussian weight σ = 2s ----
  const ORI_S = 2, ORI_N = 40, ORI_C = 20;
  function orientPatch(thetaDeg, noise = 12, seed = 5) {
    const t = thetaDeg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), nz = noiseField(ORI_N, seed, noise);
    return Array.from({ length: ORI_N }, (_, y) => Array.from({ length: ORI_N }, (_, x) => 128 + 70 * Math.tanh(((x - ORI_C) * c + (y - ORI_C) * s) / 4) + nz[y][x]));
  }
  function haarSamples(patch) {
    const ii = integral(patch), s = ORI_S, hs = 2 * s, pts = [];
    for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) {
      if (i * i + j * j > 36) continue;
      const cx = ORI_C + i * s, cy = ORI_C + j * s;
      const dx = boxSum(ii, cy - hs, cx, cy + hs - 1, cx + hs - 1) - boxSum(ii, cy - hs, cx - hs, cy + hs - 1, cx - 1);
      const dy = boxSum(ii, cy, cx - hs, cy + hs - 1, cx + hs - 1) - boxSum(ii, cy - hs, cx - hs, cy - 1, cx + hs - 1);
      const wgt = Math.exp(-((i * s) ** 2 + (j * s) ** 2) / (2 * (2 * s) ** 2));
      pts.push({ i, j, dx: dx * wgt, dy: dy * wgt });
    }
    return pts;
  }
  const angDiff = (a, b) => { let d = (a - b) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
  function windowSum(pts, phiDeg, width = 60) {
    let sx = 0, sy = 0, n = 0;
    for (const p of pts) { if (!p.dx && !p.dy) continue; const a = Math.atan2(p.dy, p.dx) * 180 / Math.PI; if (Math.abs(angDiff(a, phiDeg)) <= width / 2) { sx += p.dx; sy += p.dy; n++; } }
    return { sx, sy, n, len: Math.hypot(sx, sy), ang: (Math.atan2(sy, sx) * 180 / Math.PI + 360) % 360 };
  }
  function bestOrientation(pts, step = 1) {
    let best = null, trace = [];
    for (let phi = 0; phi < 360; phi += step) { const r = windowSum(pts, phi); trace.push(r.len); if (!best || r.len > best.len) best = { ...r, phi }; }
    return { best, trace, step };
  }

  // ---- descriptor: 20s window, 4×4 sub-regions, 5×5 Haar samples (size 2s) each, Gaussian σ = 3.3s ----
  const D_S = 4, D_PAD = 4, D_N = 20 * D_S + 2 * D_PAD;
  function descPatch(kind) {
    return Array.from({ length: D_N }, (_, y) => Array.from({ length: D_N }, (_, x) => {
      const u = x - D_PAD, v = y - D_PAD;
      if (kind === 'flat') return 128;
      if (kind === 'stripes') return 128 + 60 * Math.sin(2 * Math.PI * u / 10);
      if (kind === 'ramp') return 50 + 1.9 * u;
      return 110 + 90 * Math.exp(-((u - 28) ** 2 + (v - 30) ** 2) / (2 * 9 ** 2)) + 55 * Math.tanh((u + v - 110) / 5);
    }));
  }
  function descriptor(patch, contrast = 1, offset = 0) {
    const f = patch.map(r => r.map(v => contrast * (v - 128) + 128 + offset));
    const ii = integral(f), hs = D_S, raw = [], sub = [];
    for (let by = 0; by < 4; by++) for (let bx = 0; bx < 4; bx++) {
      let sdx = 0, sdy = 0, adx = 0, ady = 0;
      for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
        const cx = D_PAD + bx * 5 * D_S + i * D_S + D_S / 2, cy = D_PAD + by * 5 * D_S + j * D_S + D_S / 2;
        const dx = boxSum(ii, cy - hs, cx, cy + hs - 1, cx + hs - 1) - boxSum(ii, cy - hs, cx - hs, cy + hs - 1, cx - 1);
        const dy = boxSum(ii, cy, cx - hs, cy + hs - 1, cx + hs - 1) - boxSum(ii, cy - hs, cx - hs, cy - 1, cx + hs - 1);
        const ux = cx - D_PAD - 10 * D_S, uy = cy - D_PAD - 10 * D_S, g = Math.exp(-(ux * ux + uy * uy) / (2 * (3.3 * D_S) ** 2));
        sdx += g * dx; sdy += g * dy; adx += g * Math.abs(dx); ady += g * Math.abs(dy);
      }
      sub.push([sdx, sdy, adx, ady]); raw.push(sdx, sdy, adx, ady);
    }
    const len = Math.hypot(...raw) || 1;
    return { raw, sub, len, unit: raw.map(v => v / len) };
  }

  // ---------- UI ----------
  const PHASES = [
    ['hess', 'det(H)'], ['box', '박스 근사'], ['neg2', '−2의 이유'], ['w09', '0.9의 이유'],
    ['integral', '적분 영상'], ['scale', '스케일'], ['orient', '방향'], ['desc', '기술자'],
  ];
  const BOX_STEPS = ['cont', 'sample', 'sign', 'balance'];
  const FRAMES = [{ phase: 'hess' }, ...BOX_STEPS.map(step => ({ phase: 'box', step })), { phase: 'neg2' }, { phase: 'w09' }, { phase: 'integral' }, { phase: 'scale' }, { phase: 'orient' }, { phase: 'desc' }];

  function mount() {
    const { h } = UI;
    const f2 = (v, d = 2) => (Math.abs(v) < 1e-9 ? '0' : (v < 0 ? '−' : '') + Math.abs(v).toFixed(d));
    const hex = name => { let c = UI.tok(name).replace('#', ''); if (c.length === 3) c = [...c].map(z => z + z).join(''); const n = [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)); return n.some(isNaN) ? [128, 128, 128] : n; };
    let PAL;
    const palette = () => { PAL = { pos: hex('--pos'), neg: hex('--neg'), bg: hex('--cell-bg'), orange: hex('--orange') }; };
    const mixc = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    const signed = v => mixc(PAL.bg, v >= 0 ? PAL.pos : PAL.neg, Math.min(1, Math.abs(v)) ** 0.85);
    const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
    const inkOn = c => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] < 140 ? '#ffffff' : '#1b211d');
    function fit(cv, ratio) {
      const w = Math.max(120, Math.round(cv.parentElement ? cv.parentElement.clientWidth : 300) || 300), ht = Math.round(w * ratio), d = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(w * d); cv.height = Math.round(ht * d); cv.style.width = w + 'px'; cv.style.height = ht + 'px';
      const ctx = cv.getContext('2d'); ctx.setTransform(d, 0, 0, d, 0, 0); return { ctx, w, h: ht };
    }
    function drawMatrix(cv, M, { vmax, fmt, frame } = {}) {
      const n = M.length, { ctx, w } = fit(cv, 1), c = w / n, vm = vmax || Math.max(...M.flat().map(Math.abs)) || 1;
      ctx.clearRect(0, 0, w, w);
      M.forEach((row, i) => row.forEach((v, j) => {
        const col = signed(v / vm); ctx.fillStyle = rgb(col); ctx.fillRect(j * c, i * c, c + .5, c + .5);
        if (fmt && c >= 20) { ctx.fillStyle = inkOn(col); ctx.font = `${Math.min(13, c * 0.34)}px ${UI.tok('--mono') || 'monospace'}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(fmt(v), j * c + c / 2, i * c + c / 2); }
      }));
      ctx.strokeStyle = UI.tok('--rule'); ctx.lineWidth = 1; ctx.beginPath();
      for (let k = 0; k <= n; k++) { ctx.moveTo(k * c, 0); ctx.lineTo(k * c, w); ctx.moveTo(0, k * c); ctx.lineTo(w, k * c); }
      ctx.stroke();
      if (frame) { ctx.strokeStyle = UI.tok('--ink'); ctx.lineWidth = 2; ctx.strokeRect(frame[1] * c, frame[0] * c, (frame[3] - frame[1] + 1) * c, (frame[2] - frame[0] + 1) * c); }
    }
    function drawField(cv, fn, vmax, gridN = 9) {
      const { ctx, w } = fit(cv, 1), N = 150, off = document.createElement('canvas'); off.width = N; off.height = N;
      const oc = off.getContext('2d'), img = oc.createImageData(N, N);
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = -4.5 + 9 * (j + .5) / N, y = -4.5 + 9 * (i + .5) / N, c = signed(fn(x, y) / vmax), k = (i * N + j) * 4; img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 255; }
      oc.putImageData(img, 0, 0); ctx.imageSmoothingEnabled = true; ctx.drawImage(off, 0, 0, w, w);
      if (gridN) { ctx.strokeStyle = UI.tok('--rule'); ctx.globalAlpha = .7; ctx.beginPath(); for (let k = 0; k <= gridN; k++) { const p = k * w / gridN; ctx.moveTo(p, 0); ctx.lineTo(p, w); ctx.moveTo(0, p); ctx.lineTo(w, p); } ctx.stroke(); ctx.globalAlpha = 1; }
    }
    function drawGray(cv, img, ratio, scale = 1) {
      const H = img.length, W = img[0].length, { ctx, w, h: ht } = fit(cv, ratio), off = document.createElement('canvas'); off.width = W; off.height = H;
      const oc = off.getContext('2d'), d = oc.createImageData(W, H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const g = Math.max(0, Math.min(255, Math.round(img[y][x] * scale))), k = (y * W + x) * 4; d.data[k] = d.data[k + 1] = d.data[k + 2] = g; d.data[k + 3] = 255; }
      oc.putImageData(d, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(off, 0, 0, w, ht);
      return { ctx, w, h: ht, sx: w / W, sy: ht / H };
    }
    const svg = (vb, inner, label) => { const el = h('div', { class: 'surfw-svg' }); el.innerHTML = `<svg viewBox="${vb}" role="img" aria-label="${UI.esc(label)}">${inner}</svg>`; return el; };
    const T = (x, y, s, o = {}) => `<text x="${x}" y="${y}" style="fill:var(${o.c || '--muted'});font-size:${o.fs || 12}px" text-anchor="${o.a || 'middle'}"${o.b ? ' font-weight="600"' : ''}>${s}</text>`;
    const cvs = () => h('canvas');
    const fig = (cap, el) => h('figure', { class: 'surfw-fig' }, el, h('figcaption', {}, cap));

    // ---------- shell ----------
    let index = 0, kind = 'yy', sigma = SIG, mid = -1, bright = 80, lIdx = 0, sizeL = 9, theta = 35, noise = 12, phi = 0, anim = 0, pattern = 'mixed', contrast = 1, offset = 0, selSub = 5;
    let rect = [2, 1, 5, 4], drag = null;
    const stage = h('div', { class: 'surfw-stage' }), controls = h('div', { class: 'surfw-controls controls' });
    const title = h('h3'), note = h('p'), formula = h('div', { class: 'sift3d-formula mono' }), values = h('dl', { class: 'sift3d-values' }), detail = h('p', { class: 'note', 'aria-live': 'polite' });
    const count = h('output', { class: 'mono', 'aria-live': 'polite' });
    const prev = h('button', { class: 'btn', type: 'button', onclick: () => go(index - 1) }, '이전 단계');
    const next = h('button', { class: 'btn primary', type: 'button', onclick: () => go(index + 1) }, '다음 단계');
    const range = h('input', { type: 'range', min: 0, max: FRAMES.length - 1, value: 0, 'aria-label': 'SURF 전체 과정', oninput: e => go(+e.target.value) });
    const tabs = PHASES.map(([id, label], n) => h('button', { class: 'sift3d-tab', type: 'button', 'aria-pressed': String(n === 0), onclick: () => go(FRAMES.findIndex(f => f.phase === id)) }, h('span', {}, String(n + 1)), label));
    const panel = h('section', { class: 'card sift3d surfw', 'aria-label': 'SURF 박스 필터를 단계별로 따라가기' },
      h('div', { class: 'sift3d-heading' }, h('div', {}, h('h2', {}, 'SURF 박스 필터, 가중치는 왜 이렇게 나올까'), h('p', {}, '연속 가우시안 2차 미분에서 +1 / −2 / +1 상자와 0.9가 나오는 과정을 직접 바꿔 보며 따라갑니다. 이어서 적분 영상, 스케일, 방향, 기술자까지 이어집니다.')), h('span', { class: 'pill' }, 'Bay 2008')),
      h('nav', { class: 'sift3d-tabs', 'aria-label': 'SURF 과정 선택' }, tabs),
      h('div', { class: 'sift3d-layout' },
        h('div', { class: 'sift3d-visual' }, stage, controls),
        h('div', { class: 'sift3d-explain' }, title, note, formula, values, detail)),
      h('div', { class: 'sift3d-navigation' }, prev, range, count, next),
      h('p', { class: 'sift3d-footnote' }, '색은 주황이 양수(+), 파랑이 음수(−), 바탕색이 0입니다. 그림의 숫자는 모두 이 페이지에서 실제로 계산한 값입니다. 좌표는 영상 좌표라 y가 아래로 커집니다.'));

    let ctlKey = '';
    const REF = {};
    // controls are rebuilt only when the step changes, so a slider being dragged is never replaced
    const ctl = key => { if (ctlKey === key) return false; ctlKey = key; return true; };
    const setValues = rows => values.replaceChildren(...rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', { class: 'mono' }, v)]));
    function explain(t, n, fo, vals, det) { title.textContent = t; note.innerHTML = n; formula.textContent = fo; setValues(vals); detail.innerHTML = det || ''; detail.hidden = !det; }
    const kindSeg = () => UI.segmented([['yy', 'Dyy'], ['xx', 'Dxx'], ['xy', 'Dxy']], kind, v => { kind = v; render(); }, '마스크 종류');
    const kname = { yy: 'yy', xx: 'xx', xy: 'xy' };

    // ---------- 1. det(H) ----------
    function renderHess() {
      const cs = ['yy', 'xx', 'xy'].map(cvs), vmax = Math.abs(gauss2('yy', 0, 0, sigma));
      stage.replaceChildren(h('div', { class: 'surfw-row3' }, ...['yy', 'xx', 'xy'].map((k, n) => fig(`G${k}(σ=${sigma.toFixed(1)})`, cs[n]))));
      if (ctl('hess')) controls.replaceChildren(UI.slider({ label: 'σ', min: 0.8, max: 2.4, step: 0.1, value: sigma, id: 'surfw-sig', fmt: v => v.toFixed(1), oninput: v => { sigma = v; render(); } }), h('span', { class: 'caption' }, '9×9 격자 위에 그린 연속 함수입니다.'));
      ['yy', 'xx', 'xy'].forEach((k, n) => drawField(cs[n], (x, y) => gauss2(k, x, y, sigma), vmax));
      const c0 = gauss2('yy', 0, 0, sigma), cxy = gauss2('xy', sigma, sigma, sigma);
      explain('1. 헤시안 행렬식으로 블롭을 찾는다',
        'SURF의 검출기는 헤시안 행렬 H의 행렬식입니다. L<sub>yy</sub>는 영상을 가우시안 2차 미분 G<sub>yy</sub>로 컨볼루션한 값입니다. 블롭 중심에서는 두 방향 모두 같은 부호로 크게 휘므로 L<sub>xx</sub>L<sub>yy</sub>가 크고, 에지에서는 한 방향만 휘어 det가 작아집니다.',
        'H = [ Lxx  Lxy ]\n    [ Lxy  Lyy ]\ndet(H) = Lxx·Lyy − Lxy²\n\nGyy = (y²/σ⁴ − 1/σ²)·G(x,y)\nGxy = (x·y/σ⁴)·G(x,y)',
        [['σ', sigma.toFixed(1)], ['Gyy(0,0)', f2(c0 * 100, 3) + ' ×10⁻²'], ['Gyy 부호가 바뀌는 곳', `|y| = σ = ${sigma.toFixed(1)}`], ['Gxy 최대 위치', `(±σ, ±σ), 값 ${f2(cxy * 100, 3)} ×10⁻²`]],
        '살펴볼 점: G<sub>yy</sub>는 가운데 띠(|y|&lt;σ)가 음수이고 위아래가 양수인 <b>세 개의 띠</b>입니다. G<sub>xy</sub>는 축 위(x=0 또는 y=0)에서 0이고 <b>네 사분면</b>의 부호가 번갈아 나옵니다. SURF의 박스 모양은 이 구조를 그대로 옮긴 것입니다. 시험에서는 SURF가 σ=1.2인 연속 필터를 9×9 박스 필터로 근사한다는 점을 기억하세요.');
    }

    // ---------- 2. box approximation, four sub-steps ----------
    function profileSVG(k, step) {
      const W = 520, H = 220, L = 38, R = 10, Tp = 14, B = 30;
      const f = t => (k === 'yy' ? gauss2('yy', 0, t) : k === 'xx' ? gauss2('xx', t, 0) : gauss2('xy', t, -2));
      const bw = (t, m) => (k === 'yy' ? boxWeight('yy', 0, t, m) : k === 'xx' ? boxWeight('xx', t, 0, m) : boxWeight('xy', t, -2));
      const A = k === 'xy' ? 1 : 2, y0 = k === 'xy' ? -1.4 : -2.4, y1 = k === 'xy' ? 1.4 : 1.4;
      let fmax = 0; for (let t = -4.5; t <= 4.5; t += .01) fmax = Math.max(fmax, Math.abs(f(t)));
      const X = t => L + (t + 4.5) / 9 * (W - L - R), Y = v => Tp + (y1 - v) / (y1 - y0) * (H - Tp - B);
      let s = '';
      for (let v = Math.ceil(y0); v <= y1; v++) s += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--rule);stroke-width:${v ? 1 : 1.6}"/>` + T(L - 6, Y(v) + 4, v < 0 ? '−' + -v : v, { a: 'end', fs: 11 });
      for (let t = -4; t <= 4; t++) s += T(X(t), H - 10, t < 0 ? '−' + -t : t, { fs: 11 });
      s += T(W - R, H - 10 - 14, k === 'yy' ? 'y (x=0)' : k === 'xx' ? 'x (y=0)' : 'x (y=−2)', { a: 'end', fs: 11 });
      if (step >= 2) {
        const m = step === 2 ? -1 : -2;
        for (let t = -4; t <= 4; t++) { const v = bw(t, m); if (!v) continue; const yA = Y(Math.max(0, v)), yB = Y(Math.min(0, v)); s += `<rect x="${X(t - .5)}" y="${yA}" width="${X(t + .5) - X(t - .5)}" height="${yB - yA}" style="fill:var(${v > 0 ? '--pos' : '--neg'});fill-opacity:.28;stroke:var(${v > 0 ? '--pos' : '--neg'});stroke-width:1.5"/>`; }
      }
      let d = ''; for (let t = -4.5; t <= 4.5001; t += .05) d += (d ? 'L' : 'M') + X(t).toFixed(1) + ' ' + Y(f(t) / fmax * A).toFixed(1);
      s += `<path d="${d}" style="fill:none;stroke:var(--ink);stroke-width:2"/>`;
      if (step === 1) for (let t = -4; t <= 4; t++) s += `<circle cx="${X(t)}" cy="${Y(f(t) / fmax * A)}" r="4" style="fill:var(--orange)"/>`;
      return svg(`0 0 ${W} ${H}`, s, '단면 그래프: 검은 곡선은 연속 가우시안 2차 미분, 색 막대는 박스 가중치');
    }
    function boxMatrix(k, step) {
      if (step === 1) return grid9((x, y) => gauss2(k, x, y));
      return grid9((x, y) => boxWeight(k, x, y, step === 2 ? -1 : -2));
    }
    function renderBox(step) {
      const cv = cvs(), M = step ? boxMatrix(kind, step) : null;
      const prof = profileSVG(kind, step);
      stage.replaceChildren(h('div', { class: 'surfw-row2' }, fig(['연속 함수 G' + kind + ' (σ=1.2)', '정수 좌표에서 샘플링한 9×9', '부호 구조만 남긴 상자', 'SURF의 박스 필터 D' + kind][step], cv), fig('가운데를 지나는 단면 (곡선: 연속, 막대: 상자)', prof)));
      if (ctl('box' + step)) controls.replaceChildren(kindSeg(), UI.segmented(BOX_STEPS.map((s, n) => [n, ['① 연속', '② 샘플링', '③ 부호만', '④ 합 0 맞추기'][n]]), step, v => go(1 + v), '근사 단계'));
      (() => {
        if (step === 0) { let m = 0; for (let y = -4.5; y <= 4.5; y += .05) for (let x = -4.5; x <= 4.5; x += .05) m = Math.max(m, Math.abs(gauss2(kind, x, y))); drawField(cv, (x, y) => gauss2(kind, x, y), m); }
        else if (step === 1) { const m = Math.max(...M.flat().map(Math.abs)); drawMatrix(cv, M.map(r => r.map(v => v / m)), { vmax: 1, fmt: v => f2(v, 2).replace(/^(−?)0\./, '$1.') }); }
        else drawMatrix(cv, M, { vmax: 2, fmt: v => (v ? (v > 0 ? '+' : '−') + Math.abs(v) : '0') });
      })();
      const S = M ? sum(M) : 0, samp = grid9((x, y) => gauss2(kind, x, y)), sm = Math.max(...samp.flat().map(Math.abs));
      const isD = kind !== 'xy';
      const texts = [
        ['2-①. 출발점: 연속 함수 G' + kind,
          isD ? `G${kind}의 단면은 가운데가 깊게 패이고 양옆이 얕게 솟은 모양입니다. 부호가 바뀌는 곳은 ${kind === 'yy' ? '|y|' : '|x|'} = σ = 1.2입니다. 이 곡선은 무한히 이어지지만 멀어질수록 0에 가까워집니다.` : 'Gxy는 x·y의 부호를 따릅니다. 왼쪽 위와 오른쪽 아래(x·y&gt;0)가 양수, 나머지 두 사분면이 음수, 두 축 위는 정확히 0입니다.',
          isD ? '∬ Gyy dx dy = 0\n(양수 부분의 넓이 = 음수 부분의 넓이)' : 'Gxy(x,0) = Gxy(0,y) = 0\n대칭이라 ∬ Gxy = 0',
          [['σ', '1.2 (9×9 필터의 스케일)'], ['부호 경계', isD ? '±1.2' : 'x=0, y=0 축']],
          '핵심 성질은 <b>전체 적분이 0</b>이라는 점입니다. 밝기가 고른 곳에 대면 응답이 0이 되어야 한다는 뜻이고, 박스 필터도 이 성질을 지키도록 만듭니다.'],
        ['2-②. 9×9 격자에서 샘플링',
          `정수 좌표 −4…4에서 값을 읽으면 9×9 행렬이 됩니다. 칸의 숫자는 가장 큰 절댓값으로 나눈 값입니다. ${isD ? '음수는 가운데 세 줄(|' + (kind === 'yy' ? 'y' : 'x') + '|≤1)에, 양수는 바깥 줄(|' + (kind === 'yy' ? 'y' : 'x') + '|≥2)에 모입니다. 정확히 3줄·3줄·3줄로 나뉩니다.' : '양수와 음수가 3×3 덩어리로 모이고, 가운데 십자 줄은 0입니다.'}`,
          '샘플 값 → 화소마다 다른 실수\n컨볼루션 비용 = 81번 곱셈 (크기 L이면 L²)',
          [['샘플 합(정규화)', f2(sum(samp) / sm, 3)], ['가장 큰 |값|', isD ? '중심 (0,0)' : '(±1,±1)']],
          '이대로 쓰면 필터가 커질수록 곱셈 수가 L²로 늘어납니다. SURF는 이 값들을 <b>몇 개의 상수 상자</b>로 바꿔 적분 영상으로 한 번에 더하려고 합니다.'],
        ['2-③. 부호 구조만 남기기',
          isD ? `같은 부호끼리 묶어 상자로 만듭니다. 세 띠의 길이를 l=3으로 같게 하고, 폭은 2l−1=5칸만 씁니다. ${kind === 'yy' ? '|x|≥3' : '|y|≥3'} 열은 가우시안이 이미 작아서(중심의 약 4%) 0으로 버립니다. 일단 모든 상자를 ±1로 두면 합이 0이 아닙니다.` : '네 덩어리를 l×l=3×3 상자로 만들고 가운데 십자 줄과 테두리를 0으로 둡니다. 연속 함수에서 축 위가 정확히 0이었기 때문입니다.',
          isD ? '양수 칸: 2 × (3×5) = 30칸 × (+1)\n음수 칸: 1 × (3×5) = 15칸 × (−1)\n합 = 30 − 15 = 15  ≠ 0' : '양수 칸 18개 × (+1)\n음수 칸 18개 × (−1)\n합 = 0',
          [['가중치 합', String(S)], ['밝기 100인 평탄한 곳의 응답', String(S * 100)]],
          isD ? '합이 15이면 아무 무늬가 없는 평탄한 곳에서도 응답이 밝기×15만큼 나옵니다. <b>그래프에서 파란 막대가 곡선보다 훨씬 얕은 것</b>이 바로 이 문제입니다.' : 'Dxy는 대칭 덕분에 ±1만으로도 합이 0이라 더 고칠 것이 없습니다. 크기 차이는 0.9 단계에서 보정합니다.'],
        ['2-④. 합이 0이 되게 가운데를 −2로',
          isD ? '양수 상자 넓이가 음수 상자의 두 배이므로, 가운데 상자에 두 배 무게를 주면 균형이 맞습니다. 그래프에서도 −2 막대가 곡선의 깊은 골과 잘 겹칩니다.' : 'Dxy는 ±1 상자 네 개 그대로가 SURF의 마스크입니다.',
          isD ? '30 × (+1) + 15 × w = 0\n⇒ w = −30/15 = −2\n\n일반형: w = −(양수 넓이)/(음수 넓이)' : 'Dxy = +□ − □ − □ + □   (각 □ = 3×3 상자 합)',
          [['가중치 합', String(S)], ['상자 개수', isD ? '3개 (적분 영상 조회 12번, 또는 2개로 8번)' : '4개 (조회 16번)']],
          '정리: <b>−2는 측정값이 아니라 설계값</b>입니다. 연속 G의 적분이 0이라는 성질을 상자에서도 지키도록, 넓이 비(30:15 = 2:1)로 정해졌습니다. 다음 단계에서 직접 바꿔 보며 확인할 수 있습니다.'],
      ][step];
      explain(...texts);
    }

    // ---------- 3. why −2 ----------
    function renderNeg2() {
      const cv = cvs(), M = grid9((x, y) => boxWeight('yy', x, y, mid));
      const pm = 30, nm = 15 * Math.abs(mid), tilt = Math.max(-1, Math.min(1, (nm - pm) / 30)) * 14;
      const see = svg('0 0 300 150', `<polygon points="150,118 136,142 164,142" style="fill:var(--faint)"/>
        <g transform="rotate(${tilt.toFixed(2)} 150 118)"><line x1="30" y1="118" x2="270" y2="118" style="stroke:var(--ink);stroke-width:4"/>
        <rect x="30" y="${118 - 6 - pm * 1.4}" width="64" height="${pm * 1.4}" style="fill:var(--pos);fill-opacity:.75"/>
        <rect x="206" y="${118 - 6 - nm * 1.4}" width="64" height="${nm * 1.4}" style="fill:var(--neg);fill-opacity:.75"/></g>
        ${T(62, 16, '양수 30칸 × 1 = 30', { c: '--ink', fs: 12 })}${T(238, 16, `음수 15칸 × ${Math.abs(mid).toFixed(1)} = ${nm.toFixed(1)}`, { c: '--ink', fs: 12 })}`, '양수 질량과 음수 질량의 시소');
      const patch = (b, dark) => { const c = h('canvas', { class: 'surfw-patch', width: 9, height: 9 }), x = c.getContext('2d'); for (let y = 0; y < 9; y++) { const g = Math.max(0, b - (Math.abs(y - 4) <= 1 ? dark : 0)); x.fillStyle = `rgb(${g},${g},${g})`; x.fillRect(0, y, 9, 1); } return c; };
      const levels = [bright, Math.min(250, bright + 100)], cell = (b, dark) => { const r = dyyResponse(mid, b, dark); return h('td', { class: Math.abs(r) < 1e-6 ? 'zero' : '' }, patch(b, dark), h('b', { class: 'mono' }, f2(r, 0))); };
      const table = h('table', { class: 'surfw-table' }, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, '평탄한 곳'), h('th', {}, '어두운 가로 띠 (−60)'))),
        h('tbody', {}, ...levels.map(b => h('tr', {}, h('th', {}, `밝기 ${b}`), cell(b, 0), cell(b, 60)))));
      stage.replaceChildren(h('div', { class: 'surfw-row2' }, fig(`가운데 가중치 w = ${f2(mid, 1)}인 Dyy`, cv), h('div', { class: 'surfw-col' }, fig('양수와 음수의 균형', see), fig('같은 무늬, 다른 조명에서의 Dyy 응답', table))));
      if (ctl('neg2')) controls.replaceChildren(REF.mid = UI.slider({ label: '가운데 가중치 w', min: -3, max: -1, step: 0.1, value: mid, id: 'surfw-mid', fmt: v => f2(v, 1), oninput: v => { mid = Math.round(v * 10) / 10; render(); } }),
        UI.slider({ label: '바탕 밝기', min: 40, max: 150, step: 10, value: bright, id: 'surfw-b', oninput: v => { bright = v; render(); } }),
        h('button', { class: 'btn', type: 'button', onclick: () => { mid = -2; REF.mid.set(-2); render(); } }, 'w = −2로 맞추기'));
      drawMatrix(cv, M, { vmax: 3, fmt: v => (v ? (v > 0 ? '+' : '−') + (Number.isInteger(Math.abs(v)) ? Math.abs(v) : Math.abs(v).toFixed(1)) : '0') });
      const S = 30 + 15 * mid, ok = Math.abs(S) < 1e-6;
      explain('3. −2는 넓이의 균형에서 나온다',
        '슬라이더로 가운데 띠의 가중치 w를 바꿔 보세요. 표의 네 칸은 모두 같은 필터로 계산한 응답입니다. 위·아래 줄은 같은 무늬를 밝기만 다르게 찍은 것입니다.',
        `합 = 30·(+1) + 15·w\n   = 30 + 15·(${f2(mid, 1)}) = ${f2(S, 1)}\n\n응답 = (30 + 15w)·밝기 − 15w·(띠의 어두운 정도)\n앞 항: 밝기에 비례 (무늬와 무관)\n뒤 항: 무늬에서 나오는 값`,
        [['가중치 합', f2(S, 1)], ['평탄한 곳 응답', ok ? '0 (항상)' : `밝기 × ${f2(S, 1)}`], ['띠 응답 (밝기별)', levels.map(b => f2(dyyResponse(mid, b, 60), 0)).join(' / ')]],
        ok ? '<b>w = −2일 때만</b> 평탄한 곳의 응답이 0이고, 어두운 띠의 응답이 조명과 관계없이 같아집니다(1800). 필터가 <b>밝기 자체가 아니라 밝기의 굽은 정도</b>만 재게 된 것입니다. 연속 G<sub>yy</sub>의 적분이 0인 것과 같은 성질입니다.'
          : `지금은 합이 ${f2(S, 1)}이라 응답에 <b>밝기 × ${f2(S, 1)}</b>이 섞입니다. 같은 띠인데도 조명이 바뀌면 응답이 달라지고, 무늬가 없는 밝은 벽에서도 반응합니다. w를 −2로 옮겨 보세요.`);
    }

    // ---------- 4. why 0.9 ----------
    function renderW09() {
      const l = OCT_SIZES[lIdx] / 3, n = boxNorms(l), w = weightFor(l), L = 3 * l;
      const W = 520, H = 230, Lm = 46, R = 14, Tp = 14, B = 34, X = v => Lm + (v - 9) / 90 * (W - Lm - R), Y = v => Tp + (1.0 - v) / 0.12 * (H - Tp - B);
      let s = '';
      for (const v of [0.88, 0.9, 0.92, 0.94, 0.96, 0.98, 1.0]) s += `<line x1="${Lm}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--rule);stroke-width:${v === 0.9 ? 0 : 1}"/>` + T(Lm - 6, Y(v) + 4, v.toFixed(2), { a: 'end', fs: 11 });
      s += `<line x1="${Lm}" x2="${W - R}" y1="${Y(0.9)}" y2="${Y(0.9)}" style="stroke:var(--orange);stroke-width:1.6;stroke-dasharray:5 4"/>` + T(W - R, Y(0.9) + 16, 'SURF가 고정해 쓰는 0.9', { a: 'end', c: '--orange', fs: 11 });
      let d = ''; for (let ll = 3; ll <= 33; ll += 0.25) d += (d ? 'L' : 'M') + X(3 * ll).toFixed(1) + ' ' + Y(weightFor(ll)).toFixed(1);
      s += `<path d="${d}" style="fill:none;stroke:var(--ink);stroke-width:2"/>`;
      OCT_SIZES.forEach((Ls, i) => { s += `<circle cx="${X(Ls)}" cy="${Y(weightFor(Ls / 3))}" r="${i === lIdx ? 6 : 3.5}" style="fill:var(${i === lIdx ? '--neg' : '--ink'})"/>` + T(X(Ls), H - 12, Ls, { fs: 10.5 }); });
      s += T(Lm + 4, H - 0, '', {}) + T((W + Lm) / 2, H - 0 + 0, '', {});
      const chart = svg(`0 0 ${W} ${H}`, s, '필터 크기 L에 따른 이론상 보정 가중치 w의 그래프');
      const bars = svg('0 0 520 100', [['‖Dyy‖', n.yy, '--pos'], ['‖Dxy‖', n.xy, '--neg']].map(([lab, v, c], i) => { const len = v / boxNorms(33).yy * 400; return `${T(54, 36 + i * 44, lab, { a: 'end', c: '--ink', fs: 12 })}<rect x="62" y="${22 + i * 44}" width="${len}" height="20" style="fill:var(${c});fill-opacity:.7"/>${T(68 + len, 36 + i * 44, v.toFixed(2), { a: 'start', c: '--ink', fs: 12 })}`; }).join(''), 'Dyy와 Dxy 상자 필터의 크기 비교');
      stage.replaceChildren(h('div', { class: 'surfw-col' }, fig(`L = ${L}일 때 상자 필터의 프로베니우스 노름`, bars), fig('필터 크기 L (가로축)에 따른 이론값 w(L)', chart)));
      if (ctl('w09')) controls.replaceChildren(UI.segmented(OCT_SIZES.map((v, i) => [i, String(v)]), lIdx, v => { lIdx = v; render(); }, '필터 크기'));
      const sr = sampledRatio();
      explain('4. 0.9는 두 근사 오차의 크기를 맞추는 값',
        'det(H) = L<sub>xx</sub>L<sub>yy</sub> − L<sub>xy</sub>²에서 세 값은 <b>같은 단위</b>여야 합니다. 그런데 상자로 바꾸면 D<sub>yy</sub>는 원래보다 큰 비율로, D<sub>xy</sub>는 작은 비율로 커집니다. 그래서 D<sub>xy</sub>에 보정 가중치 w를 곱해 비율을 맞춥니다. 비율은 필터 전체의 크기인 <b>프로베니우스 노름</b> ‖·‖<sub>F</sub> (모든 칸 제곱합의 제곱근)으로 잽니다.',
        `w = (‖Lxy(1.2)‖F / ‖Lyy(1.2)‖F) · (‖Dyy(9)‖F / ‖Dxy(9)‖F)\n  = (1/√3) · (√90 / √36)\n  = 0.5774 × 1.5811 = 0.912 ≈ 0.9\n\ndet(Happrox) = Dxx·Dyy − (0.9·Dxy)²`,
        [['‖Dyy(9)‖F', '√(30·1² + 15·2²) = √90 = 9.487'], ['‖Dxy(9)‖F', '√(36·1²) = 6'], ['‖Lxy‖/‖Lyy‖', `1/√3 = 0.5774 (9×9 샘플: ${sr.toFixed(4)})`], [`w(L=${L})`, `√((2l−1)/(2l)) = √(${2 * l - 1}/${2 * l}) = ${w.toFixed(4)}`]],
        `연속 가우시안에서는 ‖G<sub>yy</sub>‖² = 3‖G<sub>xy</sub>‖²라서 비율이 1/√3입니다. 상자 쪽 비율은 l에 따라 달라 이론값은 L=9에서 0.912, L=99에서 ${weightFor(33).toFixed(3)}로 조금씩 1에 가까워집니다. 차이가 작아서 SURF는 <b>모든 스케일에서 0.9로 고정</b>합니다. 이 보정은 D<sub>xy</sub>가 det에서 <b>제곱</b>으로 들어가므로 0.9² = 0.81배가 됩니다.`);
    }

    // ---------- 5. integral image ----------
    const IMG8 = (() => { let s = 11; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); return Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => Math.floor(r() * 10))); })();
    const II8 = integral(IMG8);
    function renderIntegral() {
      const fCells = [], iCells = [];
      const fGrid = h('div', { class: 'surfw-grid', role: 'group', 'aria-label': '원본 f. 드래그해서 상자를 고르세요' });
      const iGrid = h('div', { class: 'surfw-grid', role: 'group', 'aria-label': '적분 영상 ii' });
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const fc = h('div', { class: 'surfw-cell', 'data-y': y, 'data-x': x }, String(IMG8[y][x])); fCells.push(fc); fGrid.append(fc);
        const ic = h('div', { class: 'surfw-cell' }, String(II8[y + 1][x + 1]), h('i')); iCells.push(ic); iGrid.append(ic);
      }
      function update() {
        const [y0, x0, y1, x1] = rect, iiAt = (y, x) => (y < 0 || x < 0 ? 0 : II8[y + 1][x + 1]);
        const D = iiAt(y1, x1), B = iiAt(y0 - 1, x1), C = iiAt(y1, x0 - 1), A = iiAt(y0 - 1, x0 - 1);
        let direct = 0; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) direct += IMG8[y][x];
        const corners = { [`${y1},${x1}`]: 'D', [`${y0 - 1},${x1}`]: 'B', [`${y1},${x0 - 1}`]: 'C', [`${y0 - 1},${x0 - 1}`]: 'A' };
        fCells.forEach((c, k) => { const y = k >> 3, x = k & 7; c.classList.toggle('in', y >= y0 && y <= y1 && x >= x0 && x <= x1); });
        iCells.forEach((c, k) => { const y = k >> 3, x = k & 7, lab = corners[`${y},${x}`] || ''; c.className = 'surfw-cell' + (lab ? ' corner c' + lab : ''); c.lastChild.textContent = lab; });
        const n = (y1 - y0 + 1) * (x1 - x0 + 1);
        explain('5. 적분 영상: 상자 합을 네 번 조회로',
          'ii(y,x)는 왼쪽 위 모서리부터 (y,x)까지 직사각형 안 화소의 합입니다. 한 번만 만들어 두면 어떤 상자의 합도 네 모서리 값으로 구합니다. D에서 위쪽 띠 B와 왼쪽 띠 C를 빼면 두 띠가 겹친 A가 두 번 빠지므로 한 번 더합니다.',
          `ii(y,x) = Σ_{y'≤y, x'≤x} f(y',x')\n\n상자 합 = D − B − C + A\n        = ${D} − ${B} − ${C} + ${A} = ${D - B - C + A}`,
          [['상자', `행 ${y0}–${y1}, 열 ${x0}–${x1} (${n}칸)`], ['직접 더한 값', `${direct} (덧셈 ${n - 1}번)`], ['적분 영상', '조회 4번, 덧셈·뺄셈 3번'], ['영상 밖 모서리', y0 === 0 || x0 === 0 ? '값을 0으로 둡니다' : '없음']],
          '그래서 9×9 D<sub>yy</sub>는 <b>(5×9 큰 상자) − 3×(5×3 가운데 상자)</b>로 조회 8번이면 끝나고, 99×99로 키워도 똑같이 8번입니다. 가중치가 상자 안에서 <b>상수</b>여야만 이 방법이 통합니다. 2단계에서 화소마다 다른 값을 상수 상자로 바꾼 이유가 이것입니다.');
      }
      const pick = e => { const el = document.elementFromPoint(e.clientX, e.clientY); return el && el.closest && el.closest('.surfw-cell[data-y]'); };
      fGrid.addEventListener('pointerdown', e => { const c = pick(e); if (!c) return; e.preventDefault(); try { fGrid.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } drag = [+c.dataset.y, +c.dataset.x]; rect = [drag[0], drag[1], drag[0], drag[1]]; update(); });
      fGrid.addEventListener('pointermove', e => { if (!drag) return; const c = pick(e); if (!c) return; const y = +c.dataset.y, x = +c.dataset.x; rect = [Math.min(drag[0], y), Math.min(drag[1], x), Math.max(drag[0], y), Math.max(drag[1], x)]; update(); });
      const end = () => { drag = null; };
      fGrid.addEventListener('pointerup', end); fGrid.addEventListener('pointercancel', end);
      stage.replaceChildren(h('div', { class: 'surfw-row2' }, fig('원본 f — 드래그해서 상자 고르기', fGrid), fig('적분 영상 ii — 조회하는 네 칸', iGrid)));
      const presets = [['3×3 상자', [2, 2, 4, 4]], ['맨 위 줄 포함', [0, 1, 3, 5]], ['전체', [0, 0, 7, 7]]];
      if (ctl('integral')) controls.replaceChildren(...presets.map(([t, r]) => h('button', { class: 'btn', type: 'button', onclick: () => { rect = r.slice(); render(); } }, t)), h('span', { class: 'caption' }, '왼쪽 격자를 끌어서 아무 상자나 고를 수 있습니다.'));
      update();
    }

    // ---------- 6. scale space ----------
    const SCALE_L = [9, 15, 21, 27, 39, 51];
    let blob = null;
    function blobData() {
      if (blob) return blob;
      const img = blobImage(), H = img.length, W = img[0].length, ii = CV.integral(img);
      const maps = SCALE_L.map(L => CV.surfDet(ii, L, H, W));
      const at = maps.map(m => BLOBS.map(b => m[b.y][b.x]));
      blob = { img, H, W, maps, at, max: Math.max(...at.flat()) };
      return blob;
    }
    function renderScale() {
      const bd = blobData(), li = SCALE_L.indexOf(sizeL) < 0 ? 0 : SCALE_L.indexOf(sizeL), L = SCALE_L[li], l = L / 3, sg = 1.2 * L / 9;
      const cvImg = cvs(), cvDet = cvs(), cvMask = cvs();
      const W = 520, H = 220, Lm = 40, R = 14, Tp = 28, B = 30, X = i => Lm + i / (SCALE_L.length - 1) * (W - Lm - R), Y = v => Tp + (1 - v / bd.max) * (H - Tp - B);
      const colors = ['--orange', '--neg', '--green', '--bad'];
      let s = `<line x1="${X(li)}" x2="${X(li)}" y1="${Tp}" y2="${H - B}" style="stroke:var(--faint);stroke-dasharray:4 4"/>`;
      SCALE_L.forEach((v, i) => { s += T(X(i), H - 10, v, { fs: 11 }); });
      s += `<line x1="${Lm}" x2="${W - R}" y1="${H - B}" y2="${H - B}" style="stroke:var(--rule)"/>`;
      BLOBS.forEach((b, k) => {
        const vals = bd.at.map(r => r[k]), best = vals.indexOf(Math.max(...vals));
        s += `<path d="${vals.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('')}" style="fill:none;stroke:var(${colors[k]});stroke-width:2"/>`;
        vals.forEach((v, i) => { s += `<circle cx="${X(i)}" cy="${Y(v)}" r="${i === best ? 6 : 3}" style="fill:var(${colors[k]})"/>`; });
        s += T(X(best), Y(vals[best]) - 10, b.name, { c: colors[k], fs: 12, b: 1 });
      });
      const chart = svg(`0 0 ${W} ${H}`, s, '블롭마다 마스크 크기에 따른 det 응답');
      stage.replaceChildren(h('div', { class: 'surfw-col' },
        h('div', { class: 'surfw-row2 narrow' }, fig(`D${'yy'} ${L}×${L} (l=${l}, 폭 ${2 * l - 1})`, cvMask), h('div', { class: 'surfw-col' }, fig('입력: 크기가 다른 블롭 A·B·C·D', cvImg), fig(`det(H) 응답, L=${L} (σ=${sg.toFixed(1)})`, cvDet))),
        fig('블롭 중심의 det 응답 (가로축: 마스크 크기 L, 큰 점: 그 블롭의 최대)', chart)));
      if (ctl('scale')) controls.replaceChildren(UI.segmented(SCALE_L.map(v => [v, `${v}×${v}`]), L, v => { sizeL = v; render(); }, '마스크 크기'));
      (() => {
        drawMatrix(cvMask, CV.surfMask(L, 'yy'), { vmax: 2 });
        const g = drawGray(cvImg, bd.img, bd.H / bd.W, 255);
        g.ctx.font = `600 12px ${UI.tok('--sans')}`; g.ctx.textAlign = 'center';
        BLOBS.forEach((b, k) => { g.ctx.fillStyle = UI.tok(colors[k]); g.ctx.fillText(b.name, b.x * g.sx, 14); });
        const m = bd.maps[li], dm = Math.max(...m.flat()) || 1, map = m.map(r => r.map(v => v)), { ctx, w, h: ht } = fit(cvDet, bd.H / bd.W);
        const off = document.createElement('canvas'); off.width = bd.W; off.height = bd.H; const oc = off.getContext('2d'), d = oc.createImageData(bd.W, bd.H);
        for (let y = 0; y < bd.H; y++) for (let x = 0; x < bd.W; x++) { const v = map[y][x], c = v >= 0 ? mixc(PAL.bg, PAL.orange, Math.min(1, v / dm) ** 0.6) : mixc(PAL.bg, PAL.neg, Math.min(1, -v / dm) ** 0.6), k = (y * bd.W + x) * 4; d.data[k] = c[0]; d.data[k + 1] = c[1]; d.data[k + 2] = c[2]; d.data[k + 3] = 255; }
        oc.putImageData(d, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(off, 0, 0, w, ht);
        const half = (L - 1) / 2; ctx.strokeStyle = UI.tok('--faint'); ctx.setLineDash([4, 4]); ctx.strokeRect(half * w / bd.W, half * ht / bd.H, (bd.W - 2 * half) * w / bd.W, (bd.H - 2 * half) * ht / bd.H); ctx.setLineDash([]);
      })();
      const peaks = BLOBS.map((b, k) => { const vals = bd.at.map(r => r[k]); return `${b.name}→${SCALE_L[vals.indexOf(Math.max(...vals))]}`; }).join(', ');
      explain('6. 영상은 그대로, 마스크를 키운다',
        'SIFT는 영상을 줄여 가며 같은 필터를 쓰지만, SURF는 영상을 그대로 두고 <b>상자 마스크를 키웁니다</b>. 적분 영상 덕분에 큰 마스크도 비용이 같기 때문입니다. 크기를 바꿔 가며 어떤 블롭이 가장 밝게 반응하는지 보세요.',
        `L = 3l,  σ = 1.2 × L/9\n옥타브 1: 9, 15, 21, 27   (+6)\n옥타브 2: 15, 27, 39, 51  (+12)\n옥타브 3: 27, 51, 75, 99  (+24)\n응답은 면적 L²로 나눠 정규화`,
        [['지금 L', `${L} (l=${l}, σ=${sg.toFixed(1)})`], ['블롭 σ', BLOBS.map(b => `${b.name} ${b.s}`).join(', ')], ['가장 크게 반응한 L', peaks]],
        '왜 6씩 커질까요? 세 띠의 길이 l이 같아야 하고 중심 화소가 있어야(L 홀수) 하므로 띠마다 최소 2화소씩 늘려야 합니다. 3띠 × 2 = <b>6</b>입니다. 그래서 9→15→21→27이고, 다음 옥타브는 증가폭을 두 배(12, 24)로 늘립니다. 점선 밖은 마스크가 영상을 벗어나 계산하지 않은 곳입니다.');
    }

    // ---------- 7. orientation ----------
    let ori = null;
    function oriData() { if (!ori || ori.theta !== theta || ori.noise !== noise) { const patch = orientPatch(theta, noise), pts = haarSamples(patch); ori = { theta, noise, patch, pts, ...bestOrientation(pts) }; } return ori; }
    function renderOrient() {
      const od = oriData(), cur = windowSum(od.pts, phi), best = od.best, cvP = cvs(), cvS = cvs();
      stage.replaceChildren(h('div', { class: 'surfw-row2' }, fig(`특징점 주변 (반지름 6s, s=${ORI_S})`, cvP), fig('하르 응답 (dx, dy) 평면과 60° 창', cvS)));
      const play = h('button', { class: 'btn', type: 'button', onclick: () => spin() }, '창 한 바퀴 돌리기');
      if (ctl('orient')) controls.replaceChildren(REF.phi = UI.slider({ label: '창 방향 φ', min: 0, max: 359, step: 1, value: Math.round(phi), id: 'surfw-phi', fmt: v => v + '°', oninput: v => { phi = v; stopSpin(); render(); } }), play,
        UI.slider({ label: '실제 에지 방향', min: 0, max: 359, step: 5, value: theta, id: 'surfw-th', fmt: v => v + '°', oninput: v => { theta = v; render(); } }),
        UI.slider({ label: '잡음', min: 0, max: 60, step: 5, value: noise, id: 'surfw-nz', oninput: v => { noise = v; render(); } }));
      (() => {
        const g = drawGray(cvP, od.patch, 1), cx = ORI_C * g.sx, cy = ORI_C * g.sy, ctx = g.ctx;
        ctx.strokeStyle = UI.tok('--hl'); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, 6 * ORI_S * g.sx, 0, 2 * Math.PI); ctx.stroke();
        ctx.fillStyle = UI.tok('--hl'); od.pts.forEach(p => { ctx.fillRect(cx + p.i * ORI_S * g.sx - 1, cy + p.j * ORI_S * g.sy - 1, 2, 2); });
        const arrow = (c2, ang, len, col, wd) => { const a = ang * Math.PI / 180, ex = cx + Math.cos(a) * len, ey = cy + Math.sin(a) * len; c2.strokeStyle = col; c2.fillStyle = col; c2.lineWidth = wd; c2.beginPath(); c2.moveTo(cx, cy); c2.lineTo(ex, ey); c2.stroke(); c2.beginPath(); c2.moveTo(ex, ey); c2.lineTo(ex - 9 * Math.cos(a - .4), ey - 9 * Math.sin(a - .4)); c2.lineTo(ex - 9 * Math.cos(a + .4), ey - 9 * Math.sin(a + .4)); c2.fill(); };
        arrow(ctx, best.ang, 6 * ORI_S * g.sx, UI.tok('--orange'), 3);
        // scatter
        const { ctx: s, w } = fit(cvS, 1), c0 = w / 2, mx = Math.max(...od.pts.map(p => Math.hypot(p.dx, p.dy))) || 1, sc = (w / 2 - 14) / mx;
        s.clearRect(0, 0, w, w); s.strokeStyle = UI.tok('--rule'); s.lineWidth = 1; s.beginPath(); s.moveTo(0, c0); s.lineTo(w, c0); s.moveTo(c0, 0); s.lineTo(c0, w); s.stroke();
        s.fillStyle = UI.tok('--muted'); s.font = `11px ${UI.tok('--mono')}`; s.fillText('dx →', w - 36, c0 - 6); s.fillText('dy ↓', c0 + 6, w - 6);
        // polar trace of window-sum length
        const tmax = Math.max(...od.trace) || 1; s.strokeStyle = UI.tok('--faint'); s.setLineDash([3, 3]); s.beginPath();
        od.trace.forEach((v, i) => { const a = i * od.step * Math.PI / 180, r = v / tmax * (w / 2 - 14); const x = c0 + Math.cos(a) * r, y = c0 + Math.sin(a) * r; i ? s.lineTo(x, y) : s.moveTo(x, y); }); s.closePath(); s.stroke(); s.setLineDash([]);
        // window wedge
        const a0 = (phi - 30) * Math.PI / 180, a1 = (phi + 30) * Math.PI / 180; s.fillStyle = UI.tok('--neg'); s.globalAlpha = .13; s.beginPath(); s.moveTo(c0, c0); s.arc(c0, c0, w / 2 - 4, a0, a1); s.closePath(); s.fill(); s.globalAlpha = 1;
        od.pts.forEach(p => { if (!p.dx && !p.dy) return; const a = Math.atan2(p.dy, p.dx) * 180 / Math.PI, inW = Math.abs(angDiff(a, phi)) <= 30; s.fillStyle = UI.tok(inW ? '--neg' : '--faint'); s.beginPath(); s.arc(c0 + p.dx * sc, c0 + p.dy * sc, inW ? 3.2 : 2.4, 0, 2 * Math.PI); s.fill(); });
        const vs = (w / 2 - 14) / tmax;
        const arr2 = (sx2, sy2, col, wd) => { const ex = c0 + sx2 * vs, ey = c0 + sy2 * vs, a = Math.atan2(sy2, sx2); s.strokeStyle = col; s.fillStyle = col; s.lineWidth = wd; s.beginPath(); s.moveTo(c0, c0); s.lineTo(ex, ey); s.stroke(); s.beginPath(); s.moveTo(ex, ey); s.lineTo(ex - 9 * Math.cos(a - .4), ey - 9 * Math.sin(a - .4)); s.lineTo(ex - 9 * Math.cos(a + .4), ey - 9 * Math.sin(a + .4)); s.fill(); };
        arr2(best.sx, best.sy, UI.tok('--orange'), 3); if (cur.len) arr2(cur.sx, cur.sy, UI.tok('--neg'), 2);
      })();
      explain('7. 방향 할당: 하르 응답을 60° 창으로 모은다',
        '특징점 주변 반지름 6s 안에서 s 간격으로 크기 4s인 하르 웨이블릿 응답 dx, dy를 구하고, σ=2s 가우시안으로 가중합니다. 각 응답을 (dx, dy) 평면의 점으로 찍은 뒤 <b>π/3(60°) 부채꼴 창</b>을 돌려 가며 창 안의 벡터를 더합니다. 합 벡터가 가장 긴 방향이 특징점의 방향입니다.',
        `하르 dx = (오른쪽 상자 합) − (왼쪽 상자 합)\n하르 dy = (아래 상자 합) − (위 상자 합)\n→ 상자 두 개라 적분 영상 조회 6번\n\n방향 = argmax_φ ‖ Σ_{창 φ 안} (dx, dy) ‖`,
        [['창 φ', `${Math.round(phi)}° (점 ${cur.n}개, 길이 ${cur.len.toFixed(0)})`], ['가장 긴 합 벡터', `${best.ang.toFixed(1)}° (창 ${best.phi}°)`], ['실제 에지 방향', `${theta}°`], ['표본 점 수', `${od.pts.length}개 (반지름 6s 원 안)`]],
        `주황 화살표가 찾은 방향, 파란 화살표가 지금 창의 합입니다. 점선은 창을 돌릴 때마다의 합 길이입니다. 잡음을 키워도 60° 창이 여러 응답을 모으므로 방향이 크게 흔들리지 않습니다(지금 오차 ${Math.abs(angDiff(best.ang, theta)).toFixed(1)}°). 회전 불변이 필요 없으면 이 단계를 건너뛴 <b>U-SURF</b>를 씁니다.`);
    }
    function stopSpin() { if (anim) cancelAnimationFrame(anim); anim = 0; }
    function spin() {
      stopSpin();
      if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) { phi = oriData().best.phi; REF.phi.set(phi); render(); return; }
      const start = performance.now(), from = phi;
      const step = t => { const k = Math.min(1, (t - start) / 3000); phi = Math.round(from + 360 * k) % 360; if (FRAMES[index].phase !== 'orient' || !panel.isConnected) { anim = 0; return; } REF.phi.set(phi); render(); if (k < 1) anim = requestAnimationFrame(step); else { anim = 0; phi = oriData().best.phi; REF.phi.set(phi); render(); } };
      anim = requestAnimationFrame(step);
    }

    // ---------- 8. descriptor ----------
    function renderDesc() {
      const patch = descPatch(pattern), D = descriptor(patch, contrast, offset), cv = cvs(), sub = D.sub[selSub];
      const names = ['Σdx', 'Σdy', 'Σ|dx|', 'Σ|dy|'], cols = ['--orange', '--neg', '--green', '--bad'];
      const amax = Math.max(1, ...D.sub.flat().map(Math.abs));
      const bars = svg('0 0 300 150', names.map((nm, i) => { const v = sub[i], hgt = Math.abs(v) / amax * 55, y = v >= 0 ? 75 - hgt : 75; return `<rect x="${24 + i * 70}" y="${y}" width="44" height="${Math.max(1, hgt)}" style="fill:var(${cols[i]});fill-opacity:.8"/>${T(46 + i * 70, 146, nm, { c: '--ink', fs: 12 })}${T(46 + i * 70, v >= 0 ? y - 4 : y + hgt + 13, f2(v / 1000, 1) + 'k', { fs: 10.5 })}`; }).join('') + `<line x1="10" x2="290" y1="75" y2="75" style="stroke:var(--rule)"/>`, '선택한 부분 영역의 네 값');
      const umax = Math.max(...D.unit.map(Math.abs)) || 1;
      const strip = svg('0 0 520 120', D.unit.map((v, i) => { const hgt = Math.abs(v) / umax * 52, y = v >= 0 ? 60 - hgt : 60, x = 8 + i * 7.9; return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="6" height="${Math.max(.8, hgt).toFixed(1)}" style="fill:var(${cols[i % 4]});${Math.floor(i / 4) === selSub ? '' : 'fill-opacity:.45'}"/>`; }).join('') + `<line x1="6" x2="514" y1="60" y2="60" style="stroke:var(--rule)"/>`, '정규화한 64차원 기술자');
      stage.replaceChildren(h('div', { class: 'surfw-row2' }, fig('20s 창, 4×4 부분 영역 — 클릭해서 고르기', cv), h('div', { class: 'surfw-col' }, fig(`부분 영역 #${selSub + 1}의 (Σdx, Σdy, Σ|dx|, Σ|dy|)`, bars), fig('64차원 벡터 (단위 길이로 정규화, 진한 막대 = 선택한 영역)', strip))));
      if (ctl('desc')) controls.replaceChildren(UI.segmented([['mixed', '블롭+에지'], ['flat', '균일'], ['stripes', 'x 줄무늬'], ['ramp', 'x로 밝아짐']], pattern, v => { pattern = v; render(); }, '패치 무늬'),
        UI.slider({ label: '대비 ×', min: 0.3, max: 2, step: 0.1, value: contrast, id: 'surfw-ct', fmt: v => v.toFixed(1), oninput: v => { contrast = v; render(); } }),
        UI.slider({ label: '밝기 +', min: -60, max: 60, step: 10, value: offset, id: 'surfw-of', oninput: v => { offset = v; render(); } }));
      cv.addEventListener('click', e => { const r = cv.getBoundingClientRect(), bx = Math.floor((e.clientX - r.left) / r.width * 4), by = Math.floor((e.clientY - r.top) / r.height * 4); if (bx >= 0 && bx < 4 && by >= 0 && by < 4) { selSub = by * 4 + bx; render(); } });
      (() => {
        const shown = patch.map(r => r.map(v => contrast * (v - 128) + 128 + offset)), g = drawGray(cv, shown, 1), c = g.ctx, p = D_PAD * g.sx, q = 20 * D_S * g.sx;
        c.strokeStyle = UI.tok('--hl'); c.lineWidth = 1; c.beginPath(); for (let k = 0; k <= 4; k++) { c.moveTo(p + k * q / 4, p); c.lineTo(p + k * q / 4, p + q); c.moveTo(p, p + k * q / 4); c.lineTo(p + q, p + k * q / 4); } c.stroke();
        const bx = selSub % 4, by = Math.floor(selSub / 4); c.strokeStyle = UI.tok('--orange'); c.lineWidth = 3; c.strokeRect(p + bx * q / 4, p + by * q / 4, q / 4, q / 4);
        c.fillStyle = UI.tok('--hl'); for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) c.fillRect(p + bx * q / 4 + (i * D_S + D_S / 2) * g.sx - 1.5, p + by * q / 4 + (j * D_S + D_S / 2) * g.sy - 1.5, 3, 3);
      })();
      explain('8. 기술자: 4×4 영역 × 4개 값 = 64차원',
        '방향에 맞춰 돌린 20s×20s 창을 4×4 부분 영역으로 나누고, 각 영역에서 5×5개 지점의 하르 응답(크기 2s)을 σ=3.3s 가우시안으로 가중합니다. 영역마다 네 값을 적으면 16 × 4 = <b>64차원</b>입니다. 무늬를 바꿔 네 값이 어떻게 달라지는지 보세요.',
        `v_영역 = ( Σdx, Σdy, Σ|dx|, Σ|dy| )\n기술자 = 16개 v를 이어 붙인 64차원\n마지막에 길이 1로 정규화`,
        [['패치 무늬', { mixed: '블롭 + 대각선 에지', flat: '균일', stripes: 'x 방향 줄무늬', ramp: 'x 방향으로 밝아짐' }[pattern]], ['정규화 전 길이', f2(D.len, 0)], [`영역 #${selSub + 1} (정규화)`, D.unit.slice(selSub * 4, selSub * 4 + 4).map(v => f2(v, 3)).join(', ')]],
        '교재 그림처럼 <b>균일</b>하면 네 값이 모두 0 근처, <b>x 줄무늬</b>는 Σ|dx|만 크고 Σdx는 0 근처(양·음이 상쇄), <b>x로 밝아짐</b>은 Σdx와 Σ|dx|가 함께 큽니다. 부호 합과 절댓값 합을 같이 적어야 이 셋이 구별됩니다. <b>밝기 +</b>를 바꿔도 하르 응답은 차이라서 값이 그대로이고, <b>대비 ×</b>를 바꾸면 길이만 바뀌고 정규화한 벡터는 그대로입니다.');
    }

    // ---------- navigation ----------
    function render() {
      if (!PAL) palette();
      const fr = FRAMES[index];
      tabs.forEach((t, n) => t.setAttribute('aria-pressed', String(PHASES[n][0] === fr.phase)));
      range.value = index; count.textContent = `${index + 1} / ${FRAMES.length}`;
      prev.disabled = index === 0; next.disabled = index === FRAMES.length - 1;
      if (fr.phase !== 'orient') stopSpin();
      ({ hess: renderHess, box: () => renderBox(BOX_STEPS.indexOf(fr.step)), neg2: renderNeg2, w09: renderW09, integral: renderIntegral, scale: renderScale, orient: renderOrient, desc: renderDesc })[fr.phase]();
    }
    function go(n) { index = Math.max(0, Math.min(FRAMES.length - 1, n)); render(); }
    panel.addEventListener('keydown', e => { if (e.target.closest('input, select, textarea')) return; if (e.key === 'ArrowRight') { go(index + 1); e.preventDefault(); } else if (e.key === 'ArrowLeft') { go(index - 1); e.preventDefault(); } });
    let lastW = 0;
    const resize = new ResizeObserver(() => { const w = stage.clientWidth; if (w && Math.abs(w - lastW) > 4) { lastW = w; if (!drag && !anim) render(); } });
    resize.observe(stage);
    const retheme = () => { if (!panel.isConnected) return; palette(); render(); };
    const themeObserver = new MutationObserver(retheme); themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null; mq && mq.addEventListener && mq.addEventListener('change', retheme);
    const removal = new MutationObserver(() => { if (!panel.isConnected) dispose(); }); requestAnimationFrame(() => removal.observe(document.body, { childList: true, subtree: true }));
    function dispose() { stopSpin(); resize.disconnect(); themeObserver.disconnect(); removal.disconnect(); mq && mq.removeEventListener && mq.removeEventListener('change', retheme); }
    render();
    return { panel, dispose, go };
  }

  return { mount, gauss2, boxWeight, grid9, frob, sum, boxNorms, weightFor, sampledRatio, dyyResponse, integral, boxSum, dyyTwoBoxes, blobImage, BLOBS, orientPatch, haarSamples, windowSum, bestOrientation, descPatch, descriptor, FRAMES, OCT_SIZES };
})();
if (typeof module !== 'undefined') module.exports = SurfWalk;
