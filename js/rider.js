// 選手と自転車：体は「なめらかな立体の足し算」から網目を作り、骨で動かす
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise3, clamp, lerp } from './noise.js';
import { std, patch, canvasTex } from './common.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// ---- 立体の式 ----
export function rc(px, py, pz, a, b, r1, r2) { // 太さの違う丸棒
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z, ax = px - a.x, ay = py - a.y, az = pz - a.z;
  const h = clamp((ax * bx + ay * by + az * bz) / (bx * bx + by * by + bz * bz + 1e-9), 0, 1);
  return Math.hypot(ax - bx * h, ay - by * h, az - bz * h) - (r1 + (r2 - r1) * h);
}
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const ell = (x, y, z, rx, ry, rz) => { const k0 = Math.hypot(x / rx, y / ry, z / rz), k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz)); return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1; };
export const box = (x, y, z, a, b, c, r) => { const X = Math.abs(x) - a + r, Y = Math.abs(y) - b + r, Z = Math.abs(z) - c + r; return Math.hypot(Math.max(X, 0), Math.max(Y, 0), Math.max(Z, 0)) + Math.min(Math.max(X, Y, Z), 0) - r; };
// ---- 網目化（surface nets）----
export function polygonize(sdf, lo, hi, s) {
  const nx = Math.ceil((hi[0] - lo[0]) / s) + 1, ny = Math.ceil((hi[1] - lo[1]) / s) + 1, nz = Math.ceil((hi[2] - lo[2]) / s) + 1, B = 4;
  const D = new Float32Array(nx * ny * nz).fill(1), id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const c = sdf(lo[0] + (i + B / 2) * s, lo[1] + (j + B / 2) * s, lo[2] + (k + B / 2) * s);
    if (Math.abs(c) > B * s * 1.35) { if (c < 0) for (let c1 = k; c1 < Math.min(k + B, nz); c1++) for (let b = j; b < Math.min(j + B, ny); b++) for (let a = i; a < Math.min(i + B, nx); a++) D[id(a, b, c1)] = -1; continue; }
    for (let c1 = k; c1 < Math.min(k + B, nz); c1++) for (let b = j; b < Math.min(j + B, ny); b++) for (let a = i; a < Math.min(i + B, nx); a++) D[id(a, b, c1)] = sdf(lo[0] + a * s, lo[1] + b * s, lo[2] + c1 * s);
  }
  const vi = new Int32Array(nx * ny * nz).fill(-1), P = [], I = [], e = s * 0.4;
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = []; let m = 0; for (let c = 0; c < 8; c++) { v[c] = D[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; if (v[c] < 0) m |= 1 << c; }
    if (m === 0 || m === 255) continue; let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of E) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; }
    vi[id(i, j, k)] = P.length / 3; P.push(lo[0] + (i + x / n) * s, lo[1] + (j + y / n) * s, lo[2] + (k + z / n) * s);
  }
  const quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (f) I.push(a, b, c, a, c, d); else I.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = D[id(i, j, k)] < 0;
    if (a !== D[id(i + 1, j, k)] < 0) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)], a);
    if (a !== D[id(i, j + 1, k)] < 0) quad(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], vi[id(i, j, k - 1)], a);
    if (a !== D[id(i, j, k + 1)] < 0) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)], a);
  }
  const N = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; let a = sdf(x + e, y, z) - sdf(x - e, y, z), b = sdf(x, y + e, z) - sdf(x, y - e, z), c = sdf(x, y, z + e) - sdf(x, y, z - e); const l = Math.hypot(a, b, c) || 1; N[i] = a / l; N[i + 1] = b / l; N[i + 2] = c / l; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(I); return g;
}

// ---- 自転車の寸法（前が -z、右が +x、単位m）----
const RW = V(0, 0.36, 0.45), FW = V(0, 0.36, -0.76), BB = V(0, 0.36, 0.02), HT = V(0, 0.80, -0.50), HB = V(0, 0.70, -0.545);
const AX = HT.clone().sub(HB).normalize(); // 操舵軸
const GRIP = 0.36, CRANK = 0.17;
const L = { ua: 0.31, fa: 0.28, th: 0.45, sh: 0.46 };
const BN = ['pelvis', 'chest', 'head', 'uaL', 'faL', 'haL', 'uaR', 'faR', 'haR', 'thL', 'shL', 'ftL', 'thR', 'shR', 'ftR'];
const ADJ = { 0: [1, 9, 12], 1: [0, 2, 3, 6], 2: [1], 3: [1, 4], 4: [3, 5], 5: [4], 6: [1, 7], 7: [6, 8], 8: [7], 9: [0, 10], 10: [9, 11], 11: [10], 12: [0, 13], 13: [12, 14], 14: [13] };

const _d = V(), _p = V(), _q = V();
function ik(a, c, l1, l2, pole, out) {
  _d.subVectors(c, a); let d = _d.length(); const mx = (l1 + l2) * 0.998; if (d > mx) { c.copy(a).addScaledVector(_d, mx / d); d = mx; } _d.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize(); return out.copy(a).addScaledVector(_d, x).addScaledVector(_p, h);
}
export function newPose() { return { steer: 0, sway: 0, crouch: 0.35, crank: 0, comp: 0, twist: 0, look: 0, style: 0, sit: 0, stretch: 0, t: 0, loose: 0 }; }
const J = () => ({ pel: V(), chest: V(), neck: V(), hc: V(), ht: V(), sh: [V(), V()], el: [V(), V()], wr: [V(), V()], gr: [V(), V()], hip: [V(), V()], kn: [V(), V()], an: [V(), V()], toe: [V(), V()], right: V(1, 0, 0) });
const sq = new THREE.Quaternion(), pole = V();
export function solve(p, j) {
  const c = p.crouch, cp = p.comp;
  j.pel.set(p.sway * 0.13, lerp(1.06, 0.93, c) - cp * 0.13 + p.style * 0.02, lerp(0.27, 0.36, c) + cp * 0.05 + p.stretch * 0.5);
  if (p.stretch) j.pel.y += p.stretch * 0.22;
  const a = lerp(0.80, 0.36, c) - cp * 0.12 - p.stretch * 0.35, tw = p.twist + p.steer * 0.35;
  j.right.set(Math.cos(tw), -p.sway * 0.25, Math.sin(tw)).normalize();
  const dx = p.sway * 0.10, dy = Math.sin(a), dz = -Math.cos(a);
  j.chest.set(j.pel.x + dx * 0.5, j.pel.y + dy * 0.27 + 0.035, j.pel.z + dz * 0.27); j.neck.set(j.pel.x + dx, j.pel.y + dy * 0.53, j.pel.z + dz * 0.53);
  const nod = lerp(0.95, 0.62, c); j.hc.set(j.neck.x + p.look * 0.03 + dx * 0.2, j.neck.y + 0.175 * nod + 0.02, j.neck.z - 0.15); j.ht.copy(j.hc);
  sq.setFromAxisAngle(AX, -p.steer);
  for (let s = 0; s < 2; s++) {
    const g = s ? 1 : -1;
    j.sh[s].copy(j.neck).addScaledVector(j.right, g * 0.185); j.sh[s].y -= 0.055; j.sh[s].z += 0.05;
    j.hip[s].copy(j.pel).addScaledVector(j.right, g * 0.098); j.hip[s].y -= 0.03;
    j.gr[s].set(g * GRIP, 0.985, -0.455).sub(HT).applyQuaternion(sq).add(HT);
    if (p.loose) { const w = p.loose, k = s * 2.1; j.gr[s].lerp(_q.set(g * (0.55 + 0.1 * Math.sin(p.t * 9 + k)), 1.35 + 0.3 * Math.sin(p.t * 7 + k), -0.35 + 0.35 * Math.cos(p.t * 8 + k)), w); }
    if (p.style > 0 && s === 1) j.gr[s].lerp(_q.set(0.62, 1.72, -0.05), p.style); // 片手離し
    j.wr[s].copy(j.gr[s]).add(_q.set(-g * 0.012, 0.035, 0.075));
    ik(j.sh[s], j.wr[s], L.ua, L.fa, pole.set(g * 0.72, -0.24, 0.5), j.el[s]);
    const an = p.crank + (s ? 0 : Math.PI);
    j.toe[s].set(g * 0.125, BB.y + Math.sin(an) * CRANK + 0.055, BB.z - Math.cos(an) * CRANK - 0.085);
    if (p.stretch) j.toe[s].lerp(_q.set(g * 0.13, 1.18, 1.62), p.stretch);
    if (p.loose) j.toe[s].lerp(_q.set(g * 0.22, 0.45 + 0.3 * Math.sin(p.t * 6 + s * 2.4), 0.3 + 0.4 * Math.sin(p.t * 8 + s * 3)), p.loose);
    j.an[s].copy(j.toe[s]).add(_q.set(-g * 0.008, 0.075, 0.135));
    ik(j.hip[s], j.an[s], L.th, L.sh, pole.set(g * (0.42 - p.sway * g * 0.25), 0.25, -1), j.kn[s]);
  }
  return j;
}
const UPV = V(0, 1, 0), _x = V(), _y = V(), _z = V();
function frame(m, a, b, ref) { _y.subVectors(b, a).normalize(); _z.crossVectors(ref, _y).normalize(); _x.crossVectors(_y, _z); return m.makeBasis(_x, _y, _z).setPosition(a); }
const _h = V(), _r = V(), _n = V();
export function boneMats(j, p, M) {
  frame(M[0], j.pel, j.chest, j.right); frame(M[1], j.chest, j.neck, j.right);
  _r.copy(j.right).applyAxisAngle(UPV, -p.look * 0.7); _h.copy(j.hc).add(_q.set(0, 1, 0.0)); frame(M[2], j.hc, _h, _r);
  for (let s = 0; s < 2; s++) {
    const o = 3 + s * 3, l = 9 + s * 3;
    _n.subVectors(j.el[s], j.sh[s]).cross(_q.subVectors(j.wr[s], j.el[s])).normalize(); frame(M[o], j.sh[s], j.el[s], _n); frame(M[o + 1], j.el[s], j.wr[s], _n); frame(M[o + 2], j.wr[s], j.gr[s], _r.set(1, 0, 0));
    _n.subVectors(j.kn[s], j.hip[s]).cross(_q.subVectors(j.an[s], j.kn[s])).normalize(); frame(M[l], j.hip[s], j.kn[s], _n); frame(M[l + 1], j.kn[s], j.an[s], _n); frame(M[l + 2], j.an[s], j.toe[s], _r.set(1, 0, 0));
  }
  return M;
}

// ---- 体の網目（全員で共有）----
let SHARED = null;
export function buildShared(step) {
  const bp = newPose(), j = solve(bp, J()), M = BN.map(() => new THREE.Matrix4()); boneMats(j, bp, M);
  const seg = [[j.pel, j.chest], [j.chest, j.neck], [j.neck, j.hc], ...[0, 1].flatMap((s) => [[j.sh[s], j.el[s]], [j.el[s], j.wr[s]], [j.wr[s], j.gr[s]]]), ...[0, 1].flatMap((s) => [[j.hip[s], j.kn[s]], [j.kn[s], j.an[s]], [j.an[s], j.toe[s]]])];
  const bd = new Float32Array(15), inv = M.map((m) => m.clone().invert()), cE = inv[1].elements;
  const up = V(0, 0.02, 0);
  const packD = (x, y, z) => { const X = cE[0] * x + cE[4] * y + cE[8] * z + cE[12], Y = cE[1] * x + cE[5] * y + cE[9] * z + cE[13], Z = cE[2] * x + cE[6] * y + cE[10] * z + cE[14]; return box(X, Y + 0.03, Z - PZ, 0.10, 0.165, 0.048, 0.04); };
  // 背中側の向きを決める
  const back = V(0, 0.75, 0.55).applyMatrix4(new THREE.Matrix4().extractRotation(inv[1])).z > 0 ? 1 : -1, PZ = 0.148 * back;
  const heel = [0, 1].map((s) => j.an[s].clone().add(V(0, -0.075, 0.045))), calf = [0, 1].map((s) => j.kn[s].clone().lerp(j.an[s], 0.33).add(V(0, 0.0, 0.028)));
  const fing = [0, 1].map((s) => [j.gr[s].clone().add(V((s ? 1 : -1) * 0.045, 0.004, 0)), j.gr[s].clone().add(V((s ? -1 : 1) * 0.045, 0.004, 0))]);
  const sc = 0.80;
  const S = { ...j }, pa = V(j.pel.x * sc, j.pel.y, j.pel.z), pb = V(j.chest.x * sc, j.chest.y, j.chest.z), pc = V(j.neck.x * sc, j.neck.y - 0.045, j.neck.z + 0.045), nb = j.hc.clone().add(V(0, -0.04, 0.02));
  const parts = (x, y, z) => {
    bd[0] = smin(rc(x * sc, y, z, pa, pb, 0.128, 0.122), Math.min(rc(x, y, z, j.hip[0], up2[0], 0.112, 0.10), rc(x, y, z, j.hip[1], up2[1], 0.112, 0.10)), 0.06);
    bd[1] = smin(rc(x * sc, y, z, pb, pc, 0.127, 0.115), rc(x, y, z, S.sh[0], S.sh[1], 0.078, 0.078), 0.07);
    bd[2] = rc(x, y, z, j.neck, nb, 0.068, 0.06);
    for (let s = 0; s < 2; s++) {
      const o = 3 + s * 3, l = 9 + s * 3;
      bd[o] = rc(x, y, z, j.sh[s], j.el[s], 0.071, 0.052); bd[o + 1] = rc(x, y, z, j.el[s], j.wr[s], 0.054, 0.037);
      bd[o + 2] = smin(rc(x, y, z, j.wr[s], j.gr[s], 0.032, 0.036), rc(x, y, z, fing[s][0], fing[s][1], 0.033, 0.033), 0.02);
      bd[l] = rc(x, y, z, j.hip[s], j.kn[s], 0.097, 0.066); bd[l + 1] = smin(rc(x, y, z, j.kn[s], j.an[s], 0.066, 0.046), rc(x, y, z, j.kn[s], calf[s], 0.055, 0.062), 0.03);
      bd[l + 2] = smin(rc(x, y, z, heel[s], j.toe[s], 0.037, 0.042), rc(x, y, z, heel[s], j.an[s], 0.04, 0.047), 0.03);
    }
  };
  const up2 = [0, 1].map((s) => j.hip[s].clone().add(V(0, 0.05, 0.03)));
  const sdf = (x, y, z) => {
    parts(x, y, z); let t = smin(smin(bd[0], bd[1], 0.05), bd[2], 0.03), a = 9;
    for (let s = 0; s < 2; s++) { const o = 3 + s * 3, l = 9 + s * 3; a = Math.min(a, smin(smin(bd[o], bd[o + 1], 0.03), bd[o + 2], 0.012)); const g = smin(smin(bd[l], bd[l + 1], 0.03), bd[l + 2], 0.015); t = smin(t, g, 0.035); }
    let d = smin(t, a, 0.035);
    if (d < 0.05 && d > -0.05) { // 布のしわ
      const hand = Math.min(bd[5], bd[8], bd[11], bd[14]) < d + 0.008; if (!hand) d += 0.0042 * noise3(x * 19, y * 30, z * 19) + 0.0026 * noise3(x * 48 + 9, y * 62, z * 48);
    }
    return smin(d, packD(x, y, z), 0.012);
  };
  const g = polygonize(sdf, [-0.56, 0.2, -0.66], [0.56, 1.62, 0.68], step), P = g.attributes.position, N = g.attributes.normal, n = P.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), part = new Uint8Array(n), str = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i); parts(x, y, z); let b = 0; for (let k = 1; k < 15; k++) if (bd[k] < bd[b]) b = k;
    const pk = packD(x, y, z) < Math.min(...bd) + 0.001; if (pk) b = 1;
    const c = [b, ...ADJ[b]].map((k) => [k, pk ? (k === 1 ? 1 : 0) : Math.exp(-Math.max(0, bd[k] - bd[b]) / 0.022)]).sort((p, q) => q[1] - p[1]).slice(0, 4); const sum = c.reduce((s, v) => s + v[1], 0);
    c.forEach(([k, w], q) => { si[i * 4 + q] = k; sw[i * 4 + q] = w / sum; });
    // 色分け：0上着 1差し色 2ズボン 3手袋靴 4ズボン差し色 5荷物 6首もと
    let m = 0; const ax = Math.abs(x);
    if (pk) m = 5; else if (b === 2) m = 6; else if (b === 5 || b === 8 || b === 11 || b === 14) m = 3;
    else if (b >= 9 || b === 0) { m = 2; const s = x > 0 ? 1 : 0; if (b === 0 && y > j.pel.y + 0.06) m = 0; const kn = j.kn[s]; if (Math.hypot(x - kn.x, y - kn.y, z - kn.z) < 0.098 && N.getZ(i) < -0.15) m = 3; }
    else if (b === 1) m = 0;
    part[i] = m;
    // 差し色の境目までの距離（正が差し色）
    let q = -1; if (!pk && m === 0 && b !== 2) { const s = x > 0 ? 1 : 0, e = rcT(x, y, z, j.sh[s], j.el[s]); q = b >= 3 ? Math.max(0.10 - Math.abs(e - 0.72), 0.045 - Math.abs(e - 0.44)) : -1; const M0 = inv[1].elements, cy = M0[1] * x + M0[5] * y + M0[9] * z + M0[13]; if (b < 2) q = Math.max(0.03 - Math.abs(cy - 0.02 - ax * 0.35), 0.012 - Math.abs(cy + 0.055 - ax * 0.35)) * 3; }
    if (!pk && (b === 9 || b === 10 || b === 12 || b === 13)) { const s = b < 12 ? 0 : 1, A = b % 3 === 0 ? j.hip[s] : j.kn[s], Bq = b % 3 === 0 ? j.kn[s] : j.an[s], e = rcT(x, y, z, A, Bq), cx = A.x + (Bq.x - A.x) * e, cy = A.y + (Bq.y - A.y) * e, cz = A.z + (Bq.z - A.z) * e; q = ((x - cx) * (s ? 1 : -1)) / (Math.hypot(x - cx, y - cy, z - cz) + 1e-6) - 0.86; if (m === 3) q = -1; }
    str[i] = q;
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setAttribute('aStr', new THREE.BufferAttribute(str, 1));
  // ヘルメット（頭の中心が原点）
  const hel = (x, y, z) => {
    const ax = Math.abs(x); let d = ell(x, y - 0.014, z - 0.014, 0.119, 0.130, 0.150);
    d = smin(d, rc(ax, y, z, V(0.092, -0.050, 0.02), V(0.088, -0.070, -0.03), 0.034, 0.028), 0.03);
    d = smax(d, -box(x, y + 0.012, z + 0.165, 0.110, 0.056, 0.115, 0.045), 0.010); // 目の窓
    const chin = Math.min(rc(ax, y, z, V(0.096, -0.066, -0.03), V(0.068, -0.090, -0.150), 0.026, 0.022), rc(ax, y, z, V(0.068, -0.090, -0.150), V(0, -0.092, -0.182), 0.022, 0.024), rc(ax, y, z, V(0.085, -0.098, -0.03), V(0.050, -0.112, -0.140), 0.020, 0.018)); d = smin(d, chin, 0.016);
    d = smax(d, -(y + 0.128), 0.01);
    for (const vx of [0.026, 0.068]) d = smax(d, -rc(ax, y, z, V(vx, 0.137 - vx * 0.38, -0.055), V(vx * 0.9, 0.145 - vx * 0.42, 0.06), 0.012, 0.008), 0.006);
    d = smax(d, -rc(ax, y, z, V(0.018, -0.093, -0.215), V(0.040, -0.092, -0.205), 0.009, 0.009), 0.004);
    const vy = y - 0.112 - (z + 0.13) * -0.30; return smin(d, box(x, vy + ax * ax * 2.6, z + 0.168, 0.092 + (z + 0.168) * 0.12, 0.0055, 0.072, 0.005), 0.014);
  };
  const hg = polygonize(hel, [-0.15, -0.16, -0.27], [0.15, 0.18, 0.18], step * 0.5);
  const lens = polygonize((x, y, z) => smax(box(x, y + 0.010, z + 0.030 - x * x * 2.4, 0.094, 0.042, 0.102, 0.040), z + 0.06, 0.01), [-0.12, -0.08, -0.17], [0.12, 0.06, -0.02], step * 0.5);
  const gog = polygonize((x, y, z) => { const q = z - x * x * 2.4; return smax(smax(box(x, y + 0.010, q + 0.030, 0.106, 0.055, 0.096, 0.048), -box(x, y + 0.010, q + 0.10, 0.090, 0.038, 0.12, 0.036), 0.004), z + 0.02, 0.01); }, [-0.13, -0.09, -0.17], [0.13, 0.07, 0.0], step * 0.5);
  SHARED = { body: g, part, n, helmet: hg, lens, gog, inv, bike: bikeGeo() }; return SHARED;
}
function rcT(px, py, pz, a, b) { const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z; return clamp(((px - a.x) * bx + (py - a.y) * by + (pz - a.z) * bz) / (bx * bx + by * by + bz * bz), 0, 1); }

// ---- 自転車 ----
export function tube(a, b, r1, r2 = r1, seg = 12, sx = 1) {
  const l = a.distanceTo(b), g = new THREE.CylinderGeometry(r2, r1, l, seg, 1); if (sx !== 1) g.scale(sx, 1, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(UPV, b.clone().sub(a).normalize()); g.applyQuaternion(q); const m = a.clone().lerp(b, 0.5); g.translate(m.x, m.y, m.z); return g;
}
const mg = (l) => mergeGeometries(l.map((g) => { const x = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'uv'].includes(k)) x.deleteAttribute(k); return x; }));
export { mg };
function bikeGeo() {
  const ST = V(0, 0.76, 0.20), sph = (p, r) => new THREE.SphereGeometry(r, 12, 8).translate(p.x, p.y, p.z), X = (x, p) => V(x, p.y, p.z);
  const paint = mg([tube(BB, V(0, 0.735, -0.52), 0.036, 0.033, 16), tube(V(0, 0.70, 0.13), V(0, 0.785, -0.49), 0.027, 0.026, 14), tube(BB, ST, 0.026, 0.024, 14), tube(HB, HT, 0.031, 0.031, 16), sph(BB, 0.045),
    ...[-1, 1].flatMap((s) => [tube(X(s * 0.055, V(0, 0.40, 0.09)), X(s * 0.085, RW), 0.017, 0.013, 10), tube(X(s * 0.045, V(0, 0.68, 0.17)), X(s * 0.085, RW), 0.012, 0.010, 8)])]);
  const dark = mg([tube(ST, V(0, 0.86, 0.245), 0.016), new THREE.SphereGeometry(0.075, 16, 10).scale(0.85, 0.32, 1.75).translate(0, 0.885, 0.26), new THREE.SphereGeometry(0.03, 12, 8).scale(0.8, 0.5, 3).translate(0, 0.885, 0.12),
    tube(V(0, 0.70, 0.02), V(0, 0.50, -0.10), 0.030, 0.030, 14), tube(V(0, 0.60, -0.05), V(0, 0.47, -0.13), 0.022), new THREE.CylinderGeometry(0.075, 0.075, 0.012, 24).rotateZ(Math.PI / 2).translate(0.10, RW.y, RW.z), tube(X(0.10, V(0, 0.27, 0.40)), X(0.10, V(0, 0.23, 0.36)), 0.02)]);
  // 前まわり
  const fw = FW, crown = V(0, 0.665, -0.555);
  const fork = mg([...[-1, 1].flatMap((s) => [tube(X(s * 0.078, V(0, 0.30, -0.785)), X(s * 0.078, V(0, 0.53, -0.625)), 0.024, 0.027, 14)]), new THREE.TorusGeometry(0.082, 0.015, 8, 16, Math.PI).rotateX(-0.45).translate(0, 0.52, -0.655)]);
  const steel = mg([...[-1, 1].map((s) => tube(X(s * 0.078, V(0, 0.52, -0.632)), X(s * 0.078, V(0, 0.68, -0.545)), 0.018, 0.018, 12)), tube(V(-0.07, fw.y, fw.z), V(0.07, fw.y, fw.z), 0.011)]);
  const bar = mg([tube(V(-0.09, 0.675, -0.553), V(0.09, 0.675, -0.553), 0.027), tube(HT, V(0, 0.875, -0.485), 0.022), tube(V(0, 0.865, -0.47), V(0, 0.885, -0.535), 0.027),
    ...[-1, 1].flatMap((s) => [tube(V(0, 0.89, -0.545), V(s * 0.09, 0.90, -0.545), 0.017), tube(V(s * 0.09, 0.90, -0.545), V(s * 0.19, 0.965, -0.515), 0.0165, 0.013), tube(V(s * 0.19, 0.965, -0.515), V(s * 0.31, 0.98, -0.475), 0.013, 0.012), tube(V(s * 0.31, 0.98, -0.475), V(s * 0.445, 0.985, -0.44), 0.0175), tube(V(s * 0.27, 0.975, -0.50), V(s * 0.39, 0.955, -0.53), 0.007), new THREE.CylinderGeometry(0.014, 0.014, 0.05, 8).rotateZ(1.57).translate(s * 0.265, 0.985, -0.505), new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(s * 0.27, 0.98, -0.51), V(s * 0.20, 1.02, -0.60), V(s * 0.06, 0.99, -0.64), V(-s * 0.04, 0.86, -0.60), V(-s * 0.05, 0.72, -0.56)]), 20, 0.0042, 5), tube(V(s * 0.40, 0.985, -0.452), V(s * 0.452, 0.985, -0.438), 0.021)]), new THREE.CylinderGeometry(0.02, 0.02, 0.02, 14).translate(0, 0.905, -0.48)]);
  const plate = new THREE.PlaneGeometry(0.21, 0.19).rotateY(Math.PI).rotateX(0.32).translate(0, 0.885, -0.615);
  // 車輪（中心が原点・回転軸x）
  const R = 0.36, tr = 0.047; const tp = [new THREE.TorusGeometry(R - tr, tr, 12, 56).rotateY(Math.PI / 2)];
  for (let i = 0; i < 64; i++) for (const k of i % 2 ? [-1, 1] : [0, -1.75, 1.75]) { const a = k * 0.48, b = new THREE.BoxGeometry(0.019, 0.011, 0.015); b.rotateZ(-a); b.translate(Math.sin(a) * (tr + 0.003), R - tr + Math.cos(a) * (tr + 0.003), 0); b.rotateX((i / 64) * Math.PI * 2); tp.push(b); }
  const tyre = mg(tp), sp = [new THREE.TorusGeometry(0.283, 0.017, 8, 48).rotateY(Math.PI / 2).scale(1.3, 1, 1)];
  const spk = [tube(V(-0.05, 0, 0), V(0.05, 0, 0), 0.02)]; for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2, b = a + (i % 2 ? 0.35 : -0.35), s = i % 4 < 2 ? 1 : -1; spk.push(tube(V(s * 0.035, Math.cos(a) * 0.022, Math.sin(a) * 0.022), V(0, Math.cos(b) * 0.275, Math.sin(b) * 0.275), 0.0013, 0.0013, 4)); }
  spk.push(new THREE.RingGeometry(0.062, 0.095, 32).rotateY(Math.PI / 2).translate(0.052, 0, 0), new THREE.RingGeometry(0.062, 0.095, 32).rotateY(-Math.PI / 2).translate(0.052, 0, 0));
  const crank = mg([new THREE.TorusGeometry(0.066, 0.007, 6, 28).rotateY(Math.PI / 2).translate(0.058, 0, 0), ...[1, -1].flatMap((s) => { const a = s > 0 ? 0 : Math.PI, y = Math.sin(a) * CRANK, z = -Math.cos(a) * CRANK; return [tube(V(s * 0.07, 0, 0), V(s * 0.085, y, z), 0.014, 0.012), new THREE.BoxGeometry(0.10, 0.018, 0.095).translate(s * 0.14, y, z)]; })]);
  return { paint, dark, fork, steel, bar, plate, tyre, rim: mg(sp), spokes: mg(spk), crank };
}
const MATS = {};
function mats(mask) {
  const k = 'm' + mask; if (MATS[k]) return MATS[k]; const o = { mask, key: 'std' + mask };
  return (MATS[k] = { dark: std({ color: 0x15171a, roughness: 0.55, metalness: 0.2 }, o), steel: std({ color: 0xc9a86a, roughness: 0.25, metalness: 1 }, o), rubber: std({ color: 0x1a1a1c, roughness: 0.92 }, o), spoke: std({ color: 0xb9bec6, roughness: 0.35, metalness: 0.9, side: THREE.DoubleSide }, o), gog: std({ color: 0x17191d, roughness: 0.55 }, o),
    lens: patch(new THREE.MeshPhysicalMaterial({ color: 0xffa04a, roughness: 0.05, metalness: 1, clearcoat: 1, envMapIntensity: 1.7 }), { mask, key: 'phys' + mask }) });
}
export class Rider {
  constructor(d, mask = 0) {
    const S = SHARED, m = mats(mask), o = { mask, key: 'std' + mask }, g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'skinIndex', 'skinWeight', 'aStr']) g.setAttribute(k, S.body.attributes[k]); g.setIndex(S.body.index);
    const pal = [d.jacket, d.accent, d.pants, '#16181c', d.accent, d.pack || '#20242b', '#1b1e24'].map((c) => new THREE.Color(c)), col = new Float32Array(S.n * 3);
    for (let i = 0; i < S.n; i++) pal[S.part[i]].toArray(col, i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.root = new THREE.Group(); this.bike = new THREE.Group(); this.man = new THREE.Group(); this.root.add(this.bike, this.man);
    const cloth = std({ vertexColors: true, roughness: 0.78 }, { mask, key: 'cloth' + mask, uniforms: { uAcc: { value: new THREE.Color(d.accent) }, uFP: (this.fp = { value: 0 }) }, vHead: 'varying vec3 vOP; attribute float aStr; varying float vSt;', vEnd: 'vOP=position; vSt=aStr;', fHead: 'varying vec3 vOP; varying float vSt; uniform vec3 uAcc; uniform float uFP;',
      fRough: 'diffuseColor.rgb=mix(diffuseColor.rgb,uAcc*.9,smoothstep(-.7,.7,vSt/max(fwidth(vSt),1e-5)));',
      fMap: 'if(uFP>.5 && length(vOP-vec3(0.,1.37,-.13))<.21) discard; diffuseColor.rgb*=.86+.28*texture2D(uNoise,vOP.xy*2.3+vOP.z).a;', fNormal: 'normal=normalize(normal+(texture2D(uNoise,vOP.xy*3.1+vOP.zx*1.7).rgb-.5)*.22);' });
    const add = (p, geo, mt) => { const x = new THREE.Mesh(geo, mt); x.castShadow = true; x.receiveShadow = true; p.add(x); return x; };
    this.bones = BN.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; this.man.add(b); return b; });
    const sk = new THREE.SkinnedMesh(g, cloth); sk.castShadow = sk.receiveShadow = true; sk.frustumCulled = false; this.man.add(sk); sk.bind(new THREE.Skeleton(this.bones, S.inv), new THREE.Matrix4()); this.skin = sk;
    const gloss = (c) => patch(new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.38, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.08 }), { mask, key: 'phys' + mask });
    this.head = new THREE.Group(); this.bones[2].add(this.head); add(this.head, S.helmet, patch(new THREE.MeshPhysicalMaterial({ color: d.helmet, roughness: 0.36, metalness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08 }), { mask, key: 'helm' + mask, uniforms: { uAcc: { value: new THREE.Color(d.accent) } }, vHead: 'varying vec3 vOP;', vEnd: 'vOP=position;', fHead: 'varying vec3 vOP; uniform vec3 uAcc;',
      fMap: 'float ax_=abs(vOP.x); diffuseColor.rgb=mix(diffuseColor.rgb,uAcc*.9,smoothstep(.0015,-.0015,abs(ax_-.040-vOP.z*.10)-.012)*step(.03,vOP.y)); float dk=max(smoothstep(-.056,-.060,vOP.y+(vOP.z+.03)*-.10),smoothstep(-.150,-.155,vOP.z)*step(.05,vOP.y)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.018,.02,.024),dk);' })); add(this.head, S.lens, m.lens); add(this.head, S.gog, m.gog);
    const fr = gloss(d.bike), B = S.bike; add(this.bike, B.paint, fr); add(this.bike, B.dark, m.dark);
    this.front = new THREE.Group(); this.front.position.copy(HT); this.bike.add(this.front); const f2 = new THREE.Group(); f2.position.copy(HT).negate(); this.front.add(f2); this.front2 = f2;
    add(f2, B.bar, m.dark); add(f2, B.steel, m.steel); this.lower = new THREE.Group(); f2.add(this.lower); add(this.lower, B.fork, fr);
    const pt = canvasTex(256, 232, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = d.accent; c.fillRect(0, 0, w, 46); c.fillRect(0, h - 22, w, 22); c.fillStyle = '#10141c'; c.textAlign = 'center'; c.font = '900 150px "Barlow Condensed",Arial Narrow,sans-serif'; c.fillText(d.no, w / 2, 180); c.font = '700 30px sans-serif'; c.fillStyle = '#fff'; c.fillText('HAKUREI', w / 2, 34); });
    add(f2, B.plate, std({ map: pt, roughness: 0.6, side: THREE.DoubleSide }, { ...o, key: 'plateb' + mask, fMap: 'if(!gl_FrontFacing) diffuseColor.rgb=vec3(.035,.037,.042);' }));
    const wheel = (p, par) => { const w = new THREE.Group(); w.position.copy(p); par.add(w); add(w, B.tyre, m.rubber); add(w, B.rim, m.dark); add(w, B.spokes, m.spoke); return w; };
    this.wf = wheel(FW, this.lower); this.wr = wheel(RW, this.bike); this.crank = new THREE.Group(); this.crank.position.copy(BB); this.bike.add(this.crank); add(this.crank, B.crank, m.dark);
    // 背中の番号
    const bn = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.15), std({ map: pt, roughness: 0.8, side: THREE.DoubleSide }, { ...o, key: 'plate' + mask })); this.bib = bn; this.bones[1].add(bn);
    const bk = V(0, 0.75, 0.55).applyMatrix4(new THREE.Matrix4().extractRotation(S.inv[1])).z > 0 ? 1 : -1; bn.position.set(0, -0.03, 0.1995 * bk); if (bk < 0) bn.rotation.y = Math.PI;
    this.p = newPose(); this.j = J(); this.M = BN.map(() => new THREE.Matrix4()); this.spin = 0; this.apply(0);
  }
  apply(dist) {
    const p = this.p; solve(p, this.j); boneMats(this.j, p, this.M); this.bones.forEach((b, i) => { b.matrix.copy(this.M[i]); b.matrixWorldNeedsUpdate = true; });
    this.spin -= dist / 0.36; this.wf.rotation.x = this.wr.rotation.x = this.spin; this.crank.rotation.x = p.crank; // クランク
    this.front.quaternion.setFromAxisAngle(AX, -p.steer); this.lower.position.copy(AX).multiplyScalar(p.comp * 0.09 - 0.0);
  }
}
