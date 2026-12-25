// コース：t = 頂上からの水平距離（world の z は -t）。右が +x。
import { noise2, fbm, ridged, clamp, lerp, smooth } from './noise.js';

export const FINISH = 6480, T_MIN = -1500, T_MAX = 8400;
// 後半の区間：細い山道・白樺の小道・旧市街の路地・大通り
export const TRAIL = [3870, 4960], BIRCH = [4480, 4960], ALLEY = [5146, 5956], AVENUE = 5962;
export const STAIRS = [[5312, 5344], [5444, 5536], [5626, 5676], [5706, 5786], [5812, 5846]], STEP = 0.5;
export const TUNNEL = [1590, 1750];
export const SNOWLINE = 2125;
export const CLOUD = { base: 2480, top: 2790 };

const key = (k) => (t) => {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t < k[i][0]) {
    const a = k[i - 1], b = k[i], s = (t - a[0]) / (b[0] - a[0]);
    return a[1] + (b[1] - a[1]) * s * s * (3 - 2 * s);
  }
  return k[k.length - 1][1];
};
const D = Math.PI / 180;
const heading = key([[0, 0], [110, 0], [250, 24], [420, -22], [570, 20], [700, 0],
  [830, -36], [1010, 32], [1200, -38], [1390, 26], [1530, 0], [1780, 0],
  [1870, 32], [1980, -34], [2095, 36], [2210, -32], [2340, 34], [2465, -28], [2610, 0],
  [2770, 38], [2985, -38], [3180, 18], [3300, 0],
  [3410, 44], [3535, -46], [3660, 46], [3780, -22], [3860, 0],
  [3930, 34], [4000, 8], [4060, 38], [4120, -10], [4185, -36], [4240, 4], [4290, -30], [4350, 18], [4395, 0], [4490, 0],
  [4540, 36], [4590, -30], [4635, 28], [4685, -36], [4735, 30], [4785, -26], [4835, 30], [4885, 0], [5290, 0],
  [5306, 40], [5350, 40], [5370, -38], [5418, -38], [5436, 0], [5540, 0], [5556, -38], [5602, -38], [5622, 36], [5680, 36], [5698, 0], [5790, 0],
  [5806, 40], [5850, 40], [5872, -30], [5918, -30], [5945, 0], [6170, 0], [6290, 14], [6400, -5], [6470, 0], [8400, 0]]);
const grade = key([[-1500, -0.42], [-120, -0.6], [-55, 0], [14, 0.02], [45, 0.42], [100, 0.55], [300, 0.43], [600, 0.5], [720, 0.4],
  [900, 0.42], [1300, 0.5], [1500, 0.34], [1780, 0.36], [1900, 0.52], [2200, 0.6], [2480, 0.55], [2610, 0.4],
  [3000, 0.48], [3300, 0.4], [3500, 0.42], [3800, 0.42], [3900, 0.28], [4380, 0.30], [4428, 0.30], [4445, 0.46], [4490, 0.30], [4880, 0.32], [4926, 0.28], [4945, 0.40],
  [5040, 0.26], [5052, 0.26], [5070, 0.46], [5110, 0.36], [5140, 0.24], [5200, 0.24], [5215, 0.36], [5285, 0.22], [5440, 0.24], [5476, 0.28], [5490, 0.38], [5540, 0.22], [5700, 0.24], [5732, 0.26], [5745, 0.36], [5790, 0.22],
  [5935, 0.20], [5985, 0.10], [6006, 0.10], [6016, 0.52], [6036, 0.48], [6070, 0.17], [6318, 0.09], [6332, 0.09], [6345, 0.20], [6385, 0.12], [6480, 0.05], [6560, 0.01], [8400, 0.004]]);
const width = key([[-60, 13], [20, 13], [140, 10], [600, 9.5], [780, 14], [1500, 12.5], [1580, 7.6], [1760, 7.6], [1850, 8.5], [2600, 9.5], [2800, 12], [3300, 10],
  [3420, 8], [3780, 7.5], [3840, 6.5], [3890, 2.0], [4385, 2.0], [4415, 5], [4475, 5], [4510, 1.9], [4895, 1.9], [4920, 3.2], [4965, 7], [5112, 7], [5138, 2.9], [5280, 2.8], [5440, 2.8], [5452, 3.2], [5530, 3.2], [5545, 2.8], [5698, 2.8], [5712, 3.5], [5780, 3.5], [5798, 2.8], [5942, 2.8], [5962, 6.5], [6490, 6.5], [6560, 9], [8400, 9]]);
const slopeL = key([[-140, -0.7], [-50, -0.45], [40, -0.6], [600, -0.8], [780, 0.22], [1480, 0.35], [1600, 0.55], [1760, 0.7], [1880, 1.9], [2540, 1.7], [2720, 0.5], [3250, 0.42], [3420, 0.42], [3780, 0.2], [3900, -0.85], [4400, -0.8], [4500, -0.42], [4940, -0.32], [5010, -0.12], [5140, -0.20], [5920, -0.20], [6040, 0], [8400, 0.02]]);
const slopeR = key([[-140, -0.7], [-50, -0.5], [40, -0.75], [600, -0.65], [780, 0.34], [1480, 0.25], [1600, 0.6], [1760, 0.7], [1880, 1.7], [2540, 1.9], [2720, -0.45], [3250, -0.4], [3420, -0.26], [3780, -0.05], [3900, 0.62], [4400, 0.6], [4500, 0.5], [4940, 0.3], [5010, 0.1], [5140, 0.24], [5920, 0.24], [6040, 0.03], [8400, 0.03]]);
const capH = key([[-140, 900], [650, 700], [800, 110], [1500, 90], [1880, 165], [2540, 150], [2750, 420], [3300, 400], [3780, 360], [3900, 480], [4400, 420], [4520, 220], [5000, 120], [5140, 75], [8400, 60]]);
const rough = key([[0, 0.5], [600, 0.7], [800, 0.45], [1500, 0.5], [1850, 1.5], [2550, 1.4], [2750, 0.7], [3400, 0.6], [3780, 0.6], [3900, 0.42], [4400, 0.38], [4960, 0.2], [5090, 0], [5150, -0.22], [8400, -0.18]]);
const shoulder = key([[3780, 10], [3880, 1.3], [4390, 1.3], [4430, 5], [4500, 2.4], [4930, 3], [4990, 10], [8400, 10]]), berm = key([[3780, 1], [3880, 0.12], [4470, 0.12], [4530, 0.8], [4900, 0.5], [4960, 0.3], [5120, 0.3], [5140, 0], [8400, 0]]), flat = key([[5110, 1], [5150, 0.12], [8400, 0.12]]), bankK = key([[5110, 1], [5150, 0.22], [8400, 0.22]]);
export const crowdDensity = key([[-60, 1], [90, 1], [170, 0.35], [380, 0.7], [470, 0.4], [780, 0.3], [980, 0.9], [1080, 0.35], [1330, 0.7], [1430, 0.9], [1570, 0.9], [1590, 0], [1770, 0], [1800, 0.5], [1900, 0.25], [2500, 0.35], [2620, 0.9], [2800, 0.4], [2960, 0.9], [3080, 0.4], [3280, 0.95], [3420, 0.7], [3760, 0.8], [3860, 0.6], [3900, 0.16], [4110, 0.12], [4190, 0.4], [4260, 0.12], [4385, 0.35], [4420, 1], [4480, 0.8], [4520, 0.2], [4690, 0.45], [4760, 0.2], [4900, 0.5], [4960, 1], [5132, 1], [5139, 0], [5956, 0], [5966, 1], [6800, 1]]);

// 1m 刻みで前計算
const N = T_MAX - T_MIN + 1;
const F = ['cx', 'cy', 'th', 'w', 'bank', 'sl', 'sr', 'cap', 'ro', 'k', 'ds', 'so', 'be', 'fl'];
const A = Object.fromEntries(F.map((f) => [f, new Float64Array(N)]));
{
  const i0 = -T_MIN;
  for (let i = 0; i < N; i++) {
    const t = i + T_MIN;
    A.th[i] = heading(t) * D; A.w[i] = width(t); A.sl[i] = slopeL(t); A.sr[i] = slopeR(t); A.cap[i] = capH(t); A.ro[i] = rough(t); A.so[i] = shoulder(t); A.be[i] = berm(t); A.fl[i] = flat(t);
  }
  A.cy[i0] = 3842;
  for (let i = i0 + 1; i < N; i++) {
    const t = i + T_MIN;
    A.cx[i] = A.cx[i - 1] + Math.tan((A.th[i] + A.th[i - 1]) / 2);
    A.cy[i] = A.cy[i - 1] - grade(t - 0.5);
    A.ds[i] = A.ds[i - 1] + 1 / Math.cos(A.th[i]);
  }
  for (let i = i0 - 1; i >= 0; i--) { A.cy[i] = A.cy[i + 1] + grade(i + T_MIN + 0.5); A.ds[i] = A.ds[i + 1] - 1; }
  for (let i = 1; i < N - 1; i++) A.k[i] = ((A.th[i + 1] - A.th[i - 1]) / 2) * Math.cos(A.th[i]);
  for (let i = 0; i < N; i++) A.bank[i] = clamp(A.k[i] * 22, -0.36, 0.36) * bankK(i + T_MIN);
}
export function sample(f, t) {
  const a = A[f], x = clamp(t - T_MIN, 0, N - 1.001), i = x | 0;
  return a[i] + (a[i + 1] - a[i]) * (x - i);
}
export const cx = (t) => sample('cx', t), cy = (t) => sample('cy', t), th = (t) => sample('th', t), hw = (t) => sample('w', t), curv = (t) => sample('k', t);
export const TOTAL_PATH = sample('ds', FINISH);

// ジャンプ台：t=踏み切り位置, u=横位置, h=高さ, l=助走長, r=半幅, k=素材（s 雪 / d 土 / w 木）, n=名前
export const KICKERS = [
  { t: 395, u: 0, h: 1.5, l: 11, r: 5, k: 's', n: '稜線ジャンプ' }, { t: 985, u: 1, h: 2.3, l: 13, r: 6, k: 's', n: '氷河ジャンプ' }, { t: 1370, u: -1, h: 2.7, l: 15, r: 6.5, k: 's', n: '大クレバス越え' },
  { t: 2600, u: 0, h: 1.9, l: 12, r: 5, k: 's', n: '岩稜ジャンプ' }, { t: 2965, u: 0, h: 2.6, l: 14, r: 6, k: 's', n: '雲海ダイブ' }, { t: 3292, u: 0, h: 2.0, l: 12, r: 5.5, k: 's', n: '雲抜けジャンプ' },
  { t: 4428, u: 0, h: 2.1, l: 12, r: 4, k: 'd', n: '崖のジャンプ' }, { t: 4926, u: 0, h: 1.5, l: 9, r: 2.6, k: 'd', n: '林の出口' }, { t: 5052, u: 0, h: 2.9, l: 15, r: 5, k: 'd', n: '草原ビッグジャンプ' },
  { t: 5202, u: 0, h: 1.15, l: 8, r: 2.8, k: 'w', n: '石壁の路地' }, { t: 5476, u: 0, h: 1.35, l: 9, r: 3.1, k: 'w', n: '大階段ジャンプ' }, { t: 5732, u: 0, h: 1.4, l: 9, r: 3.4, k: 'w', n: '見晴らし階段' },
  { t: 6006, u: 0, h: 3.1, l: 16, r: 4.6, k: 'w', n: '広場メガジャンプ' }, { t: 6332, u: 0, h: 2.3, l: 13, r: 4.2, k: 'w', n: 'ラストジャンプ' },
];
export function kick(t, u) { // ジャンプ台の盛り上がり
  let h = 0; if (Math.abs(u) < 16) for (const k of KICKERS) {
    const dt = t - k.t, back = k.k === 'w' ? 1.3 : 3; if (dt <= -k.l || dt >= back) continue;
    h += (1 - smooth(k.r, k.r + (k.k === 'w' ? 0.5 : 1.6), Math.abs(u - k.u))) * k.h * (dt <= 0 ? Math.pow((dt + k.l) / k.l, 1.9) : 1 - dt / back);
  } return h;
}
export const inAlley = (t) => t > ALLEY[0] - 6 && t < ALLEY[1];
export const stairAt = (t) => STAIRS.some(([a, b]) => t > a && t < b);
// 端の限界（柵・壁）
export const limit = (t) => hw(t) + (t > TUNNEL[0] - 8 && t < TUNNEL[1] + 8 ? 0.9 : inAlley(t) ? -0.05 : 1.95);

// 遠くの山並み
export function massif(x, z) {
  const dx = Math.max(0, Math.abs(x) - 1500), dz = Math.max(0, Math.abs(z + 3300) - 3800);
  const far = Math.hypot(dx, dz);
  const amp = lerp(1500, 2350, smooth(1500, 9000, far));
  const wx = x + 420 * noise2(x / 2100, z / 2100 + 7), wz = z + 420 * noise2(x / 2100 + 40, z / 2100);
  const b = ridged(wx / 6400 + 3.3, wz / 6400 + 1.7, 2), d = ridged(wx / 2300 + 8.1, wz / 2300 + 4.4, 6);
  return 1340 + amp * (Math.pow(b, 1.6) * 0.95 + d * (0.16 + 0.52 * b));
}
export function height(x, z) {
  const t = -z;
  const q = clamp(t - T_MIN, 0, N - 1.001), i = q | 0, f = q - i;
  const g = (a) => a[i] + (a[i + 1] - a[i]) * f;
  const c = Math.cos(g(A.th)), u = (x - g(A.cx)) * c, au = Math.abs(u), w = g(A.w), Y = g(A.cy);
  let h = Y;
  const e = w + 3, ro = g(A.ro);
  // 曲がり角の傾き（外側が高い）
  h -= g(A.bank) * clamp(u, -e, e) * (1 - smooth(e + 2, e + 45, au));
  // 路面のうねり
  const fl = g(A.fl); h += (0.11 * noise2(x / 9, z / 11) + 0.35 * noise2(x / 47, z / 52)) * fl;
  if (t > 3195 && t < 3275) h += 0.32 * (1 - Math.cos(((t - 3195) / 16) * Math.PI * 2)) * 0.5 * smooth(w, w - 2, au);
  if (au < 16) h += kick(t, u);
  // 路肩の雪壁
  h += 0.45 * smooth(w - 0.3, w + 1.6, au) * (1 - smooth(w + 4, w + 9, au)) * g(A.be);
  if (au > w) {
    const so = g(A.so), d = au - w - so;
    if (d > 0) {
      const s = u < 0 ? g(A.sl) : g(A.sr), cap = g(A.cap), a = Math.abs(s) * d * smooth(0, so * 1.4, d);
      h += Math.sign(s) * cap * (1 - Math.exp(-a / cap));
    }
    const m1 = smooth(w + 4, w + 34, au);
    if (m1 > 0) h += m1 * ro * (5.5 * fbm(x / 38, z / 38, 3) + 1.4 * noise2(x / 9.5, z / 9.5));
    const m2 = smooth(35, 260, au);
    if (m2 > 0) h += m2 * (ro + 0.25) * 75 * (ridged(x / 520, z / 520, 4) - 0.42);
  }
  const m0 = Math.max(smooth(260, 1500, au), smooth(7200, 8200, t), smooth(-500, -1400, t));
  if (m0 > 0) h = lerp(h, massif(x, z), m0);
  return h;
}
export const toU = (x, z) => (x - cx(-z)) * Math.cos(th(-z));
export const toX = (t, u) => cx(t) + u / Math.cos(th(t));

// 近景の格子（描画と走行の計算で同じ高さを使う）
export const grid = { t0: -140, t1: 6860, dt: 1.25, us: null, rows: 0, cols: 0, H: null };
export function buildGrid(dt = 1.25) {
  const half = [0]; let s = 0.8;
  while (half[half.length - 1] < 128) { const l = half[half.length - 1]; if (l > 17) s *= 1.13; half.push(l + s); }
  const us = [...half.slice(1).reverse().map((v) => -v), ...half];
  grid.dt = dt; grid.us = Float64Array.from(us); grid.cols = us.length; grid.rows = Math.round((grid.t1 - grid.t0) / dt) + 1;
  grid.H = new Float32Array(grid.rows * grid.cols);
  grid.lut = new Int16Array(2602);
  for (let i = 0, j = 0; i < 2602; i++) { const u = -130 + i * 0.1; while (j < us.length - 2 && us[j + 1] < u) j++; grid.lut[i] = j; }
}
export function fillGrid(r0, r1) {
  for (let r = r0; r < r1; r++) {
    const t = grid.t0 + r * grid.dt, X = cx(t), c = 1 / Math.cos(th(t));
    for (let k = 0; k < grid.cols; k++) grid.H[r * grid.cols + k] = height(X + grid.us[k] * c, -t);
  }
}
export function ground(x, z) {
  const t = -z, u = toU(x, z), rr = (t - grid.t0) / grid.dt;
  if (Math.abs(u) > 126 || rr < 0 || rr >= grid.rows - 1) return height(x, z);
  let k = grid.lut[((u + 130) * 10) | 0];
  if (u > grid.us[k + 1]) k++;
  const r = rr | 0, fr = rr - r, fu = clamp((u - grid.us[k]) / (grid.us[k + 1] - grid.us[k]), 0, 1), o = r * grid.cols + k, H = grid.H;
  const a = H[o] + (H[o + 1] - H[o]) * fu, b = H[o + grid.cols] + (H[o + grid.cols + 1] - H[o + grid.cols]) * fu;
  return a + (b - a) * fr;
}
export function groundNormal(x, z, out, e = 0.7) {
  const a = ground(x + e, z) - ground(x - e, z), b = ground(x, z + e) - ground(x, z - e);
  return out.set(-a, 2 * e, -b).normalize();
}
