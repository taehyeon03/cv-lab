// Chapter 5 exam focus: what to be able to do by hand, plus one practice problem per algorithm page.
// 1-D edge strength as a terrain bar chart; the given minima get a basin number and water (shared with hand problems)
function wsTerrainSVG(e, minima) {
  const n = e.length, cw = 40, base = 170, unit = 18, W = n * cw + 50, mx = Math.max(...e);
  let g = `<svg viewBox="0 0 ${W} 215" width="${W}" role="img" aria-label="에지 강도를 높이로 세운 지형. 최저점에 유역 번호">`;
  for (let lv = 1; lv <= mx; lv++) g += `<line x1="34" x2="${W - 6}" y1="${base - lv * unit}" y2="${base - lv * unit}" stroke="var(--rule)" stroke-dasharray="2 4"/><text x="28" y="${base - lv * unit + 4}" text-anchor="end" font-size="10" fill="var(--muted)">${lv}</text>`;
  e.forEach((v, i) => {
    const x = 40 + i * cw, h = Math.max(v * unit, 3), b = minima.indexOf(i);
    g += `<rect x="${x}" y="${base - h}" width="${cw - 6}" height="${h}" fill="#a08a6a" opacity="0.85"/>`;
    if (b >= 0) g += `<rect x="${x}" y="${base - h - 16}" width="${cw - 6}" height="16" fill="#3b82f6" opacity="0.75"/><text x="${x + (cw - 6) / 2}" y="${base - h - 22}" text-anchor="middle" font-size="12" font-weight="600" fill="#1d4ed8">유역${b + 1}</text>`;
    g += `<text x="${x + (cw - 6) / 2}" y="${base - h + (v ? 15 : -4)}" text-anchor="middle" font-size="13" font-weight="600" fill="${v ? '#fff' : 'var(--ink)'}">${b >= 0 ? '' : v}</text>`;
    g += `<text x="${x + (cw - 6) / 2}" y="${base + 16}" text-anchor="middle" font-size="12" fill="var(--muted)">${i}</text>`;
  });
  g += `<line x1="34" x2="${W - 6}" y1="${base}" y2="${base}" stroke="var(--ink)"/><text x="40" y="${base + 34}" font-size="11" fill="var(--muted)">아래 숫자 = 위치, 막대 높이·숫자 = 에지 강도, 파란 물 = 처음 번호를 받는 최저점(높이 0)</text>`;
  return g + '</svg>';
}
// small s–a–b–t flow network for graph-cut hand problems; caps = {sa, sb, ab, at, bt}; cut draws the {s}|{a,b,t} line
function gcNetSVG(c, cut, arrow = 'gcah') {
  const P = { s: [50, 110], a: [200, 45], b: [200, 175], t: [350, 110] };
  const E = [['s', 'a', c.sa], ['s', 'b', c.sb], ['a', 'b', c.ab], ['a', 't', c.at], ['b', 't', c.bt]];
  let g = `<svg viewBox="0 0 400 220" width="400" role="img" aria-label="소스 s, 싱크 t, 노드 a, b의 방향 그래프와 용량"><defs><marker id="${arrow}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--ink)"/></marker></defs>`;
  if (cut) g += `<path d="M118 10 C 125 80, 125 140, 118 210" fill="none" stroke="var(--bad)" stroke-width="2.5" stroke-dasharray="7 5"/><text x="128" y="206" font-size="12" fill="var(--bad)">절단 {s} | {a, b, t}</text>`;
  E.forEach(([u, v, w]) => {
    const [x1, y1] = P[u], [x2, y2] = P[v], d = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / d, uy = (y2 - y1) / d;
    const sx = x1 + ux * 22, sy = y1 + uy * 22, ex = x2 - ux * 24, ey = y2 - uy * 24, mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    g += `<line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="var(--ink)" stroke-width="2" marker-end="url(#${arrow})"/>`;
    const bw = String(w).length > 2 ? 44 : 28; g += `<rect x="${mx - bw / 2}" y="${my - 12}" width="${bw}" height="22" rx="5" fill="var(--surface)" stroke="var(--rule)"/><text x="${mx}" y="${my + 4}" text-anchor="middle" font-size="14" font-weight="600" fill="var(--ink)">${w}</text>`;
  });
  Object.entries(P).forEach(([k, [x, y]]) => {
    const fill = k === 's' ? 'color-mix(in srgb, var(--orange) 45%, var(--surface))' : k === 't' ? 'color-mix(in srgb, var(--neg) 40%, var(--surface))' : 'var(--surface-2)';
    g += `<circle cx="${x}" cy="${y}" r="20" fill="${fill}" stroke="var(--ink)"/><text x="${x}" y="${y + 5}" text-anchor="middle" font-size="15" font-weight="600" fill="var(--ink)">${k}</text>`;
  });
  g += `<text x="50" y="148" text-anchor="middle" font-size="11" fill="var(--muted)">소스(물체)</text><text x="350" y="148" text-anchor="middle" font-size="11" fill="var(--muted)">싱크(배경)</text>`;
  return g + '</svg>';
}
const EXAM5 = {
  otsu2: {
    points: [
      '임계값 두 개를 써서 밝기를 세 구간으로 나눕니다. 부류 간 분산이 가장 큰 임계값 쌍을 찾습니다.',
      '단일 임계값을 쓰는 오츄와 비교해 보세요.',
    ],
    q: '이중 임계값 오츄가 2장의 오츄와 다른 점을 두 가지 쓰시오.',
    a: '① 임계값이 1개(T)가 아니라 2개(T₁ < T₂)라서 영상을 두 부류가 아닌 <b>세 부류</b>로 나눈다.<br>② 가능한 (T₁, T₂) 쌍을 모두 시도해 <b>부류 간 분산이 최대</b>인 쌍을 고른다. 기준(분산 최대화)은 2장과 같고 탐색할 조합만 늘어난다.',
  },
  kmeans: {
    points: [
      '각 점에서 모든 중심까지 <b>유클리드 거리</b>를 구합니다. 아래 연습에서는 2차원 점을 사용합니다.',
      '배정 → 평균으로 중심 갱신 → 배정이 안 바뀌면 종료, 이 반복을 표로 끝까지 따라갈 수 있어야 합니다.',
      '비교만 할 때는 √를 씌우지 않은 <b>제곱 거리</b>로 비교해도 같은 결과가 나옵니다.',
    ],
    q: '점 A(1,1), B(2,1), C(1,2), D(6,5), E(7,6), F(6,6)을 k = 2로 군집화하시오. 초기 중심은 z₁ = A, z₂ = B. 각 회차의 배정과 새 중심을 쓰고, 몇 회차에 끝나는지 쓰시오.',
    a: '1회차: z₁=(1,1), z₂=(2,1) → A, C는 z₁ / B, D, E, F는 z₂ (C: 제곱거리 1 vs 2)<br>새 중심 z₁ = (1, 1.5), z₂ = ((2+6+7+6)/4, (1+5+6+6)/4) = (5.25, 4.5)<br>2회차: B(2,1) → z₁까지 1+0.25 = 1.25, z₂까지 10.56+12.25 ≈ 22.8 → <b>B가 z₁로 이동</b><br>새 중심 z₁ = (4/3, 4/3), z₂ = (19/3, 17/3)<br>3회차: 배정 변화 없음 → <b>종료</b>. 최종 {A, B, C}, {D, E, F}',
  },
  splitmerge: {
    points: [
      '작은 이진 영상에서 <b>4진 트리</b>를 그려 보세요. 이웃한 두 영역을 합칠 때는 합친 영역의 균일성을 검사합니다.',
      '그림 대신 숫자로 표시합니다: <b>0 = 검정, 1 = 섞임(회색, 더 나눔), 2 = 흰색</b>.',
      '자식 순서는 <b>시계 방향</b>으로 일정하게 씁니다. 이 사이트는 1 = 오른쪽 위, 2 = 오른쪽 아래, 3 = 왼쪽 아래, 4 = 왼쪽 위입니다.',
    ],
    q: '다음 4×4 이진 영상(1 = 흰색)의 4진 트리를 0/1/2 숫자로 그리시오. 자식 순서는 오른쪽 위 → 오른쪽 아래 → 왼쪽 아래 → 왼쪽 위.<pre class="mono">0 0 1 1\n0 0 1 1\n0 1 0 0\n1 1 0 0</pre>',
    a: '<pre class="mono">루트: 1 (섞임)\n ├ 오른쪽 위   2 (전부 흰색)\n ├ 오른쪽 아래 0 (전부 검정)\n ├ 왼쪽 아래   1 (섞임) → 2, 2, 2, 0\n └ 왼쪽 위     0 (전부 검정)</pre>왼쪽 아래 블록은 <span class="mono">[0 1 / 1 1]</span>이라 한 번 더 나눕니다. 오른쪽 위(1) = 2, 오른쪽 아래(1) = 2, 왼쪽 아래(1) = 2, 왼쪽 위(0) = 0.',
  },
  graph53: {
    points: [
      '위치 사이의 거리로 이웃을 정합니다. 예제 5-1은 상하좌우만 연결합니다.',
      '식 (5.5)에서 이웃의 명암 차이 d가 작을수록 유사도 e⁻ᵈ가 커집니다. 이웃이 아니면 거리는 ∞이고 유사도는 0입니다.',
    ],
    q: '2×2 영상의 윗줄은 2, 5입니다. 아랫줄은 2, 8입니다. 왼쪽 위부터 행을 따라 v₀~v₃으로 부릅니다. 4-이웃을 쓸 때 v₀에서 v₁, v₂, v₃으로 가는 거리와 유사도를 각각 구하세요.',
    a: '오른쪽은 |2−5|=3입니다. 아래쪽은 |2−2|=0입니다. 대각선은 이웃에 속하지 않습니다. 따라서 거리는 (3, 0, ∞)이고 유사도는 (e⁻³, 1, 0)입니다.',
  },
  mst: {
    points: [
      '두 연결요소가 주어지면 <b>intra → τ = k/|C| → mult_intra → diff → D</b> 순서로 손계산해 "적절히 분할되었는가"를 판정할 수 있어야 합니다.',
      'diff는 MST가 아니라 <b>두 영역을 잇는 에지 중 최솟값</b>입니다.',
      '<b>k가 커지면</b> mult_intra가 커져서 D가 참(따로 둠)이었던 쌍도 거짓(합침)이 될 수 있습니다. k의 역할을 말로 설명할 수 있어야 합니다.',
    ],
    q: '예제 5-1 격자에서 C₁ = {v2, v3, v4}(값 2, 2, 2), C₂ = {v9, v14}(값 1, 1)일 때 k = 1과 k = 4 각각에 대해 D(C₁, C₂)를 구하시오.',
    a: 'intra(C₁) = 0, intra(C₂) = 0, diff = |v4 − v9| = |2 − 1| = 1<br>k = 1: mult_intra = min(0 + 1/3, 0 + 1/2) = 1/3 → 1 > 1/3 → <b>D 참 (따로 둔다)</b><br>k = 4: mult_intra = min(4/3, 2) = 4/3 → 1 ≤ 4/3 → <b>D 거짓 (합친다)</b>',
  },
  ncut: {
    points: [
      '그림 5-11의 Wu의 cut(분할선 ①, ②) 계산과 <b>assoc 손계산</b>을 직접 해 볼 수 있어야 합니다.',
      'cut만 쓰면 <b>작은 조각을 선호</b>한다는 한계, ncut이 assoc로 나눠 그 한계를 고친다는 흐름을 설명할 수 있어야 합니다.',
      'P/NP 이야기나 고유값으로 근사해를 구하는 과정은 개념만 보면 됩니다.',
    ],
    q: '그림 5-11의 C에서 C₁ = {v7, v11, v12, v13}, C₂ = {v17, v18}로 나눌 때 cut, assoc(C₁, C), assoc(C₂, C), ncut을 구하고 분할선 ①(ncut ≈ 0.558)과 비교하시오.',
    a: '잘리는 에지: v12–v17(6), v13–v18(8) → cut = 14<br>assoc(C₁, C) = v7 7 + v11 8 + v12 27 + v13 14 = 56<br>assoc(C₂, C) = v17 14 + v18 16 = 30<br>ncut = 14/56 + 14/30 = 0.25 + 0.467 ≈ <b>0.717</b> → ①(0.558)보다 크므로 ①이 더 좋은 분할',
  },
  meanshift: {
    points: [
      '교안의 평평한 커널은 <b>[x−h, x+h]</b>에서 양쪽 경계를 포함합니다. 1차원에서 파젠 창의 값은 p(x) = (창 안의 표본 수)/(n·h)입니다.',
      '<b>민시프트 한 걸음</b>: 창 안 샘플의 평균으로 y를 옮기고, 더 이상 안 움직이면 멈춥니다. 1차원으로 손계산합니다.',
      '민시프트는 군집 수를 미리 정하지 않습니다. 분포의 모양을 가정하지 않는 비모수 방법입니다. 1차원 예제에서는 대역폭 h로 이웃을 정합니다.',
      '식 (5.20)에서는 화소를 (y, x, L, u, v)로 표현합니다. 위치와 색에 각각 다른 대역폭을 적용합니다.',
    ],
    q: '샘플 {0, 1, 1.5, 2, 5, 6}, h = 1(창: |x − xᵢ| ≤ 1), d = 1. (가) p(1)을 구하시오. (나) y₀ = 0에서 시작한 민시프트의 이동을 수렴할 때까지 쓰시오.',
    a: '(가) 창 [0, 2] 안: 0, 1, 1.5, 2 → 4개 → p(1) = 4/(6·1) = <b>2/3</b><br>(나) y₀ = 0: 창 [−1, 1] → {0, 1} → 평균 0.5<br>y₁ = 0.5: 창 [−0.5, 1.5] → {0, 1, 1.5} → 평균 2.5/3 ≈ 0.833<br>y₂ ≈ 0.833: 창 [−0.17, 1.83] → 같은 {0, 1, 1.5} → 평균 그대로 → <b>수렴 (≈ 0.833)</b>',
  },
  watershed: {
    points: [
      '각 단계에서 큐에 넣은 위치와 꺼낸 위치를 적어 보세요. 꺼낸 화소가 어느 번호를 받는지도 기록하세요.',
      '최저 영역마다 번호를 붙이고 바깥 이웃을 큐에 넣습니다. 강도가 가장 낮은 화소부터 꺼냅니다. 이미 번호를 받은 이웃의 번호가 모두 같으면 그 번호를 붙입니다. 서로 다른 번호가 만나면 댐으로 남깁니다. 새 이웃을 중복 없이 큐에 넣습니다.',
    ],
    q: '1차원 에지 강도 e = [3, 0, 2, 6, 4, 0, 1, 7, 5, 0, 8] (위치 0~10). 큐에서 꺼내는 순서와 각 위치의 결과(유역 번호 또는 댐)를 쓰시오.<div class="quiz-figure">' + wsTerrainSVG([3, 0, 2, 6, 4, 0, 1, 7, 5, 0, 8], [1, 5, 9]) + '</div>',
    a: '최저점: 위치 1 → 유역1, 5 → 유역2, 9 → 유역3<br>처음 큐(작은 순): 6(1), 2(2), 0(3), 4(4), 8(5), 10(8)<br>6 → 유역2, 7(7) 삽입 / 2 → 유역1, 3(6) 삽입 / 0 → 유역1 / 4 → 유역2 / 8 → 유역3 / 3 → 이웃이 유역1·2 → <b>댐</b> / 7 → 이웃이 유역2·3 → <b>댐</b> / 10 → 유역3<br>결과: <span class="mono">1 1 1 댐 2 2 2 댐 3 3 3</span>',
  },
  snake: {
    points: [
      '세 에너지가 곡선에 미치는 영향을 비교해 보세요.',
      '곡률 에너지 = 점들을 안쪽으로 모아 곡선을 매끄럽게, 연속성 에너지 = 점 사이 간격을 고르게 유지, 영상 에너지 = 에지(밝기 변화가 큰 곳)에 달라붙게.',
      '9개 후보 화소의 세 에너지 값이 <b>주어지면</b>, 더해서 <b>최솟값인 위치</b>로 점이 이동한다는 것을 고를 수 있어야 합니다.',
    ],
    q: '스네이크 한 점의 9개 후보 위치에서 (연속성 + 곡률 + 영상) 에너지 합이 아래와 같다. 이 점은 어디로 이동하는가?<pre class="mono">        왼쪽  가운데  오른쪽\n위      0.9   0.7    1.2\n가운데  0.3   0.8    1.0\n아래    0.6   0.5    1.1</pre>',
    a: '합이 가장 작은 곳은 0.3인 <b>가운데 줄 왼쪽</b> → 점이 <b>왼쪽으로 한 칸</b> 이동합니다. 가운데(현재 위치) 0.8보다 작으므로 이동이 일어납니다.',
  },
  graphcut: {
    points: [
      '중간 노드로 들어온 흐름과 나간 흐름의 합은 같아야 합니다. <b>최대 흐름</b>은 S에서 실제로 보낸 총량의 최댓값입니다. T로 들어가는 용량의 합은 상한입니다.',
      '최대 흐름을 구한 뒤 잔여 그래프에서 S로부터 도달할 수 있는 노드를 S 쪽에 둡니다. 원래 그래프에서 <b>S 쪽에서 T 쪽으로 가는 에지의 용량</b>을 합하면 최소 절단 비용이 됩니다.',
      '영상 분할에서는 물체로 지정한 화소를 S에 강하게 연결합니다. 배경으로 지정한 화소는 T에 강하게 연결합니다. 그림 5-21은 큰 용량의 예로 100을 씁니다.',
    ],
    q: '용량: s→a 3, s→b 2, a→b 1, a→t 2, b→t 3. 최대 흐름과 최소 절단을 구하시오.<div class="quiz-figure">' + gcNetSVG({ sa: 3, sb: 2, ab: 1, at: 2, bt: 3 }, false) + '</div>',
    a: '경로 s→a→t: 2, s→b→t: 2, s→a→b→t: 1 → <b>최대 흐름 5</b><br>최소 절단: {s} | {a, b, t} → 끊는 에지 s→a(3) + s→b(2) = <b>5</b> (최대 흐름과 같음)',
  },
};
