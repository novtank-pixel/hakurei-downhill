// 乱数とノイズ（地形・布のしわ・雲の元になる模様）
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R = rng(20261225);
const P = new Uint8Array(512), GX = new Float32Array(512), GY = new Float32Array(512);
{
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) {
    P[i] = p[i & 255];
    const a = (P[i] / 256) * Math.PI * 2;
    GX[i] = Math.cos(a) * 1.5; GY[i] = Math.sin(a) * 1.5;
  }
}
// 2次元の勾配ノイズ（およそ -1〜1）
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi, X = xi & 255, Y = yi & 255;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const A = P[X] + Y, B = P[X + 1] + Y;
  const a = P[A], b = P[B], c = P[A + 1], d = P[B + 1];
  const n00 = GX[a] * fx + GY[a] * fy, n10 = GX[b] * (fx - 1) + GY[b] * fy;
  const n01 = GX[c] * fx + GY[c] * (fy - 1), n11 = GX[d] * (fx - 1) + GY[d] * (fy - 1);
  const p = n00 + u * (n10 - n00), q = n01 + u * (n11 - n01);
  return p + v * (q - p);
}
export function fbm(x, y, oct = 4, gain = 0.5) {
  let s = 0, a = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x, y); n += a; a *= gain;
    const nx = x * 1.62 - y * 1.17 + 17.3; y = x * 1.17 + y * 1.62 - 9.1; x = nx;
  }
  return s / n;
}
// 稜線のとがった山の形（0〜1）
export function ridged(x, y, oct = 5) {
  let s = 0, a = 0.55, w = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    let v = 1 - Math.abs(noise2(x, y)) * 1.35;
    v = v < 0 ? 0 : v * v;
    s += v * a * w; n += a;
    w = Math.min(1, v * 1.6); a *= 0.5;
    const nx = x * 1.62 - y * 1.17 + 31.7; y = x * 1.17 + y * 1.62 + 5.3; x = nx;
  }
  return s / n;
}
export function noise3(x, y, z) {
  return (noise2(x + z * 0.71, y - z * 0.53) + noise2(y + 37.1 + x * 0.31, z * 1.03 + 11.7) + noise2(z + 71.3, x - y * 0.27 + 5.9)) / 3;
}
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
