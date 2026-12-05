// Source-based practice in the grid / intermediate-value format described by the user.
// These are predicted exercise formats, not claims about actual exam questions.
const HandQuiz = (() => {
  const names = {
    binaryGrid: '2강 · 임계값으로 1·0 격자 채우기',
    convCenter: '2강 · 상관과 컨볼루션 비교',
    morphGrid: '2강 · 이진 영상의 팽창 격자',
    derivative: '3강 · 중심점의 가로·세로 미분',
    zeroCross: '3강 · 네 방향의 영교차 판정',
    nmsCenter: '3강 · 비최대 억제에서 남는 값',
    cannyGrid: '3강 · 이력 임계값으로 에지 연결',
    hessianGrid: '4강 · 3×3에서 헤시안과 두 점수',
    hessianValues: '4강 · 미분값으로 식 4.12·4.13 계산',
    susanGrid: '4강 · SUSAN의 1·0 격자와 C',
    siftNeighbors: '4강 · DoG 세 격자의 극값 판정',
    siftScale: '4강 · 스케일 간격과 옥타브 축소',
    integralGrid: '4강 · 적분 영상 격자와 사각형 합',
    kmeansHand: '5강 · 2차원 k-means 배정과 중심 갱신',
    quadtreeHand: '5강 · 4진 트리의 0·1·2 채우기',
    mstHand: '5강 · 두 영역을 합칠지 계산',
    ncutHand: '5강 · cut·assoc·ncut 계산',
    meanShiftHand: '5강 · 창 안의 평균으로 이동',
    watershedHand: '5강 · 큐 순서와 유역 번호',
    graphcutHand: '5강 · 경로별 흐름과 최소 절단',
    graphcutEdges: '5강 · 3×3 그래프의 에지 개수',
    graphcutTerminal: '5강 · S와 T에 연결된 가중치',
    graphcutPair: '5강 · 이웃 화소의 가중치',
    graphcutCost: '5강 · 절단 비용과 화소의 분류',
  };
  const byModule = {
    otsu: ['binaryGrid'], conv: ['convCenter'], morph: ['morphGrid'], deriv: ['derivative'],
    zc: ['zeroCross'], sobel: ['nmsCenter'], canny: ['cannyGrid'],
    hessian: ['hessianGrid', 'hessianValues'], susan: ['susanGrid'], sift: ['siftNeighbors', 'siftScale'], surf: ['integralGrid'],
    kmeans: ['kmeansHand'], splitmerge: ['quadtreeHand'], mst: ['mstHand'], ncut: ['ncutHand'],
    meanshift: ['meanShiftHand'], watershed: ['watershedHand'], graphcut: ['graphcutEdges', 'graphcutTerminal', 'graphcutPair', 'graphcutCost', 'graphcutHand'],
  };
  const chapter = type => names[type]?.slice(0, 1);
  const show = n => Number(n.toFixed(6)).toString();
  function gridAnswers(q, grid, extra = [], labels = []) {
    const positions = [];
    grid.forEach((row, y) => row.forEach((v, x) => { if (v !== null) positions.push([y, x]); }));
    q.answerGrid = { rows: grid.length, cols: grid[0].length, positions };
    q.answers = positions.map(([y, x]) => grid[y][x]).concat(extra);
    q.labels = positions.map(([y, x]) => `${y + 1}행 ${x + 1}열`).concat(labels);
    q.solutionGrids = [{ title: '정답 격자', cells: grid }];
  }
  function generate(type, difficulty = 'easy', rng = Math.random) {
    const int = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
    const q = { type, title: names[type], prompt: '', given: '', answers: [], labels: [], steps: [], grids: [], chapter: chapter(type), predicted: true };
    const mat = (r, c, lo, hi) => Array.from({ length: r }, () => Array.from({ length: c }, () => int(lo, hi)));
    if (type === 'binaryGrid') {
      const a = mat(4, 4, 0, 9), T = int(3, 6), output = a.map(row => row.map(v => +(v >= T)));
      q.prompt = `임계값 T=${T}입니다. 밝기가 T 이상이면 1, T 미만이면 0으로 바꾸어 아래 빈 격자를 채우세요. T와 같은 값도 1입니다.`;
      q.grids = [{ title: '원본 밝기', cells: a }]; gridAnswers(q, output);
      q.steps = [`각 칸에서 밝기 ≥ ${T}인지 비교합니다.`, ...output.map((r, y) => `${y + 1}행 결과: ${r.join(' ')}`)];
    } else if (type === 'convCenter') {
      const a = [int(1, 5), int(1, 5), int(6, 9)], u = [2, 0, 1];
      q.prompt = '한 행의 중심점에 마스크 [2, 0, 1]을 적용합니다. (가) 마스크를 뒤집지 않는 상관의 출력, (나) 마스크를 뒤집는 컨볼루션의 출력을 구하세요. 가우시안과 경계 처리는 필요 없습니다.';
      q.grids = [{ title: '입력 행 · 가운데가 중심', cells: [a], center: [0, 1] }, { title: '주어진 마스크', cells: [u] }];
      q.answers = [2 * a[0] + a[2], a[0] + 2 * a[2]]; q.labels = ['상관 출력', '컨볼루션 출력'];
      q.steps = [`상관: ${a[0]}×2 + ${a[1]}×0 + ${a[2]}×1 = ${q.answers[0]}`, `컨볼루션: 마스크를 [1, 0, 2]로 뒤집습니다. ${a[0]}×1 + ${a[1]}×0 + ${a[2]}×2 = ${q.answers[1]}`];
    } else if (type === 'morphGrid') {
      const a = Array.from({ length: 5 }, () => Array(5).fill(0));
      a[int(1, 3)][int(1, 3)] = 1;
      q.prompt = '구조 요소는 중심을 포함하는 십자형입니다. 구조 요소 안에 1이 하나라도 있으면 출력이 1인 팽창을 수행하세요. 원본의 가운데 3×3 위치에 해당하는 출력만 채우세요. 영상 경계까지 계산하지 않습니다.';
      q.grids = [{ title: '원본 5×5', cells: a }, { title: '구조 요소 · 1인 칸만 사용', cells: [[0, 1, 0], [1, 1, 1], [0, 1, 0]] }];
      const dirs = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
      const out = Array.from({ length: 3 }, (_, y) => Array.from({ length: 3 }, (_, x) => +dirs.some(([j, i]) => a[y + 1 + j][x + 1 + i])));
      gridAnswers(q, out); q.steps = ['원본의 2~4행, 2~4열을 차례로 중심에 둡니다. 십자형 다섯 칸 중 1이 있으면 출력은 1입니다.', ...out.map((r, y) => `출력 ${y + 1}행: ${r.join(' ')}`)];
    } else if (type === 'derivative') {
      const a = mat(3, 3, 0, 9), dx = a[1][2] - a[1][0], dy = a[2][1] - a[0][1];
      q.prompt = '가운데 점의 dx, dy를 구하세요. x는 오른쪽, y는 아래쪽으로 증가합니다. 교재의 [-1, 0, 1]을 사용하며 나누기 2는 하지 않습니다. 원본 밝기 한 칸의 값과 미분값을 구분하세요.';
      q.grids = [{ title: '원본 밝기', cells: a, center: [1, 1] }]; q.answers = [dx, dy]; q.labels = ['dx', 'dy'];
      q.steps = [`dx = 오른쪽 − 왼쪽 = ${a[1][2]} − ${a[1][0]} = ${dx}`, `dy = 아래쪽 − 위쪽 = ${a[2][1]} − ${a[0][1]} = ${dy}`];
    } else if (type === 'zeroCross') {
      const a = mat(3, 3, -5, 5), T = 4;
      const pairs = [[[1, 2], [1, 0]], [[2, 1], [0, 1]], [[0, 2], [2, 0]], [[0, 0], [2, 2]]];
      const pass = pairs.map(([[y, x], [j, i]]) => +(a[y][x] * a[j][i] < 0 && Math.abs(a[y][x] - a[j][i]) > T));
      q.prompt = '가우시안 라플라시안 결과가 주어졌습니다. 중심을 사이에 둔 네 쌍에서 부호가 반대이고 차이의 절댓값이 T=4보다 클 때 1, 아니면 0을 쓰세요. 이 문제에서는 네 쌍 중 두 쌍 이상이 통과해야 중심을 에지(1)로 판정합니다. 0은 양수·음수 어느 쪽도 아닙니다.';
      q.grids = [{ title: 'LoG 결과 · 원본 밝기가 아님', cells: a, center: [1, 1] }]; q.answers = [...pass, +(pass.reduce((s, v) => s + v, 0) >= 2)];
      q.labels = ['동–서 통과 (1/0)', '남–북 통과 (1/0)', '북동–남서 통과 (1/0)', '북서–남동 통과 (1/0)', '중심 에지 여부 (1/0)'];
      q.steps = pairs.map(([[y,x],[j,i]], n) => `${q.labels[n]}: 두 값 ${a[y][x]}, ${a[j][i]}, |차이|=${Math.abs(a[y][x]-a[j][i])} → ${pass[n]}`);
      q.steps.push(`통과 ${pass.reduce((s,v)=>s+v,0)}쌍 → 중심 결과 ${q.answers[4]}`);
    } else if (type === 'nmsCenter') {
      const a = mat(3, 3, 1, 9), vertical = rng() < .5;
      const pair = vertical ? [a[0][1], a[2][1]] : [a[1][0], a[1][2]], c = a[1][1];
      const keep = c > pair[0] && c > pair[1];
      q.prompt = `비최대 억제를 적용하기 전의 에지 강도입니다. 중심점의 경사 방향은 ${vertical ? '세로(90도)' : '가로(0도)'}입니다. 그 방향의 양쪽 이웃 두 개와 비교하세요. 중심이 둘 모두보다 클 때만 원래 강도를 유지하고, 아니면 0으로 억제합니다.`;
      q.grids = [{ title: '에지 강도', cells: a, center: [1, 1] }]; q.answers = [pair[0], pair[1], keep ? c : 0]; q.labels = ['첫 비교값 (위 또는 왼쪽)', '둘째 비교값 (아래 또는 오른쪽)', '억제 후 중심값'];
      q.steps = [`${vertical ? '위·아래' : '왼쪽·오른쪽'} ${pair.join(', ')}만 비교합니다. 나머지 여섯 이웃은 이 방향 비교에 사용하지 않습니다.`, `${c} > ${pair[0]} 그리고 ${c} > ${pair[1]}: ${keep ? '참' : '거짓'} → 출력 ${q.answers[2]}`];
    } else if (type === 'cannyGrid') {
      q.prompt = '비최대 억제가 끝난 에지 강도입니다. 강한 에지는 값 > 8, 연결 후보는 값 > 3입니다. 강한 에지에서 시작해 8방향으로 이어지는 후보만 1로 남기세요. 바깥 테두리는 검사하지 않고 0으로 둡니다. 3행 3열에서 대각선으로도 연결할 수 있습니다.';
      // Two weak components; only the one touching a strong pixel survives.
      const b = Array.from({length:7},()=>Array(7).fill(0)); b[1][1]=9;b[1][2]=5;b[2][3]=4;b[4][1]=5;b[5][1]=4;
      const out=Array.from({length:7},()=>Array(7).fill(0)), queue=[[1,1]];
      while(queue.length){const [y,x]=queue.shift();if(out[y][x])continue;out[y][x]=1;for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const yy=y+j,xx=x+i;if(yy>0&&xx>0&&yy<6&&xx<6&&b[yy][xx]>3&&!out[yy][xx])queue.push([yy,xx]);}}
      q.prompt = q.prompt.replace('3행 3열에서 대각선으로도 연결할 수 있습니다.','대각선으로도 연결할 수 있습니다. 원본 2~6행, 2~6열의 결과만 빈 5×5에 쓰세요.');
      q.grids=[{title:'에지 강도 7×7 · 테두리는 0',cells:b}];const inner=out.slice(1,6).map(r=>r.slice(1,6));gridAnswers(q,inner);
      q.steps=['강한 에지는 원본 (2행, 2열)의 9입니다.','9 → 오른쪽 5 → 대각선 아래의 4가 연결됩니다.','원본 5~6행의 왼쪽 약한 에지는 강한 에지와 이어지지 않아 제거합니다.'];
    } else if (type === 'hessianGrid' || type === 'hessianValues') {
      let yy,xx,yx;
      if(type==='hessianGrid'){
        const a=mat(3,3,1,12);yy=a[2][1]-2*a[1][1]+a[0][1];xx=a[1][2]-2*a[1][1]+a[1][0];yx=(a[2][2]-a[2][0]-a[0][2]+a[0][0])/4;
        q.prompt='가우시안 스무딩이 끝난 3×3 밝기 격자입니다. 가운데 점의 dyy, dxx, dyx를 구하고 H=[[dyy,dyx],[dyx,dxx]]를 만드세요. 이어서 식 (4.12)의 det(H)와 식 (4.13)의 trace(H)를 구하세요. x는 오른쪽, y는 아래쪽입니다. 픽셀 간격은 1입니다.\ndyy=아래−2×중심+위, dxx=오른쪽−2×중심+왼쪽, dyx=(오른쪽 아래−왼쪽 아래−오른쪽 위+왼쪽 위)/4.';
        q.grids=[{title:'스무딩이 끝난 밝기 L · 중심 한 점만 계산',cells:a,center:[1,1]}];q.answers=[yy,xx,yx];q.labels=['dyy','dxx','dyx'];
        q.steps=[`dyy=${a[2][1]}−2×${a[1][1]}+${a[0][1]}=${yy}`,`dxx=${a[1][2]}−2×${a[1][1]}+${a[1][0]}=${xx}`,`dyx=(${a[2][2]}−${a[2][0]}−${a[0][2]}+${a[0][0]})/4=${show(yx)}`];
      }else{
        yy=int(-5,5);xx=int(-5,5);yx=int(-3,3);
        q.prompt='가우시안 계산과 미분은 이미 끝났습니다. 주어진 값으로 헤시안 H를 구성하고, 식 (4.12)와 식 (4.13)의 두 점수를 각각 구하세요. 해리스의 −k·trace² 항을 붙이지 않습니다.';
        q.given=`dyy=${yy}, dxx=${xx}, dyx=${yx}`;
      }
      const det=yy*xx-yx*yx,lap=yy+xx;q.answers.push(det,lap);q.labels.push('식 4.12: det(H)','식 4.13: trace(H)');
      q.steps.push(`H=[[${yy},${yx}],[${yx},${xx}]]`,`det(H)=(${yy})×(${xx})−(${show(yx)})²=${show(det)}`,`trace(H)=${yy}+(${xx})=${lap}. 두 값은 일반적으로 다릅니다.`);
    } else if (type === 'susanGrid') {
      const mask=[[0,0,1,1,1,0,0],[0,1,1,1,1,1,0],[1,1,1,1,1,1,1],[1,1,1,1,1,1,1],[1,1,1,1,1,1,1],[0,1,1,1,1,1,0],[0,0,1,1,1,0,0]];
      const vals=[20,89,90,95,100,105,110,111],a=mask.map(row=>row.map(m=>m?vals[int(0,vals.length-1)]:null));a[3][3]=100;
      const bits=a.map(row=>row.map(v=>v===null?null:+(Math.abs(v-100)<=10))),area=bits.flat().reduce((s,v)=>s+(v||0),0),C=area<=18?37-area:0;
      q.prompt='SUSAN 원형 마스크의 중심 밝기는 100입니다. t1=10, t2=18, q=37로 둡니다. |밝기−100|≤10인 칸은 1, 나머지는 0으로 채우세요. ·은 마스크 밖이며 중심점도 포함합니다. 이어서 1의 개수(USAN 넓이)와 C를 구하세요. C는 넓이≤18이면 37−넓이, 그렇지 않으면 0입니다.';
      q.grids=[{title:'원형 마스크 안의 밝기 · 중심 100',cells:a,center:[3,3]}];gridAnswers(q,bits,[area,C],['USAN 넓이','특징 점수 C']);
      q.steps=['밝기가 90 이상 110 이하일 때 1입니다. 경계값 90, 110과 중심 100도 1입니다.',`행별 1의 수: ${bits.map(r=>r.reduce((s,v)=>s+(v||0),0)).join(' + ')} = ${area}`,`${area}≤18은 ${area<=18?'참':'거짓'} → C=${C}`];
    } else if(type==='siftNeighbors'){
      const ds=[mat(3,3,-8,8),mat(3,3,-8,8),mat(3,3,-8,8)],kind=int(0,2);ds[1][1][1]=kind===0?10:kind===1?-10:0;
      if(kind===2){ds[0][0][0]=-5;ds[2][2][2]=5;}
      const c=ds[1][1][1],nb=ds.flatMap((g,d)=>g.flatMap((row,y)=>row.filter((_,x)=>!(d===1&&y===1&&x===1))));
      const lower=nb.filter(v=>v<c).length,higher=nb.filter(v=>v>c).length,res=lower===26?1:higher===26?-1:0;
      q.prompt='이웃한 세 스케일의 DoG 값입니다. 가운데 영상의 중심 X를 자신을 제외한 26개와 비교하세요. X보다 작은 이웃 수, 큰 이웃 수, 판정 코드를 쓰세요. 최대=1, 최소=−1, 둘 다 아님=0입니다. 같은 값이 하나라도 있으면 엄격한 극값으로 인정하지 않습니다.';
      q.grids=ds.map((cells,d)=>({title:['작은 스케일 DoG','현재 DoG · 중심 X','큰 스케일 DoG'][d],cells,center:d===1?[1,1]:undefined}));q.answers=[lower,higher,res];q.labels=['X보다 작은 이웃 수','X보다 큰 이웃 수','판정 코드 (1/−1/0)'];
      q.steps=[`X=${c}. 이웃은 9+8+9=26개입니다.`,`작은 이웃 ${lower}개, 큰 이웃 ${higher}개, 같은 이웃 ${26-lower-higher}개입니다.`,`판정: ${res===1?'지역 최대':res===-1?'지역 최소':'극값이 아님'} → ${res}`];
    } else if(type==='siftScale'){
      q.prompt='SIFT에서 σ0=1.6, k=2^(1/3)입니다. (가) k를 세 번 곱한 뒤 누적 σ, (나) 그 영상을 가로·세로 절반으로 축소한 뒤 새 픽셀 기준 σ, (다) σ=1.6인 영상을 바로 절반으로 축소했을 때 새 σ를 구하세요.';
      q.given='σ(i+1)=k·σ(i), k³=2\n축소 후 σ새=σ기존/2';q.answers=[3.2,1.6,.8];q.labels=['세 단계 뒤 누적 σ','3.2에서 절반 축소한 뒤 σ','1.6에서 절반 축소한 뒤 σ'];q.steps=['1.6×k³=1.6×2=3.2','새 한 픽셀은 기존 두 픽셀 간격 → 3.2/2=1.6','1.6에서 바로 줄이면 1.6/2=0.8입니다.'];
    } else if(type==='integralGrid'){
      const a=mat(4,4,0,5),ii=Array.from({length:5},()=>Array(5).fill(0));
      for(let y=1;y<=4;y++)for(let x=1;x<=4;x++)ii[y][x]=a[y-1][x-1]+ii[y-1][x]+ii[y][x-1]-ii[y-1][x-1];
      const sum=ii[3][4]-ii[1][4]-ii[3][1]+ii[1][1];
      q.prompt='각 칸에 원본의 왼쪽 위부터 그 칸까지의 누적합을 채워 적분 영상을 만드세요. 이어서 원본의 2~3행, 2~4열인 사각형의 밝기 합을 네 모서리 누적합으로 구하세요. 행·열 번호는 1부터 시작합니다. 적분 영상의 0행과 0열은 모두 0이라고 가정합니다.';
      q.grids=[{title:'원본 4×4',cells:a}];gridAnswers(q,ii.slice(1).map(r=>r.slice(1)),[sum],['원본 2~3행·2~4열의 합']);
      q.steps=['S(y,x)=I(y,x)+S(y−1,x)+S(y,x−1)−S(y−1,x−1)',`사각형 합=S(3,4)−S(1,4)−S(3,1)+S(1,1)=${ii[3][4]}−${ii[1][4]}−${ii[3][1]}+${ii[1][1]}=${sum}`];
    } else if(type==='kmeansHand'){
      const t=int(0,3),X=[[1,1],[2,1],[1,2],[6,5],[7,6],[6,6]].map(p=>p.map(v=>v+t)),centers=[X[0],X[1]],dist=(p,c)=>p.reduce((s,v,i)=>s+(v-c[i])**2,0);
      const assign=C=>X.map(p=>dist(p,C[0])<=dist(p,C[1])?1:2),update=A=>[1,2].map(k=>[0,1].map(d=>X.filter((_,i)=>A[i]===k).reduce((s,p)=>s+p[d],0)/A.filter(v=>v===k).length));
      const a1=assign(centers),c1=update(a1),a2=assign(c1),c2=update(a2);
      q.prompt='2차원 점을 k=2로 군집화합니다. 초기 중심은 A와 B입니다. 제곱 유클리드 거리로 비교하고, 동률이면 군집 1에 배정하세요. (가) 1회차 각 점의 군집 번호, (나) 갱신한 두 중심, (다) 2회차 배정 후 갱신한 두 중심을 쓰세요. 분수로 답해도 됩니다.';
      q.given=X.map((p,i)=>`${'ABCDEF'[i]}=(${p.join(', ')})`).join('\n');q.answers=[...a1,...c1.flat(),...c2.flat()];q.labels=[...'ABCDEF'].map(p=>`1회차 ${p}의 군집`).concat(['1회차 z1.x','1회차 z1.y','1회차 z2.x','1회차 z2.y','2회차 z1.x','2회차 z1.y','2회차 z2.x','2회차 z2.y']);
      q.tolerance=0.00051;q.steps=[`1회차 배정 A~F: ${a1.join(', ')}`,`1회차 중심: ${c1.map(p=>p.map(show).join(', ')).join(' / ')}`,`2회차 배정 A~F: ${a2.join(', ')}`,`2회차 중심: ${c2.map(p=>p.map(show).join(', ')).join(' / ')}. 다음 배정에서는 소속이 바뀌지 않습니다.`];
    } else if(type==='quadtreeHand'){
      q.prompt='4×4 이진 영상의 4진 트리를 쓰세요. 원본에서 1은 흰색입니다. 트리의 코드는 0=전부 검정, 1=섞여서 더 나눔, 2=전부 흰색입니다. 자식 순서는 오른쪽 위 → 오른쪽 아래 → 왼쪽 아래 → 왼쪽 위입니다.';
      q.grids=[{title:'이진 영상',cells:[[0,0,1,1],[0,0,1,1],[0,1,0,0],[1,1,0,0]]}];q.answers=[1,2,0,1,0,2,2,2,0];q.labels=['루트','루트의 오른쪽 위','루트의 오른쪽 아래','루트의 왼쪽 아래','루트의 왼쪽 위','왼쪽 아래 블록의 오른쪽 위','왼쪽 아래 블록의 오른쪽 아래','왼쪽 아래 블록의 왼쪽 아래','왼쪽 아래 블록의 왼쪽 위'];
      q.steps=['루트는 섞여 있으므로 1입니다.','네 블록의 코드는 순서대로 2, 0, 1, 0입니다.','왼쪽 아래 [0 1; 1 1]만 더 나눕니다. 지정한 순서의 코드는 2, 2, 2, 0입니다.'];
    } else if(type==='mstHand'){
      const k=int(1,5),size1=3,size2=2,intra1=1,intra2=2,cross=[int(1,5),6,8],diff=Math.min(...cross),tau1=k/size1,tau2=k/size2,m=Math.min(intra1+tau1,intra2+tau2),D=+(diff>m);
      q.prompt=`두 영역의 크기와 MST 내부 최대 에지가 주어졌습니다. k=${k}입니다. τ=k/|C|, mult_intra=min(intra(C1)+τ1, intra(C2)+τ2)를 사용하세요. D=(diff>mult_intra)이면 1(따로 둠), 아니면 0(합침)을 쓰세요. diff는 두 영역을 잇는 에지 중 최솟값입니다.`;
      q.given=`|C1|=3, intra(C1)=1\n|C2|=2, intra(C2)=2\n영역 사이 에지: ${cross.join(', ')}`;q.answers=[diff,tau1,tau2,m,D];q.labels=['diff','τ1','τ2','mult_intra','D (1/0)'];q.tolerance=0.00051;
      q.steps=[`diff=min(${cross.join(',')})=${diff}`,`τ1=${k}/3, τ2=${k}/2`,`mult_intra=min(1+${show(tau1)},2+${show(tau2)})=${show(m)}`,`${diff}>${show(m)}은 ${D?'참':'거짓'} → ${D?'따로 둠':'합침'}`];
    } else if(type==='ncutHand'){
      const a=int(2,6),b=int(1,4),c=int(1,4),d=int(2,6),cut=b+c,A=2*a+cut,B=2*d+cut;
      q.prompt='무방향 그래프의 에지 가중치가 주어졌습니다. C1={v1,v2}, C2={v3,v4}입니다. cut은 두 영역을 가로지르는 에지를 한 번씩 더합니다. assoc(C1,V)는 C1에 속한 각 정점에서 전체 그래프로 나가는 가중치 합입니다. C1 내부 에지는 양 끝점에서 세므로 두 번 반영됩니다. ncut=cut/assoc(C1,V)+cut/assoc(C2,V)를 구하세요.';
      q.given=`v1—v2: ${a}\nv1—v3: ${b}\nv2—v4: ${c}\nv3—v4: ${d}\n그 외 에지는 없음`;q.svg=(()=>{const P={1:[90,50],2:[90,150],3:[290,50],4:[290,150]},E=[[1,2,a,0],[1,3,b,1],[2,4,c,1],[3,4,d,0]];let g=`<svg viewBox="0 0 380 200" width="380" role="img" aria-label="C1={v1,v2}, C2={v3,v4} 그래프. 점선 에지가 cut">`;g+=`<rect x="40" y="18" width="100" height="164" rx="14" fill="color-mix(in srgb, var(--orange) 12%, transparent)" stroke="var(--orange)" stroke-dasharray="4 3"/><text x="90" y="196" text-anchor="middle" font-size="13" fill="var(--ink)">C1</text>`;g+=`<rect x="240" y="18" width="100" height="164" rx="14" fill="color-mix(in srgb, var(--neg) 12%, transparent)" stroke="var(--neg)" stroke-dasharray="4 3"/><text x="290" y="196" text-anchor="middle" font-size="13" fill="var(--ink)">C2</text>`;g+=`<line x1="190" y1="8" x2="190" y2="192" stroke="var(--bad)" stroke-width="2" stroke-dasharray="6 4"/>`;E.forEach(([p,q2,w,isCut])=>{const[x1,y1]=P[p],[x2,y2]=P[q2],mx=(x1+x2)/2,my=(y1+y2)/2;g+=`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${isCut?'var(--bad)':'var(--ink)'}" stroke-width="${isCut?3:2}" ${isCut?'stroke-dasharray="7 4"':''}/><rect x="${mx-13}" y="${my-11}" width="26" height="22" rx="5" fill="var(--surface)" stroke="var(--rule)"/><text x="${mx}" y="${my+5}" text-anchor="middle" font-size="14" font-weight="600" fill="var(--ink)">${w}</text>`;});[1,2,3,4].forEach(v=>{const[x,y]=P[v];g+=`<circle cx="${x}" cy="${y}" r="20" fill="${v<3?'color-mix(in srgb, var(--orange) 45%, var(--surface))':'color-mix(in srgb, var(--neg) 40%, var(--surface))'}" stroke="var(--ink)"/><text x="${x}" y="${y+5}" text-anchor="middle" font-size="14" font-weight="600" fill="var(--ink)">v${v}</text>`;});return g+`</svg>`;})();q.answers=[cut,A,B,cut/A+cut/B];q.labels=['cut','assoc(C1,V)','assoc(C2,V)','ncut (분수 또는 소수 셋째 자리 이상)'];q.tolerance=0.00051;
      q.steps=[`cut=${b}+${c}=${cut}`,`assoc(C1,V)=(${a}+${b})+(${a}+${c})=${A}`,`assoc(C2,V)=(${d}+${b})+(${d}+${c})=${B}`,`ncut=${cut}/${A}+${cut}/${B}=${show(cut/A+cut/B)}`];
    } else if(type==='meanShiftHand'){
      q.prompt='샘플 {0,1,1.5,2,5,6}에서 y0=0으로 시작합니다. 반경 h=1인 창 [y−1,y+1]의 경계도 포함합니다. 창 안 샘플들의 평균으로 이동하세요. 1회 이동값 y1, 2회 이동값 y2, 수렴값을 구하세요. 밀도 계산 문제가 아니라 위치를 갱신하는 문제입니다.';
      q.given='샘플: 0, 1, 1.5, 2, 5, 6\ny0=0, h=1';q.answers=[.5,5/6,5/6];q.labels=['y1','y2','수렴 위치'];q.tolerance=.00051;q.steps=['y0의 창 [-1,1]에는 {0,1} → y1=0.5','y1의 창 [-0.5,1.5]에는 {0,1,1.5} → y2=2.5/3=5/6','y2의 창에도 같은 세 샘플이 있으므로 평균이 바뀌지 않아 5/6에서 수렴합니다.'];
    } else if(type==='watershedHand'){
      q.prompt='1차원 에지 강도에서 최저점 위치 1과 5를 각각 유역 1과 2로 초기화합니다. 이웃은 좌우만 봅니다. 번호 없는 이웃을 큐에 넣고, 에지 강도가 가장 작은 위치부터 꺼냅니다. 번호가 있는 이웃 유역이 하나면 그 번호, 둘이면 댐(0)을 씁니다. 큐에서 꺼내는 다섯 위치와 최종 번호 격자를 쓰세요. 위치 번호는 0부터 시작합니다.';
      q.grids=[{title:'에지 강도 · 위치 0~6',cells:[[3,0,2,6,4,0,1]]}];if(typeof wsTerrainSVG==='function')q.svg=wsTerrainSVG([3,0,2,6,4,0,1],[1,5]);q.answers=[6,2,0,4,3,1,1,1,0,2,2,2];q.labels=['첫 번째 꺼낸 위치','두 번째 꺼낸 위치','세 번째 꺼낸 위치','네 번째 꺼낸 위치','다섯 번째 꺼낸 위치',...Array.from({length:7},(_,i)=>`최종 위치 ${i}의 번호`)];q.steps=['초기 큐: 위치6(강도1), 위치2(2), 위치0(3), 위치4(4).','위치2를 꺼내면 위치3(강도6)이 큐에 추가됩니다. 꺼낸 순서는 6,2,0,4,3입니다.','위치3은 유역1과 유역2를 모두 만나 댐(0)입니다. 최종: 1 1 1 0 2 2 2'];
    } else if(type==='graphcutEdges'){
      q.prompt='절단하기 전에 그래프의 연결선을 세세요.\n① 화소끼리 잇는 선 ② S에 닿는 선 ③ T에 닿는 선 ④ 세 개수를 더한 값\n격자에서 O는 물체로, B는 배경으로 지정한 화소입니다. 나머지는 미지정입니다. 상하좌우로 이웃한 화소끼리 선 하나를 그립니다. 각 화소에서 S와 T에도 선을 하나씩 그립니다.';
      q.grids=[{title:'3×3 영상 · O는 물체, B는 배경',cells:[[2,'8 O',3],[2,7,9],[1,1,'2 B']]}];
      q.answers=[12,9,9,30];q.labels=['화소 사이 에지 수','S에 연결된 에지 수','T에 연결된 에지 수','전체 에지 수'];
      q.steps=['가로 에지는 한 행에 2개씩 3행이므로 6개입니다.','세로 에지도 한 열에 2개씩 3열이므로 6개입니다. 화소 사이 에지는 모두 12개입니다.','화소 9개가 S와 T에 각각 연결되므로 9개씩입니다.','전체 에지는 12+9+9=30개입니다.'];
    } else if(type==='graphcutTerminal'){
      const bg=int(1,4),obj=int(1,4);
      q.prompt='가운데 화소 p에 연결된 두 선의 절단 비용을 구하세요.\n① p–S 비용은 배경을 조건으로 한 확률을 사용합니다. ② p–T 비용은 물체를 조건으로 한 확률을 사용합니다.\n격자의 O와 B는 이미 지정되어 있습니다. p는 미지정입니다. 아래 확률은 문제에서 주어집니다. 각각 −λ·ln(확률)을 계산하세요. ln(e⁻ᵏ)=−k입니다.';
      q.grids=[{title:'O는 물체, B는 배경, p는 미지정',cells:[[2,'8 O',3],[2,'7 p',9],[1,1,'2 B']]}];
      q.given=`P(7|background)=e^(-${bg})\nP(7|object)=e^(-${obj})\nλ=1`;q.answers=[bg,obj];q.labels=['w(p,S)','w(p,T)'];
      q.steps=[`w(p,S)=−ln(e^(−${bg}))=${bg}. 이 선을 끊으면 p는 T 쪽에 남아 배경이 됩니다.`,`w(p,T)=−ln(e^(−${obj}))=${obj}. 이 선을 끊으면 p는 S 쪽에 남아 물체가 됩니다.`, '주어진 값은 조건부 확률입니다. 계산한 가중치는 절단 비용입니다.'];
    } else if(type==='graphcutPair'){
      const same=rng()<.5, p=int(2,7),qv=same?p:p+1;
      q.prompt='이웃한 p와 q를 잇는 선의 절단 비용을 구하세요.\n① 두 명암값의 차이를 제곱한 뒤 −(차이의 제곱)/(2σ²)를 계산하세요. 이 값이 지수입니다.\n② e를 그 지수만큼 거듭제곱한 뒤 거리 d를 곱하세요. 이 값이 w(p,q)입니다.\np와 q는 미지정입니다. exp(0)=1, exp(−1/2)≈0.6065입니다.';
      q.given=`f(p)=${p}, f(q)=${qv}\nσ=1, d(p,q)=1`;q.answers=[same?0:-.5,same?1:Math.exp(-.5)];q.labels=['지수의 값','w(p,q)'];q.tolerance=.0001;
      q.steps=[`명암 차이의 제곱: (${p}−${qv})²=${same?0:1}`,`지수=−${same?0:1}/(2×1²)=${same?0:-.5}`,`w(p,q)=exp(${same?0:-.5})×1≈${same?'1':'0.6065'}. 이 값은 두 화소 사이를 끊는 비용입니다.`];
    } else if(type==='graphcutCost'){
      const a=int(1,4),b=int(1,4),c=int(1,4),d=int(1,4),edge=int(1,4);
      const costs=[b+d,b+c+edge,a+d+edge,a+c];
      q.prompt='p와 q를 물체 쪽 S 또는 배경 쪽 T에 놓는 네 가지 경우의 비용을 비교하세요.\n① 둘 다 물체 ② p만 물체 ③ q만 물체 ④ 둘 다 배경 ⑤ 앞 네 비용 중 가장 작은 값\n예를 들어 p를 물체 쪽에 놓으면 p–T가 경계를 가로지릅니다. 각 배치에서 경계를 가로지르는 선만 골라 가중치를 더하세요. p와 q는 처음에 미지정입니다.';
      q.given=`w(p,S)=${a}, w(p,T)=${b}\nw(q,S)=${c}, w(q,T)=${d}\nw(p,q)=${edge}`;
      q.answers=[...costs,Math.min(...costs)];q.labels=['p·q 모두 물체','p 물체, q 배경','p 배경, q 물체','p·q 모두 배경','최소 절단 비용'];
      q.steps=[`둘 다 물체: p–T와 q–T를 끊어 ${b}+${d}=${costs[0]}`,`p 물체, q 배경: p–T, q–S, p–q를 끊어 ${b}+${c}+${edge}=${costs[1]}`,`p 배경, q 물체: p–S, q–T, p–q를 끊어 ${a}+${d}+${edge}=${costs[2]}`,`둘 다 배경: p–S와 q–S를 끊어 ${a}+${c}=${costs[3]}`,`네 비용 중 최솟값은 ${Math.min(...costs)}입니다. 같은 최솟값이 있으면 최소 절단이 여러 개입니다.`];
    } else if(type==='graphcutHand'){
      const s=int(1,3);q.prompt='아래의 세 경로로 순서대로 흐름을 보내세요.\n①~③ 각 경로에서 이번에 보낸 양 ④ 세 번 보낸 양의 합 ⑤ S만 왼쪽에 둘 때 S에서 오른쪽으로 나가는 선의 용량 합\n한 경로에 보낼 수 있는 양은 그 경로에서 가장 작게 남은 용량입니다. 보낸 양을 경로의 각 선에서 빼고 다음 경로를 계산하세요.';
      q.given=`s→a: ${3*s}, s→b: ${2*s}\na→b: ${s}, a→t: ${2*s}, b→t: ${3*s}\n경로 순서: s→a→t / s→b→t / s→a→b→t`;if(typeof gcNetSVG==='function')q.svg=gcNetSVG({sa:3*s,sb:2*s,ab:s,at:2*s,bt:3*s},true);q.answers=[2*s,2*s,s,5*s,5*s];q.labels=['첫 경로의 추가 흐름','둘째 경로의 추가 흐름','셋째 경로의 추가 흐름','최대 흐름','절단 용량'];q.steps=[`용량: s→a ${3*s}, s→b ${2*s}, a→b ${s}, a→t ${2*s}, b→t ${3*s}. 규칙: 한 경로로 보낼 양 = 그 경로 에지들의 "남은 용량" 중 최솟값(병목). 보낸 만큼 남은 용량에서 뺍니다.`,
`① s→a→t: min(s→a ${3*s}, a→t ${2*s}) = ${2*s} 보냄 → 남은 용량 s→a ${s}, a→t 0`,
`② s→b→t: min(s→b ${2*s}, b→t ${3*s}) = ${2*s} 보냄 → 남은 용량 s→b 0, b→t ${s}`,
`③ s→a→b→t: 원래 용량이 아니라 남은 용량으로 봅니다 → min(s→a ${s}, a→b ${s}, b→t ${s}) = ${s} 보냄 → 모두 0`,
`최대 흐름 = ${2*s} + ${2*s} + ${s} = ${5*s}`,
`절단 {s}|{a,b,t}가 자르는 에지는 s에서 나가는 s→a, s→b → 용량 ${3*s} + ${2*s} = ${5*s}. 최대 흐름 = 절단 용량이므로 이 절단이 최소 절단입니다.`,
`교안식 흐름/용량: s→a ${3*s}/${3*s}, s→b ${2*s}/${2*s}, a→b ${s}/${s}, a→t ${2*s}/${2*s}, b→t ${3*s}/${3*s} — 모두 포화(흐름 = 용량). 위 그림 참고.`];if(typeof gcNetSVG==='function')q.solutionSvg=gcNetSVG({sa:`${3*s}/${3*s}`,sb:`${2*s}/${2*s}`,ab:`${s}/${s}`,at:`${2*s}/${2*s}`,bt:`${3*s}/${3*s}`},true);
    } else throw new Error(`Unknown hand exercise: ${type}`);
    q.steps=q.steps.map(s=>s.replace('입니다.입니다.','입니다.'));
    return q;
  }
  function attach(root, m) {
    const topics=byModule[m.id];if(!topics)return;
    const {h}=UI;
    const graphcutIntro = m.id === 'graphcut' ? h('div', {class:'card', style:'margin: 1rem 0;'},
      h('h3', {}, '문제 풀기 전: 그래프에서 에지 찾기'),
      h('p', {}, '아래는 2×2 영상을 그래프로 바꾼 예시입니다. 사용자가 명암값 8인 오른쪽 위 화소를 물체 O로 지정했다고 가정합니다. 명암값 3인 오른쪽 아래 화소는 배경 B로 지정했다고 가정합니다. 나머지 두 화소는 아직 미지정입니다. 숫자는 각 화소의 명암값입니다. 원은 화소를 나타내는 노드입니다.'),
      h('div', {style:'overflow-x:auto;', html:`<svg viewBox="0 0 480 240" role="img" aria-labelledby="gc-intro-title gc-intro-desc" style="display:block;width:100%;max-width:480px;min-width:310px;height:auto"><title id="gc-intro-title">2×2 영상의 그래프</title><desc id="gc-intro-desc">화소 네 개가 가로와 세로로 연결되어 있습니다. 각 화소는 S와 T에도 연결됩니다. 8은 물체 O, 3은 배경 B로 지정되어 있습니다. 7과 2는 미지정입니다.</desc><g stroke="var(--rule)" stroke-width="2"><line x1="70" y1="120" x2="190" y2="65"/><line x1="70" y1="120" x2="190" y2="175"/><line x1="70" y1="120" x2="300" y2="65"/><line x1="70" y1="120" x2="300" y2="175"/><line x1="410" y1="120" x2="190" y2="65"/><line x1="410" y1="120" x2="190" y2="175"/><line x1="410" y1="120" x2="300" y2="65"/><line x1="410" y1="120" x2="300" y2="175"/></g><g stroke="var(--ink)" stroke-width="3"><line x1="190" y1="65" x2="300" y2="65"/><line x1="190" y1="175" x2="300" y2="175"/><line x1="190" y1="65" x2="190" y2="175"/><line x1="300" y1="65" x2="300" y2="175"/></g><g fill="var(--surface)" stroke="var(--ink)" stroke-width="2"><circle cx="70" cy="120" r="22"/><circle cx="410" cy="120" r="22"/><circle cx="190" cy="65" r="20"/><circle cx="300" cy="65" r="20"/><circle cx="190" cy="175" r="20"/><circle cx="300" cy="175" r="20"/></g><g fill="var(--ink)" font-size="16" text-anchor="middle" font-weight="700"><text x="70" y="126">S</text><text x="410" y="126">T</text><text x="190" y="71">7</text><text x="300" y="71">8</text><text x="190" y="181">2</text><text x="300" y="181">3</text></g><g fill="var(--ink)" font-size="14" text-anchor="middle"><text x="245" y="53">w(p,q)</text><text x="190" y="29">p</text><text x="300" y="29">q · O</text><text x="330" y="202">B</text><text x="70" y="158">물체 쪽</text><text x="410" y="158">배경 쪽</text><text x="245" y="220">굵은 선: 화소 사이 에지</text></g></svg>`}),
      h('p', {}, '선 하나가 에지 하나입니다. 굵은 선은 상하좌우로 이웃한 두 화소를 연결합니다. 예를 들어 7과 8을 잇는 선이 에지입니다. 대각선으로 이웃한 화소는 이 예시에서 연결하지 않습니다.'),
      h('p', {}, '옅은 선은 화소와 S 또는 T를 연결합니다. 화소 7은 S와 T에 각각 선 하나로 연결되어 있습니다. 이처럼 모든 화소에 S와 T를 잇는 선이 각각 하나씩 있습니다.'),
      h('p', {}, 'w(p,q)는 화소 p와 q 사이의 에지를 끊는 비용입니다. w(p,S)는 p와 S 사이의 에지를 끊는 비용입니다. w(p,T)는 p와 T 사이의 에지를 끊는 비용입니다. 화소 안의 7과 8은 명암값이며, 이 비용과 다릅니다.'),
      h('p', {}, '예를 들어 p와 S를 잇는 선이 절단되면 p는 T 쪽에 남습니다. 그러면 p는 배경으로 분류됩니다. 이때 끊은 선의 비용은 w(p,S)입니다.'),
      h('p', {class:'caption'}, '여기서 에지는 그래프의 연결선입니다. 밝기가 급격히 변하는 영상의 에지와 구별하세요. 이 예시에는 화소 사이 에지가 가로 2개와 세로 2개로 총 4개 있습니다.')
    ) : null;
    const section=h('section',{class:'card predicted-practice',id:`hand-${m.id}-section`,'aria-label':'격자로 푸는 예상 문제'},h('h2',{},`${m.title} · 손계산 문제`),
      h('p',{class:'note'},'실제 기출이나 출제 확정 문제가 아닙니다. 사용자가 설명한 시험 형식에 맞춰, 이 단원의 교재 내용으로 만든 손계산 연습입니다. 가우시안 결과나 필요한 미분값은 문제에서 제공합니다.'),
      ...(graphcutIntro ? [graphcutIntro] : []),
      QUIZ.panel(topics,topics[0],`hand-${m.id}`));
    root.append(section);
    const jump=h('button',{type:'button',class:'btn',onclick:()=>{section.scrollIntoView({block:'start'});section.querySelector('select').focus({preventScroll:true});}},`${m.title} 문제 풀기 ↓`);
    const header=root.querySelector('.mod-head');
    if(header)header.after(h('div',{class:'card hq-jump'},jump,h('p',{class:'caption'},'작은 격자를 보고 직접 계산하세요. 답을 입력한 뒤 채점과 풀이를 확인할 수 있습니다.')));
  }
  return { names, byModule, chapter, generate, attach };
})();
if (typeof module !== 'undefined') module.exports = HandQuiz;
