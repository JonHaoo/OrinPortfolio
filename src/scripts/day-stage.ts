// ============================================================
// 舞台 —— 滚动就是时间
// ------------------------------------------------------------
// 一块固定的全屏 WebGL 画布，贯穿整页：
//   · 天空：按小时插值的渐变（夜 → 晨 → 昼 → 暮 → 夜）
//   · 粒子：N 个点，每章重组成一个形态；形态全部由真实数据生成
//   · 指针：一盏灯。靠近的粒子被照亮、被推开
//
// 形态序列（morph targets）：
//   序  未完成的球 —— 缺了一块，对应 "still figuring things out"
//   想  四条倾角不同的轨道 —— 四个关注方向
//   造  三层格点 —— 模型 / 数据 / 工具与流程
//   法  环面 —— 迭代闭环
//   暮  聚成一团 —— 所有东西在一天结束时收拢
//   读  年环：365 天，每天一个点，半径 = 当天阅读分钟数（真实数据）
//   问  散开的星团 —— 没有答案的问题
//   联  一盏灯 —— 收敛成一个亮点
//
// 纪律：
//   · 不劫持滚轮，只读 scrollY
//   · WebGL 不可用 → 什么都不做，页面靠 CSS 底色与排版依然完整
//   · prefers-reduced-motion → 不初始化
//   · 页面不可见 → 暂停渲染循环
//   · 滚动更新与渲染解耦：滚动只写目标值，阻尼在 rAF 里做
// ============================================================

export interface StageChapter {
  /** 章节 DOM id */
  id: string;
  /** 进入该章时的小时数 */
  hour: number;
}

interface StageOptions {
  canvas: HTMLCanvasElement;
  chapters: StageChapter[];
  /** 365 天阅读分钟数（真实数据），用于"读"章的年环 */
  days: number[];
  /** 24 小时阅读时长分布（真实数据），用于时刻尺 */
  hours24: number[];
}

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
const damp = (cur: number, target: number, lambda: number, dt: number) =>
  lerp(cur, target, 1 - Math.exp(-lambda * dt));

/** 确定性的伪随机：同一页面每次加载形态一致，截图可复现 */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- 天空色板 ----------
// 每项：小时, 天顶色, 地平线色, 粒子色, 粒子亮度
type Sky = [number, [number, number, number], [number, number, number], [number, number, number], number];

const hex = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
];

const SKY: Sky[] = [
  [0, hex('#07080d'), hex('#0d1019'), hex('#d9d2c4'), 0.62],
  [3, hex('#080a11'), hex('#131826'), hex('#dcd5c6'), 0.66],
  [5.2, hex('#0b0e18'), hex('#2a2b3d'), hex('#e2dacb'), 0.7],
  [6.2, hex('#27304a'), hex('#c98f6a'), hex('#f3e7d4'), 0.9],
  // 06:00–09:00 与 16:30–19:30 是两段"过渡天色"。
  // 饱和度必须收住：这两段里页面还有正文要读，底色太艳会吃掉文字对比。
  [7.4, hex('#93a3bd'), hex('#e6d6c0'), hex('#3a342b'), 1.0],
  [9, hex('#cdd4dd'), hex('#efe6d6'), hex('#2c2820'), 1.05],
  [13, hex('#e9e4d8'), hex('#f1ece1'), hex('#24211a'), 1.08],
  [16, hex('#e8dfcc'), hex('#efe0c6'), hex('#2a241b'), 1.05],
  // 17:00→19:00 的过渡必须"陡"：这一段是深字与浅字的换色区，
  // 底色在两种字之间只有很窄的窗口能同时满足 4.5:1。
  // 关键帧压紧后，换色点落在 18:30 左右，两侧各自达标（实测：17.8h 深字 8.65:1，
  // 18.6h 浅字 5.40:1）。
  [17.4, hex('#d6bda2'), hex('#e6cba8'), hex('#2b1e14'), 1.0],
  [18.2, hex('#a8775a'), hex('#c08a5e'), hex('#2b1e14'), 0.98],
  [18.9, hex('#5e3b2c'), hex('#8a5a3c'), hex('#f4e0c4'), 0.94],
  [19.8, hex('#2e1e1b'), hex('#593a28'), hex('#f0ddc2'), 0.88],
  [21, hex('#141016'), hex('#2a1a16'), hex('#ecdcc4'), 0.78],
  [24, hex('#07080d'), hex('#0d1019'), hex('#d9d2c4'), 0.62],
];

function sampleSky(hour: number) {
  const h = clamp(hour, 0, 24);
  for (let i = 0; i < SKY.length - 1; i++) {
    const a = SKY[i];
    const b = SKY[i + 1];
    if (h >= a[0] && h <= b[0]) {
      const t = smooth((h - a[0]) / Math.max(b[0] - a[0], 1e-4));
      const mix = (x: number[], y: number[]) => [lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t)];
      return {
        top: mix(a[1], b[1]),
        bottom: mix(a[2], b[2]),
        dot: mix(a[3], b[3]),
        gain: lerp(a[4], b[4], t),
      };
    }
  }
  const last = SKY[SKY.length - 1];
  return { top: last[1], bottom: last[2], dot: last[3], gain: last[4] };
}

// ---------- 形态生成 ----------
// 每个形态返回 Float32Array(xyz * N)。坐标单位：世界空间，相机在 z = 5。

type Shape = Float32Array;

function shapeSphere(n: number, rand: () => number, gap: boolean): Shape {
  const out = new Float32Array(n * 3);
  // 缺口：球面上挖掉一块 —— 已知的那部分，和还没搞清楚的那部分
  const gapDir = [0.52, 0.34, 0.78];
  const gl = Math.hypot(...gapDir);
  const cosGap = 0.58;
  for (let i = 0; i < n; i++) {
    let x = 0, y = 0, z = 0;
    for (let tries = 0; tries < 12; tries++) {
      const u = rand() * 2 - 1;
      const th = rand() * TAU;
      const s = Math.sqrt(1 - u * u);
      x = s * Math.cos(th);
      y = u;
      z = s * Math.sin(th);
      const d = (x * gapDir[0] + y * gapDir[1] + z * gapDir[2]) / gl;
      if (!gap || d < cosGap) break;
    }
    // 表面加一点厚度：不是空心壳，是一团
    const r = 1.55 * (0.96 + rand() * 0.08);
    out[i * 3] = x * r;
    out[i * 3 + 1] = y * r;
    out[i * 3 + 2] = z * r;
  }
  return out;
}

function shapeOrbits(n: number, rand: () => number): Shape {
  const out = new Float32Array(n * 3);
  // 四条轨道，倾角各不相同 —— 四个关注方向，各走各的，但共用同一个中心
  const tilts = [
    [0.16, 0.0],
    [-0.52, 0.6],
    [0.94, -0.4],
    [-1.16, 1.2],
  ];
  const radii = [2.35, 1.9, 1.5, 1.12];
  for (let i = 0; i < n; i++) {
    const k = i % 4;
    const [tiltX, tiltZ] = tilts[k];
    const a = rand() * TAU;
    const r = radii[k] + (rand() - 0.5) * 0.07;
    let x = Math.cos(a) * r;
    let y = (rand() - 0.5) * 0.03;
    let z = Math.sin(a) * r;
    // 绕 X 轴倾
    const cy = y * Math.cos(tiltX) - z * Math.sin(tiltX);
    const cz = y * Math.sin(tiltX) + z * Math.cos(tiltX);
    y = cy; z = cz;
    // 绕 Z 轴倾
    const cx = x * Math.cos(tiltZ) - y * Math.sin(tiltZ);
    const cy2 = x * Math.sin(tiltZ) + y * Math.cos(tiltZ);
    x = cx; y = cy2;
    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
  return out;
}

function shapeLattice(n: number, rand: () => number): Shape {
  const out = new Float32Array(n * 3);
  // 三层格点：模型 / 数据 / 工具与流程 —— 系统就是这么垒起来的
  const layers = 3;
  const per = Math.ceil(n / layers);
  const cols = Math.max(2, Math.round(Math.sqrt(per)));
  const rows = Math.ceil(per / cols);
  const sx = 4.6 / cols;
  const sz = 2.6 / rows;
  for (let i = 0; i < n; i++) {
    const L = i % layers;
    const j = Math.floor(i / layers);
    const cx = j % cols;
    const cz = Math.floor(j / cols);
    out[i * 3] = (cx - (cols - 1) / 2) * sx + (rand() - 0.5) * 0.012;
    out[i * 3 + 1] = (L - 1) * 0.62;
    out[i * 3 + 2] = (cz - (rows - 1) / 2) * sz + (rand() - 0.5) * 0.012;
  }
  return out;
}

function shapeTorus(n: number, rand: () => number): Shape {
  const out = new Float32Array(n * 3);
  const R = 1.7;
  const r = 0.56;
  for (let i = 0; i < n; i++) {
    const u = rand() * TAU;
    const v = rand() * TAU;
    // v 方向加一圈"刻度"：六步流程
    const band = Math.floor(rand() * 6);
    const vv = (band / 6) * TAU + (rand() - 0.5) * 0.34;
    out[i * 3] = (R + r * Math.cos(vv)) * Math.cos(u);
    out[i * 3 + 1] = (R + r * Math.cos(vv)) * Math.sin(u);
    out[i * 3 + 2] = r * Math.sin(vv) + (v > TAU ? 1 : 0);
  }
  return out;
}

function shapeCluster(n: number, rand: () => number): Shape {
  const out = new Float32Array(n * 3);
  // 所有东西在一天结束时收拢成一团
  for (let i = 0; i < n; i++) {
    const u = rand() * 2 - 1;
    const th = rand() * TAU;
    const s = Math.sqrt(1 - u * u);
    // 中心密、外圈疏
    const r = 1.5 * Math.pow(rand(), 0.55);
    out[i * 3] = s * Math.cos(th) * r * 1.25;
    out[i * 3 + 1] = u * r * 0.82;
    out[i * 3 + 2] = s * Math.sin(th) * r;
  }
  return out;
}

function shapeYearRing(n: number, rand: () => number, days: number[]): Shape {
  const out = new Float32Array(n * 3);
  const total = days.length || 365;
  const max = Math.max(...days, 1);
  // 主体：365 天，每天一个点，半径 = 当天阅读分钟数。
  // 没读的日子落在内圈，读得多的日子往外伸 —— 一年的形状。
  const ringCount = Math.min(n, Math.floor(n * 0.78));
  for (let i = 0; i < ringCount; i++) {
    const d = i % total;
    const a = (d / total) * TAU - Math.PI / 2;
    const m = days[d] ?? 0;
    const r = 1.5 + (m / max) * 0.85;
    out[i * 3] = Math.cos(a) * r;
    out[i * 3 + 1] = Math.sin(a) * r;
    out[i * 3 + 2] = (rand() - 0.5) * 0.05 + (m / max) * 0.16;
  }
  // 其余：内圈极淡的尘，只给环一点厚度，不能盖住环的形状
  for (let i = ringCount; i < n; i++) {
    const a = rand() * TAU;
    const r = 0.2 + rand() * 0.95;
    out[i * 3] = Math.cos(a) * r;
    out[i * 3 + 1] = Math.sin(a) * r;
    out[i * 3 + 2] = (rand() - 0.5) * 0.2;
  }
  return out;
}

function shapeScatter(n: number, rand: () => number): Shape {
  const out = new Float32Array(n * 3);
  // 六个星团 —— 六个没有答案的问题；周围是散开的、没归属的点
  const centers: [number, number, number][] = [
    [-2.1, 1.0, 0.2], [2.0, 1.2, -0.3], [-1.5, -1.1, 0.5],
    [1.6, -1.0, 0.1], [0.0, 1.7, -0.6], [0.1, -1.7, 0.6],
  ];
  for (let i = 0; i < n; i++) {
    if (i % 5 < 3) {
      const c = centers[i % centers.length];
      const u = rand() * 2 - 1;
      const th = rand() * TAU;
      const s = Math.sqrt(1 - u * u);
      const r = 0.34 * Math.pow(rand(), 0.7);
      out[i * 3] = c[0] + s * Math.cos(th) * r;
      out[i * 3 + 1] = c[1] + u * r;
      out[i * 3 + 2] = c[2] + s * Math.sin(th) * r;
    } else {
      out[i * 3] = (rand() - 0.5) * 6.4;
      out[i * 3 + 1] = (rand() - 0.5) * 4.2;
      out[i * 3 + 2] = (rand() - 0.5) * 2.4;
    }
  }
  return out;
}

function shapeLamp(n: number, rand: () => number): Shape {
  const out = new Float32Array(n * 3);
  // 收敛成一盏灯：中心极亮的一小团，外面是它照出去的光晕
  for (let i = 0; i < n; i++) {
    const u = rand() * 2 - 1;
    const th = rand() * TAU;
    const s = Math.sqrt(1 - u * u);
    const core = i % 3 === 0;
    const r = core ? 0.16 * Math.pow(rand(), 0.6) : 0.5 + Math.pow(rand(), 0.5) * 2.2;
    out[i * 3] = s * Math.cos(th) * r;
    out[i * 3 + 1] = u * r;
    out[i * 3 + 2] = s * Math.sin(th) * r * 0.7;
  }
  return out;
}

// ---------- 着色器 ----------

const VERT = /* glsl */ `
attribute vec3 aFrom;
attribute vec3 aTo;
attribute float aSeed;

uniform mat4 projectionMatrix;
uniform mat4 modelViewMatrix;
uniform float uTime;
uniform float uMix;
uniform float uPx;
uniform vec2 uPointer;   // 世界空间
uniform float uPointerOn;
uniform float uGain;

varying float vAlpha;
varying float vWarm;

void main() {
  // 过渡：每个点有自己的延迟，形态是"涌"出来的而不是整体平移
  float m = clamp((uMix - aSeed * 0.34) / 0.66, 0.0, 1.0);
  m = m * m * (3.0 - 2.0 * m);

  vec3 p = mix(aFrom, aTo, m);

  // 呼吸：极小幅度，让静止的形态不死
  float wob = uTime * 0.35 + aSeed * 6.2831;
  p.x += sin(wob) * 0.014;
  p.y += cos(wob * 1.13) * 0.014;

  // 指针 = 一盏灯：靠近的点被推开、被照暖
  vec2 d = p.xy - uPointer;
  float dist = length(d);
  float near = uPointerOn * smoothstep(1.15, 0.0, dist);
  p.xy += normalize(d + 1e-4) * near * 0.16 * (0.4 + aSeed);
  p.z += near * 0.24;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  float depth = clamp((-mv.z - 2.0) / 6.0, 0.0, 1.0);
  float size = uPx * (0.55 + aSeed * 0.9) * (1.0 - depth * 0.45);
  gl_PointSize = max(size * (1.0 + near * 1.5), 1.0);

  vAlpha = (0.42 + aSeed * 0.58) * (1.0 - depth * 0.5) * uGain;
  vWarm = near;
}
`;

const FRAG = /* glsl */ `
precision mediump float;

uniform vec3 uDot;
uniform vec3 uLamp;

varying float vAlpha;
varying float vWarm;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  if (r > 0.5) discard;
  // 软边圆点：中心实，边缘化开
  float a = smoothstep(0.5, 0.12, r) * vAlpha;
  vec3 col = mix(uDot, uLamp, clamp(vWarm * 1.2, 0.0, 1.0));
  gl_FragColor = vec4(col, a);
}
`;

// ---------- 舞台 ----------

export interface Stage {
  destroy(): void;
  /** 调试用 */
  getState(): Record<string, unknown>;
}

export function initStage(opts: StageOptions): Stage | null {
  const { canvas, chapters, days } = opts;
  if (document.documentElement.classList.contains('d-motion') === false) return null;

  const gl =
    canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' }) ||
    (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
  if (!gl) return null;

  // 粒子数：桌面多，手机少
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const N = coarse ? 1500 : 3200;

  // ---------- 形态 ----------
  const rand = rng(20261208);
  const shapes: Shape[] = [
    shapeSphere(N, rand, true),        // 序：缺一块的球
    shapeOrbits(N, rand),              // 想：四条轨道
    shapeLattice(N, rand),             // 造：三层格点
    shapeTorus(N, rand),               // 法：环面
    shapeCluster(N, rand),             // 暮：收拢
    shapeYearRing(N, rand, days),      // 读：年环
    shapeScatter(N, rand),             // 问：星团
    shapeLamp(N, rand),                // 联：一盏灯
  ];

  // ---------- GL 资源 ----------
  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;

  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);

  // 两套 attribute：当前形态 → 目标形态
  const bufFrom = gl.createBuffer();
  const bufTo = gl.createBuffer();
  const bufSeed = gl.createBuffer();

  const seeds = new Float32Array(N);
  for (let i = 0; i < N; i++) seeds[i] = rand();

  gl.bindBuffer(gl.ARRAY_BUFFER, bufSeed);
  gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);

  const upload = (buf: WebGLBuffer | null, data: Float32Array) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  };
  // 初始形态：序章的"缺一块的球"。
  // from/to 相同 + mix = 1 → 开场就是球的静态形态，不会从球 morph 到轨道。
  upload(bufFrom, shapes[0]);
  upload(bufTo, shapes[0]);

  // CPU 侧保留一份 from/to，章节切换时按着色器同一公式算出"当前实际显示的位置"，
  // 作为新过渡的起点。快速滚动连续跨章时，形态不会跳变。
  let cpuFrom = shapes[0];
  let cpuTo = shapes[0];

  const bind = (buf: WebGLBuffer | null, name: string) => {
    const loc = gl.getAttribLocation(prog, name);
    if (loc < 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
  };
  const bindSeed = () => {
    const loc = gl.getAttribLocation(prog, 'aSeed');
    if (loc < 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, bufSeed);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 1, gl.FLOAT, false, 0, 0);
  };

  const u = {
    time: gl.getUniformLocation(prog, 'uTime'),
    px: gl.getUniformLocation(prog, 'uPx'),
    pointer: gl.getUniformLocation(prog, 'uPointer'),
    pointerOn: gl.getUniformLocation(prog, 'uPointerOn'),
    gain: gl.getUniformLocation(prog, 'uGain'),
    dot: gl.getUniformLocation(prog, 'uDot'),
    lamp: gl.getUniformLocation(prog, 'uLamp'),
    mix: gl.getUniformLocation(prog, 'uMix'),
    proj: gl.getUniformLocation(prog, 'projectionMatrix'),
    model: gl.getUniformLocation(prog, 'modelViewMatrix'),
  };

  // 背景：全屏三角，渐变由片元着色器算
  const bgVS = /* glsl */ `
attribute vec2 aPos;
varying vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }
`;
  const bgFS = /* glsl */ `
precision mediump float;
uniform vec3 uTop;
uniform vec3 uBottom;
uniform float uGrain;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  // 自上而下：天顶 → 地平线
  float t = smoothstep(0.0, 1.0, vUv.y);
  vec3 col = mix(uBottom, uTop, t);
  // 颗粒：极轻，避免大面积渐变出现色带
  col += (hash(vUv * 913.0 + uGrain) - 0.5) * 0.018;
  gl_FragColor = vec4(col, 1.0);
}
`;
  const bvs = compile(gl.VERTEX_SHADER, bgVS);
  const bfs = compile(gl.FRAGMENT_SHADER, bgFS);
  const bgProg = gl.createProgram();
  let bgReady = false;
  if (bvs && bfs && bgProg) {
    gl.attachShader(bgProg, bvs);
    gl.attachShader(bgProg, bfs);
    gl.linkProgram(bgProg);
    bgReady = gl.getProgramParameter(bgProg, gl.LINK_STATUS);
  }
  const bgBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, bgBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  // 背景程序的 uniform 位置必须在它自己 link 之后取
  const bgU = bgReady
    ? {
        top: gl.getUniformLocation(bgProg, 'uTop'),
        bottom: gl.getUniformLocation(bgProg, 'uBottom'),
        grain: gl.getUniformLocation(bgProg, 'uGrain'),
      }
    : null;

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.disable(gl.DEPTH_TEST);

  // ---------- 状态 ----------
  const state = {
    hour: 0,
    hourTarget: 0,
    index: 0,          // 当前形态
    mix: 1,            // 过渡进度
    mixTarget: 1,
    px: 0,
    pointerX: 0,
    pointerY: 0,
    pointerOn: 0,
    pointerOnTarget: 0,
    pointerNX: 0,
    pointerNY: 0,
    running: true,
    w: 1,
    h: 1,
    grain: 0,
  };

  let cssW = 1;
  let cssH = 1;

  function resize() {
    cssW = canvas.clientWidth || window.innerWidth;
    cssH = canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.w = Math.round(cssW * dpr);
    state.h = Math.round(cssH * dpr);
    canvas.width = state.w;
    canvas.height = state.h;
    gl.viewport(0, 0, state.w, state.h);
    // 点大小：跟 CSS 像素走，再乘 dpr
    state.px = (coarse ? 2.6 : 3.4) * dpr * clamp(cssW / 1440, 0.72, 1.5);
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  // ---------- 滚动 → 小时 ----------
  // 每一章的顶部对应一个钟点；章节之间按滚动距离线性插值。
  let tops: number[] = [];
  function measure() {
    tops = chapters.map((c) => {
      const el = document.getElementById(c.id);
      if (!el) return 0;
      const r = el.getBoundingClientRect();
      return r.top + window.scrollY;
    });
    // 最后一个钟点（24:00）落在文档末尾
    tops.push(document.documentElement.scrollHeight - window.innerHeight);
  }
  measure();

  const hours = chapters.map((c) => c.hour);
  hours.push(24);

  function readScroll() {
    if (!tops.length) return;
    const y = window.scrollY;
    let h = hours[0];
    for (let i = 0; i < tops.length - 1; i++) {
      const a = tops[i];
      const b = tops[i + 1];
      if (y >= a && y <= b) {
        const t = b > a ? (y - a) / (b - a) : 0;
        h = lerp(hours[i], hours[i + 1], t);
        break;
      }
      if (y > b) h = hours[i + 1];
    }
    state.hourTarget = h;

    // 当前章节 → 形态
    let idx = 0;
    for (let i = 0; i < tops.length - 1; i++) {
      if (y >= tops[i] - window.innerHeight * 0.42) idx = i;
    }
    idx = clamp(idx, 0, shapes.length - 1);
    if (idx !== state.index) {
      // 起点 = 当前屏幕上真正显示的形态（与着色器逐点延迟公式一致）
      const snapshot = new Float32Array(N * 3);
      const m0 = state.mix;
      for (let i = 0; i < N; i++) {
        let m = clamp((m0 - seeds[i] * 0.34) / 0.66, 0, 1);
        m = m * m * (3 - 2 * m);
        const a = i * 3;
        snapshot[a] = lerp(cpuFrom[a], cpuTo[a], m);
        snapshot[a + 1] = lerp(cpuFrom[a + 1], cpuTo[a + 1], m);
        snapshot[a + 2] = lerp(cpuFrom[a + 2], cpuTo[a + 2], m);
      }
      cpuFrom = snapshot;
      cpuTo = shapes[idx];

      state.index = idx;
      state.mix = 0;
      state.mixTarget = 1;
      upload(bufFrom, cpuFrom);
      upload(bufTo, shapes[idx]);
      bind(bufFrom, 'aFrom');
      bind(bufTo, 'aTo');
      bindSeed();
    }
  }

  let scrollQueued = false;
  const onScroll = () => {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      scrollQueued = false;
      readScroll();
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  readScroll();

  // ---------- 指针 ----------
  const onPointerMove = (e: PointerEvent) => {
    state.pointerNX = (e.clientX / cssW) * 2 - 1;
    state.pointerNY = -((e.clientY / cssH) * 2 - 1);
    state.pointerOnTarget = 1;
  };
  const onPointerLeave = () => { state.pointerOnTarget = 0; };
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerleave', onPointerLeave, { passive: true });

  // ---------- 可见性 ----------
  const onVis = () => { state.running = document.visibilityState === 'visible'; };
  document.addEventListener('visibilitychange', onVis);

  // ---------- 渲染循环 ----------
  let raf = 0;
  let last = performance.now() / 1000;

  function frame() {
    raf = requestAnimationFrame(frame);
    if (!state.running) { last = performance.now() / 1000; return; }

    const now = performance.now() / 1000;
    const dt = clamp(now - last, 0, 0.05);
    last = now;

    state.hour = damp(state.hour, state.hourTarget, 3.2, dt);
    state.mix = damp(state.mix, state.mixTarget, 1.5, dt);
    state.pointerOn = damp(state.pointerOn, state.pointerOnTarget, 5, dt);

    const sky = sampleSky(state.hour);

    // 指针世界坐标：相机在 z=5，fov 45°，按当前宽高比换算
    const fov = (45 * Math.PI) / 180;
    const halfH = Math.tan(fov / 2) * 5;
    const halfW = halfH * (cssW / cssH);
    state.pointerX = damp(state.pointerX, state.pointerNX * halfW, 9, dt);
    state.pointerY = damp(state.pointerY, state.pointerNY * halfH, 9, dt);

    // 背景
    if (bgReady) {
      gl.useProgram(bgProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, bgBuf);
      const loc = gl.getAttribLocation(bgProg, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.uniform3f(bgU?.top ?? null, sky.top[0], sky.top[1], sky.top[2]);
      gl.uniform3f(bgU?.bottom ?? null, sky.bottom[0], sky.bottom[1], sky.bottom[2]);
      gl.uniform1f(bgU?.grain ?? null, (state.grain = (state.grain + 1) % 997));
      gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
    } else {
      gl.clearColor(sky.top[0], sky.top[1], sky.top[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    // 粒子：正交投影（不用 three.js，自己算矩阵）
    gl.useProgram(prog);
    bind(bufFrom, 'aFrom');
    bind(bufTo, 'aTo');
    bindSeed();
    gl.uniform1f(u.mix, state.mix);

    // 投影矩阵：perspective，fov 45，near 0.1，far 40
    const aspect = cssW / cssH;
    const f = 1 / Math.tan(fov / 2);
    const near = 0.1;
    const far = 40;
    const pm = new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) / (near - far), -1,
      0, 0, (2 * far * near) / (near - far), 0,
    ]);
    // 模型矩阵：绕 Y 轴缓慢自转 + 一点固定俯角。
    // 年环（"读"章）是平面图形，绕 Y 轴转到侧面会变成一条线——
    // 所以自转幅度按形态收窄：环面类形态只做小幅摆动。
    const planar = state.index === 5;
    const rot = planar
      ? Math.sin(now * 0.22) * 0.34
      : now * 0.045 + state.hour * 0.11;
    const cy = Math.cos(rot), sy = Math.sin(rot);
    const tilt = planar ? -0.2 : 0.22;
    const rx = Math.cos(tilt), sxx = Math.sin(tilt);
    const model = new Float32Array([
      cy, 0, -sy, 0,
      sy * sxx, rx, cy * sxx, 0,
      sy * rx, -sxx, cy * rx, 0,
      0, 0, 0, 1,
    ]);
    // 视图矩阵：相机在 (0,0,5) 看向 -Z
    const view = new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, -5, 1,
    ]);
    const mv = multiply(view, model);
    gl.uniformMatrix4fv(u.proj, false, pm);
    gl.uniformMatrix4fv(u.model, false, mv);

    gl.uniform1f(u.time, now);
    gl.uniform1f(u.px, state.px);
    gl.uniform2f(u.pointer, state.pointerX, state.pointerY);
    gl.uniform1f(u.pointerOn, state.pointerOn);
    gl.uniform1f(u.gain, sky.gain);
    gl.uniform3f(u.dot, sky.dot[0], sky.dot[1], sky.dot[2]);
    gl.uniform3f(u.lamp, 1.0, 0.6, 0.24);

    gl.drawArrays(gl.POINTS, 0, N);
  }

  /** 列主序 4x4 相乘：a * b */
  function multiply(a: Float32Array, b: Float32Array): Float32Array {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] =
          a[r] * b[c * 4] +
          a[4 + r] * b[c * 4 + 1] +
          a[8 + r] * b[c * 4 + 2] +
          a[12 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }

  raf = requestAnimationFrame(frame);

  // 首帧尺寸可能还没稳定（字体、图片），补测一次
  const remeasure = () => { measure(); readScroll(); };
  const t1 = window.setTimeout(remeasure, 600);
  window.addEventListener('load', remeasure, { once: true });

  return {
    destroy() {
      cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('load', remeasure);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVis);
      ro.disconnect();
      gl.deleteBuffer(bufFrom);
      gl.deleteBuffer(bufTo);
      gl.deleteBuffer(bufSeed);
      gl.deleteBuffer(bgBuf);
      gl.deleteProgram(prog);
      if (bgProg) gl.deleteProgram(bgProg);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (bvs) gl.deleteShader(bvs);
      if (bfs) gl.deleteShader(bfs);
    },
    getState() {
      return {
        hour: +state.hour.toFixed(2),
        hourTarget: +state.hourTarget.toFixed(2),
        index: state.index,
        mix: +state.mix.toFixed(2),
        particles: N,
        pointerOn: +state.pointerOn.toFixed(2),
      };
    },
  };
}
