// 走りの計算：プレイヤーの物理とライバル
import * as THREE from 'three';
import * as C from './course.js';
import { clamp, lerp, damp, smooth, rng, noise2 } from './noise.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const G = 9.81, n = V(), f = V(), r = V(), tmp = V(), UP = V(0, 1, 0), m4 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), XA = V(1, 0, 0), ZA = V(0, 0, 1);
const wrap = (a) => ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
export const LEVELS = { easy: { ai: 0.94, name: 'やさしい', steer: 1.12, assist: 0.55, crash: 1.35 }, normal: { ai: 1.05, name: 'ふつう', steer: 1, assist: 0.28, crash: 1 }, pro: { ai: 1.14, name: 'プロ', steer: 1, assist: 0.0, crash: 0.85 } };

// 車体が乗っている面：進行方向は後輪までの傾き、横は左右の傾き（先の段差を先取りしない）
function rideNormal(x, z, yaw, out) {
  const s = Math.sin(yaw), c = -Math.cos(yaw), a = (C.ground(x, z) - C.ground(x - s * 0.95, z - c * 0.95)) / 0.95, bx = x - s * 0.4, bz = z - c * 0.4, b = (C.ground(bx - c * 0.6, bz + s * 0.6) - C.ground(bx + c * 0.6, bz - s * 0.6)) / 1.2;
  return out.set(-a * s + b * c, 1, -a * c - b * s).normalize(); // 右は (-c, s)
}
// yaw：0 で -z 向き、右回りが正
// 路地では、倒した体が壁にめり込まない所で止める
const wallLean = (t, u, l) => { if (!C.inAlley(t)) return l; const s = Math.sign(l), m = Math.asin(clamp((C.hw(t) - u * s - 0.1) / 1.75, 0.03, 0.99)); return s * Math.min(Math.abs(l), m); };
export class Player {
  constructor(rider) { this.rider = rider; this.pos = V(); this.prev = V(); this.vel = V(); this.nrm = V(0, 1, 0); this.reset(-6, 1.5); }
  reset(t, u, v = 0) {
    const x = C.toX(t, u); this.pos.set(x, C.ground(x, -t), -t); this.prev.copy(this.pos); this.yaw = C.th(t); this.vel.set(Math.sin(this.yaw), 0, -Math.cos(this.yaw)).multiplyScalar(v);
    Object.assign(this, { air: false, airT: 0, pitch: 0, flip: 0, flips: 0, whip: 0, lean: 0, steer: 0, comp: 0, compV: 0, crouch: 0.3, crash: 0, crank: 0, charge: 0, slip: 0, speed: v, dist: 0, superm: 0, invul: v ? 1.5 : 0, impact: 0, wob: 0, lift: 0 }); C.groundNormal(this.pos.x, this.pos.z, this.nrm);
    this.rider.man.position.set(0, 0, 0); this.rider.man.quaternion.identity(); this.rider.bike.position.set(0, 0, 0); this.rider.bike.quaternion.identity(); this.rider.p.loose = 0;
  }
  get t() { return -this.pos.z; }
  step(dt, I, W) { // I=入力 W=出来事の受け皿
    this.prev.copy(this.pos); const L = W.level, p = this.pos, v = this.vel; this.invul = Math.max(0, this.invul - dt);
    if (this.crash > 0) return this.crashStep(dt, W);
    const t = this.t, u = C.toU(p.x, p.z), w = C.hw(t), au = Math.abs(u);
    const steerIn = W.finished ? clamp((C.th(t + 14) - u * 0.03 - this.yaw) * 3, -1, 1) : I.steer; this.steer = damp(this.steer, steerIn, Math.abs(steerIn) > Math.abs(this.steer) ? 7.5 : 11, dt);
    const brake = W.finished ? 0.75 : I.brake, pedal = W.finished || !W.go ? 0 : I.pedal;
    rideNormal(p.x, p.z, this.yaw, n);
    if (!this.air) {
      this.nrm.lerp(n, 1 - Math.exp(-28 * dt)).normalize();
      f.set(Math.sin(this.yaw), 0, -Math.cos(this.yaw)); f.addScaledVector(n, -f.dot(n)).normalize(); r.crossVectors(f, n).normalize();
      let vf = v.dot(f), vr = v.dot(r); const sp = Math.max(0, vf);
      // 重力（斜面に沿う分）
      vf += -G * f.y * dt; vr += -G * r.y * dt * 0.55;
      const dirt = Math.max(smooth(2210, 2070, p.y), smooth(3830, 3880, t)), deep = smooth(w + 0.2, w + 1.6, au) * (1 - 0.55 * dirt), tuck = sp > 13 && pedal && !brake ? 1 : 0;
      const k = lerp(0.0056, 0.0043, this.crouch) * (W.draft ? 0.80 : 1) * (W.boosting ? 0.80 : 1);
      let a = -(0.35 + deep * 5.5) - k * vf * vf - deep * 0.05 * vf; if (W.go) { if (pedal) a += 4.6 * clamp(1 - sp / 19, 0, 1); if (W.boosting) a += 7.5; } else a -= 0;
      if (brake) a -= brake * (W.finished ? 8.5 : 9.2); if (!W.go) { vf = 0; a = 0; vr = 0; }
      vf = Math.max(vf > 0 || a > 0 ? 0 : -1, vf + a * dt); if (vf < 0) vf = 0;
      // 曲がる
      const drift = brake > 0.2 && Math.abs(this.steer) > 0.35 && sp > 9; const grip = lerp(lerp(15, 18.5, dirt), 7, deep * 0.5) * (drift ? 0.62 : 1) * (1 + Math.abs(C.curv(t)) * 14);
      let yr = this.steer * Math.min(2.3, (grip * 1.02) / Math.max(sp, 3.2)) * (drift ? 1.75 : 1) * L.steer * clamp(sp / 2.5, 0, 1);
      if (L.assist && !W.finished) { const e = wrap(C.th(t + sp * 0.35) - this.yaw) - u * 0.006; yr += clamp(e, -0.6, 0.6) * L.assist * (Math.abs(I.steer) > 0.1 ? 0.55 : 1.5) * clamp(sp / 8, 0, 1); }
      this.yaw += yr * dt; const dv = clamp(vr, -grip * dt, grip * dt); vr -= dv; vf += Math.abs(dv) * 0.30 * (sp > 3 ? 1 : 0); this.slip = damp(this.slip, vr, 14, dt);
      f.set(Math.sin(this.yaw), 0, -Math.cos(this.yaw)); f.addScaledVector(n, -f.dot(n)).normalize(); r.crossVectors(f, n).normalize(); v.copy(f).multiplyScalar(vf).addScaledVector(r, vr);
      // 踏み込みジャンプ
      if (I.jump && W.go) this.charge = Math.min(1, this.charge + dt * 2.6); else if (this.charge > 0) { v.addScaledVector(n, 2.2 + 3.0 * this.charge); this.air = true; this.airT = 0; this.compV = -3; this.charge = 0; W.emit('hop'); }
      const oy = p.y; p.addScaledVector(v, dt); const g = C.ground(p.x, p.z);
      if (!this.air) { const fall = p.y - g; if (fall > 0.035 + sp * 0.0006) { this.air = true; this.airT = 0; p.y = Math.max(p.y, g); } else { const lift = (g - p.y) / dt; if (lift > 0.6) this.compV += lift * 0.09; p.y = g; } }
      this.speed = Math.hypot(vf, vr); this.dist += vf * dt; this.pitch = Math.asin(clamp(f.y, -1, 1)); this.whip = damp(this.whip, 0, 8, dt); this.flip = 0; this.superm = damp(this.superm, 0, 14, dt);
      const lat = (vf * yr) / G; this.lean = damp(this.lean, clamp(Math.atan(lat) * 0.92 + this.steer * 0.05, -0.95, 0.95), 9, dt); this.lean = wallLean(this.t, C.toU(this.pos.x, this.pos.z), this.lean);
      if (pedal && sp < 15 && W.go) this.crank -= dt * clamp(5 + sp * 0.75, 0, 13); else { const e = wrap(-this.crank); this.crank += e * Math.min(1, dt * 6); }
      this.pedaling = pedal && sp < 15; this.crouch = damp(this.crouch, tuck ? 1 : brake ? 0.05 : sp < 12 ? 0.18 : 0.5, 5, dt); this.drift = drift; this.deep = deep; this.dirt = dirt;
      if (sp > 4 && (deep > 0.3 || drift || Math.abs(vr) > 2)) W.power(-deep * 3 * dt);
    } else {
      if (this.airT === 0) { this.jx = p.x; this.jz = p.z; } this.airT += dt; v.y -= G * dt; const s2 = v.length(); v.addScaledVector(v, -0.0013 * s2 * dt); this.yaw += this.steer * 0.55 * dt; const h = Math.hypot(v.x, v.z), va = Math.atan2(v.x, -v.z), dv = clamp(wrap(this.yaw - va), -0.5, 0.5) * dt * 0.8; const c = Math.cos(va + dv), s = Math.sin(va + dv); v.x = s * h; v.z = -c * h;
      const oy = p.y; p.addScaledVector(v, dt); this.speed = v.length(); const g = C.ground(p.x, p.z), high = p.y - g; this.high = Math.max(this.airT < 0.05 ? 0 : this.high || 0, high);
      // 技：↓で後方宙返り、←→でひねり、Space で伸身
      if (I.brake && this.airT > 0.12 && high > 0.5 && !W.finished) { this.flip += 5.7 * dt; this.flipping = true; } else { const R = Math.round(this.flip / (2 * Math.PI)) * 2 * Math.PI; this.flip += clamp(R - this.flip, -5.2 * dt, 5.2 * dt); }
      this.superm = damp(this.superm, I.jump && this.airT > 0.2 && high > 0.8 ? 1 : 0, 9, dt); this.whip = damp(this.whip, this.steer * 0.95 * clamp(this.airT * 2, 0, 1), 5, dt); this.lean = damp(this.lean, this.steer * 0.35, 4, dt);
      this.pitch = damp(this.pitch, Math.atan2(v.y, h) * 0.85, 3.2, dt); this.crouch = damp(this.crouch, 0.55, 4, dt); this.drift = false; this.slip = 0; this.trick = (this.trick || 0) + dt * (this.superm * 1.2 + Math.abs(this.whip) * 0.5); this.pedaling = false; if (this.airT > 0.5) W.power(dt * 0.12);
      if (p.y <= g) {
        p.y = g; const vn = -v.dot(n); v.addScaledVector(n, vn); this.air = false; const off = Math.abs(wrap(this.flip)), side = Math.abs(this.whip);
        if (this.airT > 0.25) { this.impact = vn; this.compV += clamp(vn * 0.55, 0, 7); W.emit('land', { vn, air: this.airT, high: this.high, d: Math.hypot(p.x - this.jx, p.z - this.jz) });
          if (off > 1.0 || this.superm > 0.62 || vn > 17 * L.crash) { this.doCrash(W, off > 1 ? '回転が足りない' : this.superm > 0.62 ? '着地の体勢がまずい' : '着地が強すぎた'); return; }
          const fl = Math.round(this.flip / (2 * Math.PI)); const names = []; if (fl > 0) names.push(fl > 1 ? `バックフリップ ×${fl}` : 'バックフリップ'); if ((this.trick || 0) > 0.42) names.push(this.maxSup > 0.6 ? 'スーパーマン' : 'ウィップ'); if (this.airT > 2.25 && !names.length) names.push('ビッグエア');
          if (names.length) { const pt = fl * 0.42 + Math.min(0.3, (this.trick || 0) * 0.25) + this.airT * 0.06; W.power(pt); W.emit('trick', { name: names.join(' + '), air: this.airT, pt }); } }
        this.flip = 0; this.trick = 0; this.maxSup = 0; this.high = 0; } this.maxSup = Math.max(this.maxSup || 0, this.superm);
    }
    // 柵
    const u2 = C.toU(p.x, p.z), lim = C.limit(this.t);
    if (Math.abs(u2) > lim) { const s = Math.sign(u2), th = C.th(this.t), nx = Math.cos(th), nz = Math.sin(th), vo = (v.x * nx + v.z * nz) * s; const nxp = C.toX(this.t, s * lim); p.x = nxp; if (!this.air) p.y = C.ground(p.x, p.z); if (vo > 0) { v.x -= nx * s * vo * 1.35; v.z -= nz * s * vo * 1.35; v.multiplyScalar(1 - clamp(vo * 0.035, 0, 0.5)); const e = wrap(th - this.yaw); this.yaw += e * 0.35; if (vo > 11.5 * L.crash && !this.invul) { this.doCrash(W, C.inAlley(this.t) ? '壁に激突' : '柵に激突'); return; } if (vo > 2) W.emit('net', { vo }); } }
    // サスペンション
    this.compV += (-this.comp * 210 - this.compV * 17) * dt; if (!this.air) this.compV += (noise2(this.dist * 0.42, 2) + noise2(this.dist * 0.93, 7) * 0.7) * this.speed * dt * 1.15 + (C.stairAt(this.t) ? Math.sin((this.dist / C.STEP) * 6.283) * Math.min(this.speed, 20) * dt * 9 : 0); this.comp = clamp(this.comp + this.compV * dt, -0.35, 1);
  }
  doCrash(W, why) { this.crash = 0.001; this.cv = this.vel.clone(); this.cr = Math.random() < 0.5 ? -1 : 1; this.mp = V(0, 0.2, 0); this.mv = V((Math.random() - 0.5) * 3, 3.2, 0).add(this.vel.clone().multiplyScalar(0.25)); this.baseQ = this.rider.root.quaternion.clone(); W.emit('crash', { why, v: this.speed }); this.invul = 3; }
  crashStep(dt, W) {
    this.crash += dt; const p = this.pos, v = this.vel, k = Math.exp(-1.5 * dt); v.multiplyScalar(k); C.groundNormal(p.x, p.z, n); v.y -= G * dt; p.addScaledVector(v, dt); const g = C.ground(p.x, p.z); if (p.y < g) { p.y = g; const vn = v.dot(n); if (vn < 0) v.addScaledVector(n, -vn * 1.25); } const lim = C.hw(this.t) + 1.6, u = C.toU(p.x, p.z); if (Math.abs(u) > lim) p.x = C.toX(this.t, Math.sign(u) * lim);
    this.speed = v.length(); if (this.crash > 2.1) { const t = this.t; this.reset(t, clamp(C.toU(p.x, p.z), -2, 2) * 0.5, 9); W.emit('respawn'); }
  }
  pose(al, dt) { // 見た目に反映
    const R = this.rider, p = R.p; R.root.position.lerpVectors(this.prev, this.pos, al);
    if (this.crash > 0) {
      const c = this.crash, roll = Math.min(1, c * 3); R.bike.quaternion.setFromAxisAngle(ZA, this.cr * roll * 1.45); R.bike.position.set(this.cr * 0.4 * c, 0.12, 0.6 * c); q2.setFromAxisAngle(XA, -Math.min(c, 1.25) * 6.6); R.man.quaternion.setFromAxisAngle(ZA, -this.cr * roll * 1.3).multiply(q2); const h = Math.max(0, 1.4 * Math.sin(Math.min(Math.PI, c * 2.6))); tmp.set(0, 0.95, 0).applyQuaternion(R.man.quaternion); R.man.position.set(-tmp.x, 0.33 + h * 0.6 - tmp.y, -Math.min(c, 1.4) * 1.6 - tmp.z); p.loose = Math.min(1, c * 4) * (1 - 0.4 * Math.min(1, c / 2)); p.t = c * (1 - c * 0.2); R.apply(0); return;
    }
    // 姿勢：路面の傾き＋向き＋倒し込み
    if (!this.air) { f.set(Math.sin(this.yaw), 0, -Math.cos(this.yaw)); f.addScaledVector(this.nrm, -f.dot(this.nrm)).normalize(); tmp.copy(this.nrm).lerp(UP, 0.35).normalize(); r.crossVectors(f, tmp).normalize(); tmp.crossVectors(r, f); m4.makeBasis(r, tmp, f.negate()); q1.setFromRotationMatrix(m4); this.gq = (this.gq || new THREE.Quaternion()).copy(q1); }
    else { q1.setFromAxisAngle(UP, -this.yaw); q2.setFromAxisAngle(XA, this.pitch + this.flip); q1.multiply(q2); if (this.airT < 0.25 && this.gq) { q1.slerp(this.gq, 1 - this.airT / 0.25); } }
    q2.setFromAxisAngle(ZA, -this.lean); q1.multiply(q2); if (Math.abs(this.whip) > 0.01) { q2.setFromAxisAngle(UP, -this.whip * 0.75); q1.multiply(q2); q2.setFromAxisAngle(ZA, -this.whip * 0.55); q1.multiply(q2); }
    R.root.quaternion.slerp(q1, 1 - Math.exp(-(this.air ? 22 : 26) * dt));
    const sp = this.speed; p.steer = clamp(this.steer * lerp(0.55, 0.05, clamp(sp / 16, 0, 1)) - clamp(this.slip * 0.05, -0.45, 0.45), -0.6, 0.6); const ped = this.pedaling ? Math.sin(this.crank) : 0; p.sway = clamp(-this.lean * 0.42 + ped * 0.45 - this.whip * 0.3, -1, 1); p.crouch = clamp(this.crouch + this.charge * 0.35, 0, 1.15); p.comp = clamp(this.comp + this.charge * 0.35, -0.3, 1); p.crank = this.crank; p.twist = this.whip * 0.35; p.look = clamp(this.steer * 0.7 + this.lean * 0.3, -0.8, 0.8); p.stretch = this.superm; p.style = 0;
    R.apply(this.air ? sp * dt * 0.6 : sp * dt); R.root.updateMatrixWorld(true);
  }
}

export const RIVALS = [
  ['L. モロー', '7', '#1557c0', '#ffffff', '#12161f', '#1557c0', '#e8edf5'], ['K. ハウゲン', '21', '#c8102e', '#f5f5f5', '#1a1d26', '#f2f2f2', '#c8102e'], ['M. ロッシ', '14', '#0c8a4f', '#ffffff', '#20242c', '#0c8a4f', '#d9f24a'], ['S. 風間', '33', '#f3f4f6', '#d61f2c', '#23262e', '#d61f2c', '#ffffff'], ['T. ベルガー', '9', '#f2b705', '#14161b', '#14161b', '#f2b705', '#14161b'], ['A. ノヴァク', '45', '#6d2fb5', '#ffd23f', '#191522', '#ffd23f', '#6d2fb5'],
  ['J. オルセン', '18', '#0fa3b8', '#ff6b2c', '#1a2733', '#0fa3b8', '#ff6b2c'], ['R. 白石', '52', '#ef5da8', '#ffffff', '#24202a', '#ffffff', '#ef5da8'], ['D. キャロル', '3', '#1e2a3a', '#7fd13b', '#1e2a3a', '#7fd13b', '#1e2a3a'], ['E. ヴェガ', '27', '#e8590c', '#1a1a1a', '#2a2a2e', '#1a1a1a', '#e8590c'], ['P. リンド', '61', '#9aa4b2', '#0b3d91', '#1f2631', '#0b3d91', '#c9d1db'],
].map(([name, no, jacket, accent, pants, helmet, bike]) => ({ name, no, jacket, accent, pants, helmet, bike }));

export class Rival {
  constructor(rider, i) { this.rider = rider; this.i = i; this.R = rng(100 + i * 7); this.pos = V(); this.prev = V(); this.skill = 1.035 - i * 0.0125; this.reset(); }
  reset() { const slot = this.slot ?? (this.i < 3 ? this.i : this.i + 1);
    this.n = null; this.flip = 0; this.whip = 0; this.auto = this.told = false; this.seen = 0; this.rt = 0; this.rider.p.stretch = 0; const  row = Math.floor(slot / 6), col = slot % 6; this.t0 = -5 - row * 3.2 - col * 0.001; this.t = this.t0; this.u = (col - 2.5) * 3.1 + (row ? 1.2 : 0); this.v = 0; this.uv = 0; this.y = C.ground(C.toX(this.t, this.u), -this.t); this.vy = 0; this.air = false; this.airT = 0; this.crash = 0; this.off = (this.R() - 0.5) * 5; this.offT = 2; this.delay = 0.08 + this.R() * 0.35; this.lean = 0; this.crank = this.R() * 6; this.comp = 0; this.trick = 0; this.done = 0; this.pitch = 0; this.nrm = V(0, 1, 0); this.rider.p.loose = 0; this.rider.man.position.set(0, 0, 0); this.rider.man.quaternion.identity(); this.rider.bike.quaternion.identity(); this.rider.bike.position.set(0, 0, 0); this.place(); this.prev.copy(this.pos); }
  place() { this.pos.set(C.toX(this.t, this.u), this.y, -this.t); }
  stand() { this.crash = 0; this.rider.p.loose = 0; this.rider.man.position.set(0, 0, 0); this.rider.man.quaternion.identity(); this.rider.bike.quaternion.identity(); this.rider.bike.position.set(0, 0, 0); }
  follow(dt, W) { // ほかの端末の選手：届いた位置から「いま」を先読みして、なめらかに寄せる
    this.prev.copy(this.pos); const n = this.n; if (!n || !W.go) return; const age = clamp(W.clock - n.c, 0, 2.5), t = n.t + n.rt * age, far = Math.abs(t - this.t) > 30, w = Math.max(0.5, C.limit(t)), u = clamp(n.u + n.uv * Math.min(age, 0.35), -w, w);
    this.t = far ? t : damp(this.t + n.rt * dt, t, 6, dt); this.u = far ? u : damp(this.u, u, 9, dt); this.v = damp(this.v, n.v, 8, dt); this.uv = damp(this.uv, n.uv, 8, dt); const gy = C.ground(C.toX(this.t, this.u), -this.t), y = n.f & 1 ? n.y + n.vy * age - 4.905 * age * age : gy, was = this.air;
    this.air = !!(n.f & 1) && y > gy + 0.04; this.airT = this.air ? (was ? this.airT + dt : 0) : 0; this.y = Math.max(gy, far ? y : damp(this.y, y, this.air ? 16 : 30, dt)); this.vy = n.vy - G * age; this.trick = n.f & 4 ? 1 : 0; this.flip = this.air ? damp(this.flip, n.flip, 14, dt) : 0; this.whip = damp(this.whip, n.whip, 10, dt); this.comp = damp(this.comp, this.air ? -0.2 : 0.14, 8, dt);
    if (n.f & 2) this.crash += dt; else if (this.crash) this.stand(); this.place();
  }
  step(dt, W, all, pl) {
    if (this.ghost) { this.follow(dt, W); return; } this.prev.copy(this.pos); if (!W.go) return; if ((this.delay -= dt) > 0) return;
    if (this.crash > 0) { this.crash += dt; this.v *= Math.exp(-1.6 * dt); this.t += this.v * dt * 0.8; this.y = C.ground(C.toX(this.t, this.u), -this.t); this.place(); if (this.crash > 2.4) { this.crash = 0; this.v = 8; this.rider.p.loose = 0; this.rider.man.position.set(0, 0, 0); this.rider.man.quaternion.identity(); this.rider.bike.quaternion.identity(); this.rider.bike.position.set(0, 0, 0); } return; }
    const t = this.t, th = C.th(t), c = Math.cos(th), w = C.hw(t), g = Math.atan((C.cy(t - 3) - C.cy(t + 3)) / 6 * c); const gap = (W.lead ?? pl.t) - t; // 差が開きすぎない加減
    const rub = W.finished && !W.net ? 1 : 1 + clamp(gap / 520, -0.075, 0.085), sk = this.skill * W.level.ai * rub;
    const k = 0.00445 / (sk * sk); let a = G * Math.sin(g) - 0.45 - k * this.v * this.v + 5 * clamp(1 - this.v / 19, 0, 1);
    // 先の曲がりに合わせて減速
    let vmax = 60; for (const d of [6, 16, 30, 46]) { const kk = Math.abs(C.curv(t + d)); if (kk > 0.002) vmax = Math.min(vmax, Math.sqrt((17.2 * sk * sk) / kk) + d * 0.10); } if (this.v > vmax && !this.air) a -= Math.min(10, (this.v - vmax) * 4); if (t >= C.FINISH && !this.done) this.done = W.clock; if (t > C.FINISH + 8) a = -8.5;
    this.v = Math.max(t > C.FINISH ? 0 : 1, this.v + (this.air ? -0.4 : a) * dt); this.rt = this.v * c * Math.cos(this.air ? 0 : g); this.t += this.rt * dt;
    // 走る位置：内側＋個性＋よけ
    if ((this.offT -= dt) < 0) { this.offT = 1.5 + this.R() * 3; this.off = (this.R() - 0.5) * w * 0.85; }
    let tu = C.curv(t + this.v * 0.7) * 260 + this.off; const lim = Math.max(0.9, w - 1.3); tu = clamp(tu, -lim, lim); if (C.inAlley(t) && t < C.AVENUE) tu *= 0.8; if (t > C.FINISH + 5) tu = (this.i - 5) * 2.1; let push = 0; for (const o of all) if (o !== this && !o.crash) { const dt2 = o.t - t, du = o.u - this.u; if (dt2 > -1.8 && dt2 < 4.5 && Math.abs(du) < 1.25) push -= (du >= 0 ? 1 : -1) * (1.25 - Math.abs(du)) * 9; }
    const pu = C.toU(pl.pos.x, pl.pos.z), dp = pl.t - t; if (dp > -1.6 && dp < 4.5 && Math.abs(pu - this.u) < 1.2) push -= (pu >= this.u ? 1 : -1) * (1.2 - Math.abs(pu - this.u)) * 9;
    this.uv = damp(this.uv, clamp((tu - this.u) * 0.95 + push, -6.5, 6.5) * clamp(this.v / 9, 0, 1), this.air ? 0.4 : 4, dt); { const m = C.inAlley(t) ? w - 0.15 : w + 0.6; this.u = clamp(this.u + this.uv * dt, -m, m); }
    const x = C.toX(this.t, this.u), gy = C.ground(x, -this.t);
    if (this.air) { this.airT += dt; this.vy -= G * dt; this.y += this.vy * dt; if (this.y <= gy) { this.y = gy; this.air = false; this.comp = 0.7; if (this.trick && this.airT < 1.05) this.crash = 0; this.trick = 0; } } else { const vy = (gy - this.y) / dt, ball = this.y + this.vy * dt - 0.5 * G * dt * dt; if (ball > gy + 0.045 && this.v > 10) { this.air = true; this.airT = 0; this.y = ball; this.trick = this.vy > this.v * -0.12 && this.R() < 0.25 ? 1 : 0; } else { this.y = gy; this.vy = clamp(damp(this.vy, vy, 60, dt), -50, 20); } }
    this.comp = damp(this.comp, this.air ? -0.2 : 0.12 + 0.12 * noise2(this.t * 0.4, this.i), 8, dt); this.place();
  }
  pose(al, dt, vis) {
    const R = this.rider; R.root.position.lerpVectors(this.prev, this.pos, al); if (!vis) return; const p = R.p, sp = this.v;
    if (this.crash > 0) { const c = this.crash; R.bike.quaternion.setFromAxisAngle(ZA, Math.min(1, c * 3) * 1.45); R.bike.position.set(0.5 * c, 0.1, 0.5); q2.setFromAxisAngle(XA, -Math.min(c, 1.2) * 6.4); R.man.quaternion.setFromAxisAngle(ZA, -Math.min(1, c * 3) * 1.3).multiply(q2); tmp.set(0, 0.95, 0).applyQuaternion(R.man.quaternion); R.man.position.set(-tmp.x, 0.4 - tmp.y, -c - tmp.z); p.loose = 0.8; p.t = c; R.apply(0); return; }
    const yaw = C.th(this.t) + Math.atan2(this.uv, Math.max(4, sp)); C.groundNormal(this.pos.x, this.pos.z, n); this.nrm.lerp(n, 1 - Math.exp(-14 * dt)).normalize(); const kv = C.curv(this.t); this.lean = damp(this.lean, clamp(Math.atan((sp * sp * kv) / G) * 0.75 + this.uv * 0.05, -0.85, 0.85) * (this.air ? 0.3 : 1), 7, dt); if (this.ghost && this.n) this.lean = damp(this.lean, this.n.lean, 12, dt); this.lean = wallLean(this.t, this.u, this.lean);
    if (!this.air) { f.set(Math.sin(yaw), 0, -Math.cos(yaw)); f.addScaledVector(this.nrm, -f.dot(this.nrm)).normalize(); tmp.copy(this.nrm).lerp(UP, 0.35).normalize(); r.crossVectors(f, tmp).normalize(); tmp.crossVectors(r, f); this.pitch = Math.asin(clamp(f.y, -1, 1)); m4.makeBasis(r, tmp, f.negate()); q1.setFromRotationMatrix(m4); } else { this.pitch = damp(this.pitch, Math.atan2(this.vy, sp) * 0.8, 3, dt); q1.setFromAxisAngle(UP, -yaw); q2.setFromAxisAngle(XA, this.pitch + this.flip); q1.multiply(q2); }
    q2.setFromAxisAngle(ZA, -this.lean - (this.trick ? Math.sin(Math.min(1, this.airT) * Math.PI) * 0.5 : 0)); q1.multiply(q2); if (Math.abs(this.whip) > 0.01) { q2.setFromAxisAngle(UP, -this.whip * 0.75); q1.multiply(q2); } if (this.ghost && this.n) p.stretch = damp(p.stretch || 0, this.n.sup, 9, dt); R.root.quaternion.slerp(q1, 1 - Math.exp(-16 * dt));
    const ped = sp < 14 && !this.air && this.t < C.FINISH; if (ped) this.crank -= dt * (5 + sp * 0.7); else this.crank += wrap(-this.crank) * Math.min(1, dt * 5); p.crank = this.crank; p.sway = clamp(-this.lean * 0.4 + (ped ? Math.sin(this.crank) * 0.45 : 0), -1, 1); p.crouch = damp(p.crouch, ped ? 0.15 : this.air ? 0.5 : 0.9 - Math.abs(this.lean) * 0.5, 4, dt); p.comp = this.comp; p.look = clamp(kv * 14, -0.5, 0.5); p.steer = clamp(this.uv * 0.02, -0.2, 0.2); p.style = damp(p.style, this.trick && this.airT > 0.15 && this.vy > -14 ? 1 : 0, 9, dt); if (this.t > C.FINISH + 14) { p.style = damp(p.style, this.i < 4 ? 1 : 0, 3, dt); p.crouch = 0; }
    R.apply(sp * dt);
  }
}
