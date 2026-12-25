// 麓の旧市街：石壁の路地・階段・家並み・大通りと、全区間のジャンプ台
import * as THREE from 'three';
import * as C from './course.js';
import { std, canvasTex } from './common.js';
import { rng, clamp } from './noise.js';
import { mg, tube } from './rider.js';
import { leafMat, blobGeo } from './nature.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const FONT = '"Barlow Condensed","Arial Narrow",sans-serif', JP = '"Noto Sans JP"';
const [A0, A1] = C.ALLEY, AV = C.AVENUE;
const P = (t, u) => [C.toX(t, u), -t];
const gnd = (t, u) => C.ground(C.toX(t, u), -t) - (Math.abs(u) < 16 ? C.kick(t, u) : 0);

// 面をためて1つの形にまとめる
class Acc {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; }
  quad(a, b, c, d, n, uv, col = [1, 1, 1]) { // a→b→c→d の順（表は n の側）
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const f = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] >= 0, L = f ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2], Q = [a, b, c, d];
    for (const i of L) { this.p.push(...Q[i]); this.n.push(...n); this.uv.push(...uv[i]); this.c.push(...col); }
  }
  mesh(scene, mat, cast = true) {
    if (!this.p.length) return null; const g = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.uv, 2], ['aTint', this.c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
    const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; scene.add(m); return m;
  }
}
// 区間ごとに分けて、見えない所を描かないようにする
class Bins { constructor(size = 90) { this.s = size; this.m = new Map(); } at(t) { const k = Math.floor(t / this.s); if (!this.m.has(k)) this.m.set(k, new Acc()); return this.m.get(k); } mesh(scene, mat, cast) { for (const a of this.m.values()) a.mesh(scene, mat, cast); } }

// ---------- 建物の正面の絵（16種類の窓・戸口） ----------
function facadeTextures(size) {
  const N = 4, S = size / N, draw = (mask) => (c) => {
    const col = (k, plaster, glass) => (mask ? (plaster ? '#ff0000' : glass ? '#00ff00' : '#000000') : k);
    for (let i = 0; i < 16; i++) {
      const r = rng(60 + i), x0 = (i % N) * S, y0 = Math.floor(i / N) * S, k = S / 100; c.save(); c.beginPath(); c.rect(x0, y0, S, S); c.clip(); c.translate(x0, y0); c.scale(k, k);
      const R = (q, x, y, w, h, p, g) => { c.fillStyle = col(q, p, g); c.fillRect(x, y, w, h); };
      R('#ece8e0', 0, 0, 100, 100, 1); if (!mask) for (let j = 0; j < 260; j++) { const v = r(); c.fillStyle = v > 0.5 ? 'rgba(255,255,255,.10)' : 'rgba(70,50,30,.055)'; const w = 3 + r() * 26; c.fillRect(r() * 110 - 10, r() * 100, w, 1 + r() * 7); }
      const glass = (x, y, w, h, nx = 2, ny = 3) => { R('#1a242c', x, y, w, h, 0, 1); if (!mask) { const g = c.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, 'rgba(150,190,220,.55)'); g.addColorStop(0.5, 'rgba(40,60,80,.1)'); g.addColorStop(1, 'rgba(20,20,24,.5)'); c.fillStyle = g; c.fillRect(x, y, w, h); if (r() < 0.6) { c.fillStyle = 'rgba(240,235,225,.55)'; c.fillRect(x, y, w * 0.28, h); c.fillRect(x + w * 0.72, y, w * 0.28, h); } } for (let a = 0; a <= nx; a++) R('#efe9dc', x + (w * a) / nx - 0.8, y, 1.6, h); for (let b = 0; b <= ny; b++) R('#efe9dc', x, y + (h * b) / ny - 0.7, w, 1.4); };
      const shut = (x, y, w, h, q, open) => { if (!mask) { c.fillStyle = 'rgba(0,0,0,.30)'; c.fillRect(x + 1.5, y + 2, w + 1.5, h + 1); } R(q, x, y, w, h); if (!mask) { for (let j = y + 3; j < y + h - 2; j += 2.4) { c.fillStyle = 'rgba(0,0,0,.34)'; c.fillRect(x + 2, j, w - 4, 1); c.fillStyle = 'rgba(255,255,255,.13)'; c.fillRect(x + 2, j + 1, w - 4, 0.8); } c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(x, y + h / 2 - 1, w, 2); } };
      const frame = (x, y, w, h, q = '#e2d9c6') => { if (!mask) { c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(x - 3, y - 2, w + 9, h + 9); } R(q, x - 4, y - 4, w + 8, h + 8); R(q, x - 6, y + h + 3, w + 12, 4.5); if (!mask) { c.fillStyle = 'rgba(0,0,0,.32)'; c.fillRect(x - 6, y + h + 7.5, w + 12, 3); c.fillRect(x, y, w, 3); } };
      const G = ['#2f6b4c', '#3b7a58', '#6b4a30', '#2c5a6b'][i % 4];
      if (i === 1) { frame(35, 22, 30, 50); glass(35, 22, 30, 50); shut(16, 20, 18, 54, G, 1); shut(66, 20, 18, 54, G, 1); }
      if (i === 2) { frame(33, 22, 34, 50); shut(33, 22, 17, 50, '#2f6b4c'); shut(50, 22, 17, 50, '#2f6b4c'); }
      if (i === 3) { frame(35, 24, 30, 46); glass(35, 24, 30, 46); shut(16, 22, 18, 50, '#7a4a2a', 1); shut(66, 22, 18, 50, '#7a4a2a', 1); R('#6b4326', 32, 72, 36, 9); if (!mask) for (let j = 0; j < 70; j++) { c.fillStyle = ['#d8324a', '#e86ba0', '#3c7a35', '#2f6b2c', '#f2f2f2'][(r() * 5) | 0]; c.beginPath(); c.arc(32 + r() * 36, 66 + r() * 9, 1.6, 0, 7); c.fill(); } }
      if (i === 4) { frame(33, 10, 34, 84); glass(33, 10, 34, 84, 2, 5); shut(13, 8, 19, 86, '#2f6b4c', 1); shut(68, 8, 19, 86, '#2f6b4c', 1); }
      if (i === 5) { R('#b9b0a0', 8, 4, 84, 96); if (!mask) { c.fillStyle = 'rgba(0,0,0,.4)'; c.fillRect(16, 12, 68, 88); } R('#5b3a22', 18, 14, 64, 86); if (!mask) for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) { c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 1.6; c.strokeRect(23 + a * 30, 20 + b * 26, 24, 21); c.strokeStyle = 'rgba(255,220,170,.22)'; c.strokeRect(24.5 + a * 30, 21.5 + b * 26, 24, 21); } R('#d8b040', 52, 58, 3, 5); }
      if (i === 6 || i === 12) { R('#d6cdbb', 0, 0, 100, 100); if (!mask) { c.fillStyle = 'rgba(0,0,0,.22)'; for (let j = 0; j < 7; j++) c.fillRect(0, j * 15, 100, 1.4); } const p = (q, g, e) => { c.fillStyle = col(q, 0, g); c.beginPath(); c.moveTo(16 - e, 100); c.lineTo(16 - e, 44); c.arc(50, 44, 34 + e, Math.PI, 0); c.lineTo(84 + e, 100); c.fill(); }; p('#a89e8c', 0, 4); p('#141a20', 1, 0); R('#3a2c22', 16, 62, 68, 2.5); R('#3a2c22', 49, 12, 2.5, 88); if (!mask) { const g = c.createLinearGradient(0, 40, 0, 100); g.addColorStop(0, 'rgba(255,200,120,.05)'); g.addColorStop(1, 'rgba(255,196,110,.55)'); c.fillStyle = g; c.fillRect(18, 64, 64, 36); } if (i === 12) for (let a = 0; a < 10; a++) R(a % 2 ? '#f4efe4' : '#b3261e', 4 + a * 9.2, 34, 9.2, 20 + (a % 2)); }
      if (i === 7) { if (!mask) for (let j = 0; j < 5; j++) for (let a = -1; a < 3; a++) { const ox = j % 2 ? 0 : 25; c.fillStyle = 'rgba(0,0,0,.26)'; c.fillRect(ox + a * 50, j * 20 + 18, 50, 2.2); c.fillRect(ox + a * 50 + 48, j * 20, 2.2, 20); c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(ox + a * 50, j * 20, 48, 1.6); } }
      if (i >= 8 && i <= 11) { const h = i === 10 ? 38 : i === 11 ? 80 : 58, y = i === 10 ? 32 : i === 11 ? 18 : 26; frame(32, y, 36, h, '#f1e9d6'); glass(32, y, 36, h, 2, i === 10 ? 2 : 4); if (i !== 10) { R('#f1e9d6', 24, y - 10, 52, 5); if (!mask) { c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(24, y - 5, 52, 2.4); } c.fillStyle = col('#f1e9d6'); c.beginPath(); if (i === 9) c.arc(50, y - 9, 24, Math.PI, 0); else { c.moveTo(22, y - 10); c.lineTo(50, y - 23); c.lineTo(78, y - 10); } c.fill(); if (!mask) { c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1.6; c.stroke(); } } shut(32, y, 9, h, '#4d6b52', 1); shut(59, y, 9, h, '#4d6b52', 1); }
      if (i === 13) { R('#cfc6b4', 6, 14, 88, 86); R('#7f8a90', 12, 20, 76, 80); if (!mask) for (let j = 22; j < 100; j += 5) { c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(12, j, 76, 1.2); } }
      if (i === 15 && !mask) { c.fillStyle = 'rgba(90,70,50,.7)'; c.fillRect(46, 0, 5, 100); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(51, 0, 3, 100); }
      c.restore();
    }
  };
  return [canvasTex(size, size, draw(false)), canvasTex(size, size, draw(true), { linear: true })];
}
const cell = (i, f = 1) => { const e = 0.012, x = (i % 4) / 4, y = 1 - Math.floor(i / 4) / 4, a = x + e / 4, b = x + (1 - e) / 4, c = y - e / 4, d = y - (1 - e) / 4 * f; return [[a, d], [b, d], [b, c], [a, c]]; };

const hex = (h) => { const k = new THREE.Color(h); return [k.r, k.g, k.b]; };
const TINT = ['#e8b765', '#dca050', '#e9c98c', '#d98c5a', '#c96f4a', '#efdcb4', '#e3a778', '#d8b98a', '#eec27a', '#cf8a66', '#f0e6d0'].map(hex), GRAND = ['#efc878', '#f1d79c', '#e6b266', '#eccb95', '#e9bd84', '#f3e3bd'].map(hex), CREAM = hex('#efe6d2');

export async function buildTown(scene, q, tick) {
  const R = rng(2718), people = [], face = new Bins(), roof = new Bins(), stone = new Bins(), rail = new Bins(), [tx, mk] = facadeTextures(q.lowGeo ? 1024 : 2048); await tick(0.2);
  const tintH = { vHead: 'attribute vec3 aTint; varying vec3 vTn;', vEnd: 'vTn=aTint;' };
  const faceM = std({ map: tx, roughness: 0.92 }, { ...tintH, key: 'facade', uniforms: { uMask: { value: mk } }, fHead: 'varying vec3 vTn; uniform sampler2D uMask; float gGl;',
    fMap: `{ vec4 m=texture2D(uMask,vMapUv); gGl=smoothstep(.4,.6,m.g); float a=texture2D(uNoise,vec2(vWP.x+vWP.z,vWP.y)*.055).a, b=texture2D(uNoise,vec2((vWP.x+vWP.z)*.9,vWP.y*.09)).b, c=texture2D(uNoise,vec2(vWP.x-vWP.z,vWP.y)*.42).a; vec3 t=vTn*mix(.70,1.12,a*.55+c*.45)*mix(1.,.72,smoothstep(.55,.78,b)*.7); diffuseColor.rgb*=mix(vec3(1.),t,smoothstep(.3,.7,m.r)); }`,
    fRough: 'roughnessFactor=mix(roughnessFactor,.07,gGl);', fNormal: 'normal=normalize(normal+(texture2D(uNoise,vec2(vWP.x-vWP.z,vWP.y)*.35).rgb-.5)*.22*(1.-gGl));' });
  const roofM = std({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide }, { ...tintH, key: 'rooftile', fHead: 'varying vec3 vTn; varying vec2 vRu;', vHead: tintH.vHead + ' varying vec2 vRu;', vEnd: 'vTn=aTint; vRu=uv;', fMap: `{ vec2 q=vRu*vec2(4.6,2.6); float n=texture2D(uNoise,vWP.xz*.23).a, id=hash12(floor(q)); float fd=smoothstep(70.,18.,distance(vWP,cameraPosition)); float r=abs(fract(q.x)-.5)*2.; diffuseColor.rgb=mix(vec3(.36,.13,.07),vec3(.60,.28,.16),mix(.5,id,fd)*.6+n*.4)*mix(.86,mix(1.12,.42,r*r),fd)*mix(.92,mix(.6,1.05,smoothstep(0.,.25,fract(q.y))),fd); }` });
  const stoneM = std({ color: 0xffffff, roughness: 0.93 }, { ...tintH, key: 'wallstone', vHead: tintH.vHead + ' varying vec2 vRu;', vEnd: 'vTn=aTint; vRu=uv;', fHead: 'varying vec3 vTn; varying vec2 vRu; vec4 gS; float gPl;',
    fMap: `{ gPl=step(1.5,vTn.r); gS=texture2D(uStone,vRu/vec2(3.6,2.9)); vec4 s2=texture2D(uStone,vRu/vec2(1.5,1.25)+.3); float n=texture2D(uNoise,vRu*.06).a, m=texture2D(uNoise,vRu*.21).b;
      vec3 st=mix(vec3(.20,.155,.105),vec3(.50,.40,.275),gS.b*.7+s2.b*.3)*mix(.30,1.08,smoothstep(.06,.55,gS.a))*(.72+.5*n); st=mix(st,vec3(.10,.13,.045),smoothstep(.56,.72,m)*.55*smoothstep(.2,.7,gS.a));
      vec3 pl=mix(vec3(.40,.30,.18),vec3(.62,.48,.30),n*.6+m*.4)*(.8+.35*texture2D(uNoise,vec2(vRu.x*.6,vRu.y*.05)).a); pl=mix(pl,st,smoothstep(.60,.68,texture2D(uNoise,vRu*.045+.5).b)*.8);
      diffuseColor.rgb=mix(st*vTn,pl,gPl); }`,
    fNormal: 'vec3 sn=mix(vec3((gS.rg-.5)*1.5,0.),(texture2D(uNoise,vRu*.5).rgb-.5)*.35,gPl); normal=normalize(normal+(viewMatrix*vec4(sn.x*.7,sn.y,sn.x*.7,0.)).xyz);' });
  const bars = canvasTex(128, 64, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#1b1d20'; for (let i = 0; i < 8; i++) c.fillRect(i * 16 + 6, 0, 4, h); c.fillRect(0, 0, w, 7); c.fillRect(0, h - 6, w, 6); }, { repeat: true });
  const railM = std({ map: bars, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6 }, { key: 'std' });

  const beam = (acc, a, b, y0, y1, o, d, tint, id = 0) => { // 壁から d だけ出っ張る横材
    const A = [a[0], a[1]], B = [b[0], b[1]], F = (p, y, k) => [p[0] + o[0] * k, y, p[1] + o[1] * k], uv = cell(id, 0.2), n = [o[0], 0, o[1]];
    acc.quad(F(A, y0, d), F(B, y0, d), F(B, y1, d), F(A, y1, d), n, uv, tint); acc.quad(F(A, y1, 0), F(B, y1, 0), F(B, y1, d), F(A, y1, d), [0, 1, 0], uv, tint); acc.quad(F(A, y0, 0), F(B, y0, 0), F(B, y0, d), F(A, y0, d), [0, -1, 0], uv, tint);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, e = [(b[0] - a[0]) / l, 0, (b[1] - a[1]) / l]; for (const [p, s] of [[A, -1], [B, 1]]) acc.quad(F(p, y0, 0), F(p, y0, d), F(p, y1, d), F(p, y1, 0), [e[0] * s, 0, e[2] * s], uv, tint);
  };
  // 1枚の壁面。上から階を割り付け、地面に届いた所で止める
  const facade = (acc, a, b, ga, gb, yT, o, bw, fh, tint, style, balc) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nb = Math.max(1, Math.round(L / bw)), n = [o[0], 0, o[1]], mid = (f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    for (let i = 0; i < nb; i++) {
      const p = mid(i / nb), r = mid((i + 1) / nb), door = style === 'a' && i === (nb >> 1) && R() < 0.8, g0 = ga + (gb - ga) * (i / nb), g1 = ga + (gb - ga) * ((i + 1) / nb), gm = Math.max(g0, g1), gl = Math.min(g0, g1) - 0.8, Q = (y0, y1, id, f = 1) => acc.quad([p[0], y0, p[1]], [r[0], y0, r[1]], [r[0], y1, r[1]], [p[0], y1, p[1]], n, cell(id, f), tint);
      const band = style === 'g' ? 0.9 : 0.55; Q(yT - band, yT, 0, 0.2); let y = yT - band, f = 0;
      while (y - fh > gm + 0.25) {
        const low = y - fh * 2 <= gm + 0.25; let id;
        if (style === 'g') id = low ? (i % 3 === 1 ? 12 : 6) : f === 0 ? 10 : f % 2 ? 8 : (i % 3 === 1 ? 11 : 9); else if (style === 's') id = R() < 0.45 ? 0 : 2; else { const k = R(); id = k < 0.46 ? 1 : k < 0.66 ? 2 : k < 0.80 ? 3 : k < 0.9 ? 0 : 15; }
        const bal = balc && !low && (style === 'g' ? id === 11 : R() < 0.13); if (bal) id = style === 'g' ? 11 : 4; if (low && style === 'g' && y - fh - gm < 1.2) { Q(gm, y, id); y = gm; break; }
        Q(y - fh, y, id); if (bal) { const m0 = mid((i + 0.1) / nb), m1 = mid((i + 0.9) / nb), yb = y - fh + (style === 'g' ? 0.1 : 0.05), dp = 0.85; beam(acc, m0, m1, yb - 0.16, yb, o, dp, CREAM); const ra = rail.at(-a[1]), w = Math.hypot(m1[0] - m0[0], m1[1] - m0[1]), O = (m, k) => [m[0] + o[0] * k, m[1] + o[1] * k], e0 = O(m0, dp), e1 = O(m1, dp), rq = (u, v, l, nn) => ra.quad([u[0], yb, u[1]], [v[0], yb, v[1]], [v[0], yb + 0.95, v[1]], [u[0], yb + 0.95, u[1]], nn, [[0, 0], [l, 0], [l, 1], [0, 1]]); rq(e0, e1, w, n); rq([m0[0], m0[1]], e0, dp, n); rq([m1[0], m1[1]], e1, dp, n); if (R() < 0.75) { const c = O(mid((i + 0.3 + R() * 0.4) / nb), 0.45); people.push([c[0], yb, c[1], Math.atan2(o[0], o[1])]); if (R() < 0.5) { const c2 = O(mid((i + 0.75) / nb), 0.45); people.push([c2[0], yb, c2[1], Math.atan2(o[0], o[1])]); } } }
        y -= fh; f++; if (style === 'g' && f % 2 === 1) beam(acc, p, r, y - 0.12, y + 0.12, o, 0.16, CREAM);
      }
      if (y > gl) Q(gl, y, style === 'g' ? 7 : 0, clamp((y - gl) / fh, 0.1, 1)); if (style === 'a' && !door && y - gm > 1.75) { const h = Math.min(1.5, y - gm - 0.55), m0 = mid((i + 0.5) / nb - 0.85 / L), m1 = mid((i + 0.5) / nb + 0.85 / L), yb = gm + 0.5 + (y - gm - 0.5 - h) * 0.55, F = (m) => [m[0] + o[0] * 0.02, m[1] + o[1] * 0.02], u = F(m0), v = F(m1); if (h > 0.9) acc.quad([u[0], yb, u[1]], [v[0], yb, v[1]], [v[0], yb + h, v[1]], [u[0], yb + h, u[1]], n, cell(R() < 0.5 ? 2 : 1), tint); }
      if (door) { const m0 = mid((i + 0.5) / nb - 0.62 / L), m1 = mid((i + 0.5) / nb + 0.62 / L), g = (g0 + g1) / 2 - 0.1, F = (m) => [m[0] + o[0] * 0.05, m[1] + o[1] * 0.05], u = F(m0), v = F(m1); acc.quad([u[0], g, u[1]], [v[0], g, v[1]], [v[0], g + 2.25, v[1]], [u[0], g + 2.25, u[1]], n, cell(5), tint); }
    }
    beam(acc, a, b, yT - 0.32, yT, o, style === 'g' ? 0.55 : 0.22, CREAM);
  };
  // 建物：道なりの座標（t0〜t1, u0〜u1）の箱に屋根をのせる
  const house = (t0, t1, s, u0, D, H, style, tint, opt = {}) => {
    const bent = !opt.solid && Math.abs(C.th(t1) - C.th(t0)) > 0.12, n = bent ? Math.max(2, Math.ceil((t1 - t0) / 3.2)) : 1, ts = [...Array(n + 1)].map((_, i) => t0 + ((t1 - t0) * i) / n), g = (t, u) => gnd(t, u), G0 = ts.map((t) => g(t, s * u0));
    const yT = Math.max(...G0, opt.far ? g((t0 + t1) / 2, s * (u0 + D)) - 3 : -1e9) + H, acc = face.at((t0 + t1) / 2), ra = roof.at((t0 + t1) / 2), bw = style === 'g' ? 3.4 : 2.7, fh = style === 'g' ? 3.7 : 2.95;
    const out = (a, b, w) => { let nx = b[1] - a[1], nz = -(b[0] - a[0]); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; return nx * w[0] + nz * w[1] < 0 ? [-nx, -nz] : [nx, nz]; };
    const F = ts.map((t) => P(t, s * u0)), K = ts.map((t) => P(t, s * (u0 + D)));
    for (let i = 0; i < n; i++) { const w = [F[i][0] - K[i][0], F[i][1] - K[i][1]]; facade(acc, F[i], F[i + 1], G0[i], G0[i + 1], yT, out(F[i], F[i + 1], w), bw, fh, tint, style, opt.balc); if (opt.back) facade(acc, K[i], K[i + 1], g(ts[i], s * (u0 + D)), g(ts[i + 1], s * (u0 + D)), yT, out(K[i], K[i + 1], [-w[0], -w[1]]), bw, fh, tint, style === 'g' ? 'g' : 'b'); }
    facade(acc, F[0], K[0], G0[0], g(t0, s * (u0 + D)), yT, [0, 1], bw, fh, tint, style === 'g' ? 'g' : 's'); facade(acc, F[n], K[n], G0[n], g(t1, s * (u0 + D)), yT, [0, -1], bw, fh, tint, style === 'g' ? 'g' : 's');
    // 屋根
    const rh = style === 'g' ? 2.4 : 1.1 + D * 0.17, ov = style === 'g' ? 0.55 : 0.45, mid = ts.map((t) => P(t, s * (u0 + D / 2))), col = [1, 1, 1]; let d = 0;
    for (let i = 0; i < n; i++) { const l = Math.hypot(F[i + 1][0] - F[i][0], F[i + 1][1] - F[i][1]), e = (A, M) => { const x = A[0] - M[0], z = A[1] - M[1], k = 1 + ov / Math.hypot(x, z); return [M[0] + x * k, M[1] + z * k]; }; const ex = (p, i2) => [p[0], p[1] + (i2 === 0 && i === 0 ? 0.35 : i2 === 1 && i === n - 1 ? -0.35 : 0)];
      for (const E of [F, K]) { const a = ex(e(E[i], mid[i]), 0), b = ex(e(E[i + 1], mid[i + 1]), 1), m0 = ex(mid[i], 0), m1 = ex(mid[i + 1], 1), nx = a[0] - m0[0], nz = a[1] - m0[1], q0 = Math.hypot(nx, nz), sl = Math.hypot(q0, rh), y = yT - 0.05; ra.quad([a[0], y, a[1]], [b[0], y, b[1]], [m1[0], y + rh, m1[1]], [m0[0], y + rh, m0[1]], [(nx / q0) * rh / sl, q0 / sl, (nz / q0) * rh / sl], [[d, sl], [d + l, sl], [d + l, 0], [d, 0]], col); } d += l; }
    for (const [i, nz] of [[0, 1], [n, -1]]) acc.quad([F[i][0], yT - 0.1, F[i][1]], [K[i][0], yT - 0.1, K[i][1]], [mid[i][0], yT + rh, mid[i][1]], [mid[i][0], yT + rh, mid[i][1]], [0, 0, nz], cell(0), tint);
    if (R() < 0.6) { const c = P((t0 + t1) / 2 + 1, s * (u0 + D * 0.62)), y = yT + rh * 0.55; for (const o of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = 0.42, a = [c[0] + (o[0] - o[1]) * k, c[1] + (o[1] + o[0]) * k], b = [c[0] + (o[0] + o[1]) * k, c[1] + (o[1] - o[0]) * k]; acc.quad([a[0], y - 1, a[1]], [b[0], y - 1, b[1]], [b[0], y + 1.7, b[1]], [a[0], y + 1.7, a[1]], [o[0], 0, o[1]], cell(0), hex('#b98a63')); } }
    return yT;
  };
  // 石壁：道なりに続く。kind 0=石積み 1=漆喰
  const hedge = [], cyp = [], wall = (t0, t1, s, off, h, kind = 0, green = 0) => {
    const n = Math.ceil((t1 - t0) / 2.4), T = 0.45, tint = kind ? [2, 2, 2] : [1, 1, 1];
    for (let i = 0; i < n; i++) {
      const a = t0 + ((t1 - t0) * i) / n, b = t0 + ((t1 - t0) * (i + 1)) / n, acc = stone.at(a), ua = s * (C.hw(a) + off), ub = s * (C.hw(b) + off), A = P(a, ua), B = P(b, ub), A2 = P(a, ua + s * T), B2 = P(b, ub + s * T), ga = gnd(a, ua), gb = gnd(b, ub), da = C.sample('ds', a), db = C.sample('ds', b);
      let nx = B[1] - A[1], nz = -(B[0] - A[0]); const l = Math.hypot(nx, nz), w = [A[0] - A2[0], A[1] - A2[1]]; nx /= l; nz /= l; if (nx * w[0] + nz * w[1] < 0) { nx = -nx; nz = -nz; } const N = [nx, 0, nz], Y = (g, k) => g + k, uv = [[da, ga - 1], [db, gb - 1], [db, gb + h], [da, ga + h]];
      acc.quad([A[0], Y(ga, -1), A[1]], [B[0], Y(gb, -1), B[1]], [B[0], gb + h, B[1]], [A[0], ga + h, A[1]], N, uv, tint); acc.quad([A2[0], ga - 2.5, A2[1]], [B2[0], gb - 2.5, B2[1]], [B2[0], gb + h, B2[1]], [A2[0], ga + h, A2[1]], [-nx, 0, -nz], uv, tint);
      acc.quad([A[0] + nx * 0.06, ga + h + 0.1, A[1] + nz * 0.06], [B[0] + nx * 0.06, gb + h + 0.1, B[1] + nz * 0.06], [B2[0] - nx * 0.06, gb + h + 0.1, B2[1] - nz * 0.06], [A2[0] - nx * 0.06, ga + h + 0.1, A2[1] - nz * 0.06], [0, 1, 0], [[da, 0], [db, 0], [db, 0.5], [da, 0.5]], [1.1, 1.05, 1]);
      acc.quad([A[0] + nx * 0.06, ga + h - 0.05, A[1] + nz * 0.06], [B[0] + nx * 0.06, gb + h - 0.05, B[1] + nz * 0.06], [B[0] + nx * 0.06, gb + h + 0.1, B[1] + nz * 0.06], [A[0] + nx * 0.06, ga + h + 0.1, A[1] + nz * 0.06], N, [[da, 0], [db, 0], [db, 0.15], [da, 0.15]], [1.1, 1.05, 1]);
      if (i === 0 || i === n - 1) { const e = i ? 1 : 0, p = e ? B : A, p2 = e ? B2 : A2, g = e ? gb : ga; acc.quad([p[0], g - 1, p[1]], [p2[0], g - 1, p2[1]], [p2[0], g + h + 0.1, p2[1]], [p[0], g + h + 0.1, p[1]], [0, 0, e ? -1 : 1], [[0, 0], [T, 0], [T, h], [0, h]], tint); }
      if (green) for (let k = 0; k < green; k++) if (R() < 0.8) { const t = a + R() * (b - a), z = 1.0 + R() * 2.2, u = s * (C.hw(t) + off + z), p = P(t, u); hedge.push([p[0], gnd(t, ua) + h - 0.5 + R() * 0.5 - z * 0.1, p[1], 1.3 + R() * 1.5, R() * 6.3, R()]); }
    }
  };
  const handrail = [], hr = (t0, t1, s) => { for (let t = t0; t < t1; t += 3) { const f = (q) => { const u = s * (C.hw(q) + 0.22), p = P(q, u); return V(p[0], gnd(q, u) + 0.98, p[1]); }; handrail.push(tube(f(t), f(Math.min(t1, t + 3)), 0.024, 0.024, 6)); const p = f(t + 1.5), w = P(t + 1.5, s * (C.hw(t + 1.5) + 0.36)); handrail.push(tube(p, V(w[0], p.y - 0.1, w[1]), 0.014, 0.014, 5)); } };
  // 並べ方：[始まり, 終わり, 側, 種類, …]
  const row = (t0, t1, s, u0, D, H0, H1, style, opt, gap = 0) => { let t = t0; while (t < t1 - 3) { const L = Math.min(t1 - t, 8 + R() * 6), e = t1 - t - L < 4 ? t1 : t + L; const du = typeof u0 === 'function' ? Math.max(u0(t), u0(e), u0((t + e) / 2)) : u0; house(t + 0.01, e - gap * R(), s, du, D, H0 + R() * (H1 - H0), style, TINT[(R() * TINT.length) | 0], opt); t = e; } };
  const edge = (t) => C.hw(t) + 0.34;
  wall(5140, 5284, -1, 0.34, 2.5, 0, q.lowGeo ? 2 : 4); wall(5140, 5284, 1, 0.34, 4.9, 0, 1); row(5284, 5444, -1, edge, 8, 6.6, 9.8, 'a', { balc: 1 }); row(5284, 5440, 1, edge, 8, 6.4, 9.6, 'a', { balc: 1 });
  row(5444, 5542, -1, edge, 8, 6.4, 9.5, 'a', { balc: 1 }); wall(5440, 5542, 1, 0.34, 6.2, 1, 1); hr(5442, 5540, 1); row(5542, 5700, -1, edge, 8, 6.8, 10.2, 'a', { balc: 1 }); row(5542, 5700, 1, edge, 8, 6.4, 9.6, 'a', { balc: 1 });
  wall(5700, 5794, -1, 0.34, 1.25, 1); wall(5700, 5794, 1, 0.34, 5.2, 0, 2); hr(5704, 5788, 1); row(5794, 5956, -1, edge, 8, 7, 10.5, 'a', { balc: 1 }); row(5794, 5956, 1, edge, 8, 7, 10.5, 'a', { balc: 1 }); await tick(0.45);
  // 低い壁の向こうで見る人
  for (let t = 5704; t < 5790; t += 0.8 / q.crowd) if (R() < 0.7) { const u = -(C.hw(t) + 1.2 + R() * 1.2), p = P(t, u); people.push([p[0], gnd(t, u) + 0.05, p[1], Math.PI / 2]); }
  for (let t = 5150; t < 5280; t += 2.6 / q.crowd) if (R() < 0.6) { const u = -(C.hw(t) + 0.58), p = P(t, u); people.push([p[0], gnd(t, u) + 2.6, p[1], Math.PI / 2]); }
  // 路地をまたぐ家
  for (const [a, b, h] of [[5324, 5332, 5], [5574, 5581, 4.8], [5648, 5656, 5], [5822, 5829, 5]]) {
    const acc = face.at(a), w = Math.max(C.hw(a), C.hw(b)) + 0.4, y0 = C.cy(a) + h, y1 = y0 + 3.6, tint = TINT[(R() * TINT.length) | 0]; const E = [P(a, -w), P(a, w), P(b, w), P(b, -w)];
    for (const [p, r, z] of [[E[0], E[1], 1], [E[3], E[2], -1]]) for (let i = 0; i < 2; i++) { const m = (f) => p[0] + (r[0] - p[0]) * f; acc.quad([m(i / 2), y0, p[1]], [m(i / 2 + 0.5), y0, p[1]], [m(i / 2 + 0.5), y1, p[1]], [m(i / 2), y1, p[1]], [0, 0, z], cell(i ? 1 : 3), tint); }
    acc.quad([E[0][0], y0, E[0][1]], [E[1][0], y0, E[1][1]], [E[2][0], y0, E[2][1]], [E[3][0], y0, E[3][1]], [0, -1, 0], cell(0), tint); roof.at(a).quad([E[0][0], y1, E[0][1] + 0.4], [E[1][0], y1, E[1][1] + 0.4], [E[2][0], y1 + 0.1, E[2][1] - 0.4], [E[3][0], y1 + 0.1, E[3][1] - 0.4], [0, 1, 0], [[0, 0], [6, 0], [6, 7], [0, 7]]);
  }
  // 奥の家並み
  for (const s of [-1, 1]) for (let r = 0; r < 5; r++) { const u0 = 15 + r * 15.5; let t = 5150 + R() * 12; while (t < 5945) { const L = 8 + R() * 6; if (R() < 0.84) house(t, t + L, s, u0 + R() * 3, 8 + R() * 2.5, 6.4 + R() * 5.5, r ? 'b' : 'a', TINT[(R() * TINT.length) | 0], { solid: 1, far: s > 0, back: s < 0 && r === 0 }); else cyp.push(...[0, 1, 2].map((k) => { const p = P(t + k * 3, s * (u0 + 4)); return [p[0], gnd(t + k * 3, s * (u0 + 4)) - 0.2, p[1], 7 + R() * 5, R() * 6, R()]; })); t += L + 1 + R() * 4; } }
  for (const [t, s, o] of [[5452, -1, 0], [5268, -1, 5], [5250, 1, 3], [5530, 1, 2], [5708, 1, 2.2], [5760, 1, 2.2], [5788, -1, 3], [5180, 1, 2.5], [5216, 1, 2.8]]) if (o) { const u = s * (C.hw(t) + 0.8 + o), p = P(t, u); cyp.push([p[0], gnd(t, u) - 0.2, p[1], 9 + R() * 3, R() * 6, R()]); }
  await tick(0.65);
  // 大通りの大きな建物
  for (const s of [-1, 1]) {
    let t = 5958, i = 0; while (t < 6620) { const L = 19 + R() * 9, street = i % 3 === 2; house(t, t + L, s, C.hw(Math.min(t, 6480)) + 9.2 + (t > 6485 ? 5 : 0), 15, 17.5 + R() * 5.5, 'g', GRAND[(i * 5 + (s > 0 ? 2 : 0)) % GRAND.length], { solid: 1, balc: 1 }); t += L + (street ? 7.5 : 0.02); i++; }
    for (let r = 0; r < 4; r++) { t = 5975 + R() * 10; while (t < 6640) { const L = 11 + R() * 9; if (R() < 0.8) house(t, t + L, s, 38 + r * 19 + R() * 4, 12, 11 + R() * 9, 'b', TINT[(R() * TINT.length) | 0], { solid: 1, far: 1 }); t += L + 2 + R() * 6; } }
  }
  for (let k = -1; k <= 1; k++) house(6660, 6676, 1, k * 24 - 11.9, 23.8, k ? 19 : 24, 'g', GRAND[k + 1], { solid: 1 });
  face.mesh(scene, faceM); roof.mesh(scene, roofM); stone.mesh(scene, stoneM); rail.mesh(scene, railM, false);
  const metal = std({ color: 0x2f3a2a, roughness: 0.5, metalness: 0.5 }, { key: 'std' }), hm = new THREE.Mesh(mg(handrail), metal); hm.castShadow = true; scene.add(hm);

  // 階段：段鼻の高さを走行面にそろえる
  const steps = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = V(0, 1, 0);
  for (const [a, b] of C.STAIRS) for (let d = C.sample('ds', a), t = a; t < b; t += C.STEP * Math.cos(C.th(t))) steps.push(t);
  const sm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.5, C.STEP + 0.03).translate(0, -0.25, 0), std({ color: 0xffffff, roughness: 0.9 }, { key: 'step', vHead: 'varying vec3 vL;', vEnd: 'vL=position;', fHead: 'varying vec3 vL;', fMap: `{ vec4 s=texture2D(uStone,vWP.xz/vec2(5.,1.6)); float n=texture2D(uNoise,vWP.xz*.4).a, z=vL.z; diffuseColor.rgb=mix(vec3(.21,.165,.125),vec3(.40,.33,.265),s.b*.5+n*.5)*(.72+.45*n); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.57,.50)*(.75+.4*n),smoothstep(-.155,-.175,z)); diffuseColor.rgb*=mix(.28,1.,smoothstep(.26,.10,z)); }` }), steps.length);
  steps.forEach((t, i) => { const t1 = t + (C.STEP / 2) * Math.cos(C.th(t)); M.compose(V(C.cx(t), gnd(t1, 0) - 0.005, -t), Q.setFromAxisAngle(UP, -C.th(t)), V(C.hw(t) * 2 + 0.7, 1, 1)); sm.setMatrixAt(i, M); }); sm.castShadow = false; sm.receiveShadow = true; sm.computeBoundingSphere(); scene.add(sm);

  // 谷底に散らばる村（遠景）
  const far = [], hm2 = mg([new THREE.BoxGeometry(9, 9, 12).translate(0, 2, 0)]), hr2 = mg([new THREE.CylinderGeometry(0.1, 8, 4.4, 4, 1).rotateY(0.785).scale(1, 1, 1.25).translate(0, 8.6, 0)]); let tr = 0;
  while (far.length < 620 && tr++ < 9000) { const v = (tr * 7) % 9, t = 3500 + v * 390 + (R() + R() - 1) * 230, u = -430 - ((v * 311) % 900) + (R() + R() - 1) * 210, x = C.cx(t) + u, y = C.height(x, -t); if (Math.abs(C.height(x + 14, -t) - y) > 5 || y > 1900 || Math.abs(u) < 250) continue; far.push([x, y, -t, R() * 6.28]); }
  for (const [g, c] of [[hm2, '#efe6d6'], [hr2, '#9a5638']]) { const m = new THREE.InstancedMesh(g, std({ color: c, roughness: 0.9 }, { key: 'std' }), Math.max(1, far.length)); far.forEach((a, i) => m.setMatrixAt(i, M.makeRotationY(a[3]).setPosition(a[0], a[1], a[2]))); m.count = far.length; m.computeBoundingSphere(); scene.add(m); }
  ramps(scene, R); greens(scene, hedge, cyp); street(scene, R, people); await tick(1);
  return { people };
}

function greens(scene, hedge, cyp) {
  const mk = (g, mat, L, sc) => { if (!L.length) return; const bins = new Map(); L.forEach((a) => { const k = Math.floor(-a[2] / 80); (bins.get(k) || bins.set(k, []).get(k)).push(a); }); for (const B of bins.values()) { const m = new THREE.InstancedMesh(g, mat, B.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(); B.forEach((a, i) => m.setMatrixAt(i, M.compose(V(a[0], a[1], a[2]), Q.setFromAxisAngle(V(0, 1, 0), a[4]), sc(a)))); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); } };
  mk(blobGeo(4, 60, 0), leafMat('#ffffff'), hedge, (a) => V(a[3], a[3] * (0.8 + a[5] * 0.4), a[3])); mk(blobGeo(6, 150, 2), leafMat('#4f6a48'), cyp, (a) => V(a[3], a[3], a[3]));
}

// ---------- ジャンプ台の見た目 ----------
function ramps(scene, R) {
  const wood = canvasTex(512, 1024, (c, w, h) => { const r = rng(8); c.fillStyle = '#3b3029'; c.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { const x = (i * w) / 8, v = 88 + r() * 34; c.fillStyle = `rgb(${v + 22},${v},${v - 20})`; c.fillRect(x + 1.5, 0, w / 8 - 3, h); for (let k = 0; k < 60; k++) { c.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,220,180'},${0.04 + r() * 0.08})`; c.fillRect(x + r() * 60, r() * h, 1 + r() * 2, 40 + r() * 200); } } for (let j = 0; j < 16; j++) { const y = j * 64 + 26; c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, y + 9, w, 5); c.fillStyle = '#a5835e'; c.fillRect(0, y, w, 10); c.fillStyle = 'rgba(255,235,205,.28)'; c.fillRect(0, y, w, 2.5); c.fillStyle = '#15110e'; for (let i = 0; i < 8; i++) c.fillRect((i + 0.5) * 64, y + 4, 3, 3); } }, { repeat: true });
  const lip = (bg) => canvasTex(512, 512, (c, w, h) => { c.clearRect(0, 0, w, h); if (bg) { c.fillStyle = bg; c.fillRect(0, 0, w, h); } c.fillStyle = '#e2141c'; c.fillRect(0, 0, w, 46); c.fillStyle = '#fff'; c.fillRect(0, 46, w, 12); for (let k = 0; k < 3; k++) { c.fillStyle = k === 0 ? '#e2141c' : '#0f55d8'; const y = 120 + k * 118; c.beginPath(); c.moveTo(w * 0.5, y); c.lineTo(w * 0.74, y + 84); c.lineTo(w * 0.74, y + 128 - 10); c.lineTo(w * 0.5, y + 38); c.lineTo(w * 0.26, y + 118); c.lineTo(w * 0.26, y + 84); c.fill(); } c.fillStyle = '#0f55d8'; c.fillRect(0, 0, 13, h); c.fillRect(w - 13, 0, 13, h); });
  const paint = std({ map: lip(null), alphaTest: 0.5, roughness: 0.75, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }, { key: 'paint', fMap: 'diffuseColor.rgb*=.75+.5*texture2D(uNoise,vWP.xz*.5).a; if(texture2D(uNoise,vWP.xz*.23).b>.66) discard;' });
  const woodM = std({ map: wood, roughness: 0.72, side: THREE.DoubleSide }, { key: 'std' }), pad = canvasTex(1024, 256, (c, w, h) => { c.fillStyle = '#1b46b4'; c.fillRect(0, 0, w, h); c.fillStyle = '#e8edf5'; c.font = `italic 900 170px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('HAKUREI', w * 0.27, h * 0.54); c.fillStyle = '#ffd400'; c.fillText('JUMP!', w * 0.77, h * 0.54); c.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 1; i < 8; i++) c.fillRect((i * w) / 8, 0, 3, h); }, { repeat: true }), padM = std({ map: pad, roughness: 0.6, side: THREE.DoubleSide }, { key: 'std' });
  const sheet = (k, t0, t1, r, up, mat, rep) => {
    const nu = 10, nt = Math.max(3, Math.ceil((t1 - t0) / 0.6)), p = [], uv = [], ix = []; for (let j = 0; j <= nt; j++) for (let i = 0; i <= nu; i++) { const t = t0 + ((t1 - t0) * j) / nt, u = k.u + (i / nu * 2 - 1) * r, x = C.toX(t, u); p.push(x, C.ground(x, -t) + up, -t); uv.push(rep ? (i / nu) * r * 0.55 : i / nu, rep ? (t - t0) / 5.4 : j / nt); if (i < nu && j < nt) { const o = j * (nu + 1) + i; ix.push(o, o + 1, o + nu + 1, o + 1, o + nu + 2, o + nu + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m);
  };
  const signs = [], flags = [];
  for (const k of C.KICKERS) {
    const w = k.k === 'w'; if (w) { sheet(k, k.t - k.l, k.t, k.r + 0.1, 0.035, woodM, true); sheet(k, k.t - 3.4, k.t, k.r + 0.1, 0.05, paint); } else sheet(k, k.t - 6.5, k.t - 0.1, k.r, 0.045, paint);
    if (w) { // 横と正面のクッション
      const p = [], uv = [], ix = []; const strip = (pts) => { const b = p.length / 3; let d = 0; pts.forEach(([x, y0, y1, z], i) => { if (i) d += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][3]); p.push(x, y0, z, x, y1, z); uv.push(d / 5, 0, d / 5, 1); if (i) { const o = b + (i - 1) * 2; ix.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); } }); }, at = (t, u) => { const x = C.toX(t, u), y = C.ground(x, -t); return [x, gnd(t, u) - 0.3, y + 0.03, -t]; };
      for (const s of [-1, 1]) strip([...Array(13)].map((_, i) => at(k.t - k.l + (k.l * i) / 12, k.u + s * (k.r + 0.12)))); strip([...Array(9)].map((_, i) => { const u = k.u + (i / 4 - 1) * (k.r + 0.12), a = at(k.t, u); return [a[0], a[1] - 0.6, a[2], a[3] - 0.03]; }));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); const m = new THREE.Mesh(g, padM); m.castShadow = m.receiveShadow = true; scene.add(m);
    }
    const al = C.inAlley(k.t), off = al ? 0.05 : 1.2; for (const s of [-1, 1]) { const u = s * (al ? C.hw(k.t) + 0.22 : Math.max(k.r + 0.9 + Math.abs(k.u), C.hw(k.t) + off)), x = C.toX(k.t - 0.5, u); flags.push([x, C.ground(x, -k.t + 0.5), -k.t + 0.5, -C.th(k.t), al ? 0.62 : 1]); const t2 = k.t - 34, u2 = s * (C.hw(t2) + (al ? 0.2 : 1.5)), x2 = C.toX(t2, u2); if (!al || s > 0) signs.push([x2, C.ground(x2, -t2) + (al ? 1.5 : 0), -t2, -C.th(t2), al ? 0.7 : 1]); }
  }
  const inst = (g, mat, L) => { const m = new THREE.InstancedMesh(g, mat, L.length), M = new THREE.Matrix4(); L.forEach((a, i) => { M.makeRotationY(a[3]).setPosition(a[0], a[1], a[2]); M.scale(V(a[4], a[4], a[4])); m.setMatrixAt(i, M); }); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); };
  const ft = canvasTex(256, 1024, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ff5a14'); g.addColorStop(1, '#e2141c'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = `italic 900 230px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.translate(w / 2, h / 2); c.rotate(-Math.PI / 2); c.fillText('JUMP', -60, 8, 700); c.font = `900 150px ${FONT}`; c.fillText('▲', 330, 8); });
  inst(new THREE.PlaneGeometry(0.85, 3.4, 4, 8).translate(0.46, 2.2, 0), std({ map: ft, side: THREE.DoubleSide, roughness: 0.7 }, { key: 'jflag', vBegin: 'transformed.z+=sin(uTime*7.+position.y*2.+position.x*4.+instanceMatrix[3].x)*.09*position.x;' }), flags); inst(new THREE.CylinderGeometry(0.022, 0.03, 4, 6).translate(0, 2, 0), std({ color: 0xe8e8e8, roughness: 0.4 }, { key: 'std' }), flags);
  const st = canvasTex(512, 320, (c, w, h) => { c.fillStyle = '#ffcf0a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#14171d'; c.lineWidth = 14; c.strokeRect(12, 12, w - 24, h - 24); c.fillStyle = '#14171d'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `900 96px ${JP}`; c.fillText('ジャンプ', w / 2, 88, w - 70); c.beginPath(); c.moveTo(70, 270); c.quadraticCurveTo(230, 262, 300, 178); c.lineTo(300, 270); c.fill(); c.font = `italic 900 100px ${FONT}`; c.fillText('34m', 396, 226); });
  inst(new THREE.BoxGeometry(1.7, 1.06, 0.05).translate(0, 1.75, 0), std({ map: st, roughness: 0.5 }, { key: 'std' }), signs); inst(mg([-0.6, 0.6].map((x) => new THREE.CylinderGeometry(0.03, 0.03, 1.8, 6).translate(x, 0.6, -0.05))), std({ color: 0x40464f, roughness: 0.5 }, { key: 'std' }), signs);
}

// ---------- 通りの小物 ----------
function street(scene, R, people) {
  const im = (g, mat, L, cast = true) => { if (!L.length) return; const m = new THREE.InstancedMesh(g, mat, L.length), M = new THREE.Matrix4(); L.forEach((a, i) => { M.makeRotationY(a[3] || 0).setPosition(a[0], a[1], a[2]); m.setMatrixAt(i, M); if (a[4]) m.setColorAt(i, a[4]); }); m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); };
  // 日よけのテント
  const tent = canvasTex(512, 128, (c, w, h) => { c.fillStyle = '#12246b'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd400'; c.fillRect(0, h - 40, w, 5); c.fillStyle = '#fff'; c.font = `italic 900 34px ${FONT}`; c.textAlign = 'center'; for (let i = 0; i < 4; i++) c.fillText('HAKUREI', (i + 0.5) * 128, h - 9); }), tp = [], ti = [], tu = []; const H0 = 2.35, H1 = 3.35, W = 1.75;
  for (let k = 0; k < 4; k++) { const a = (k / 4) * 6.2832 + 0.785, b = a + 1.5708, r = W * 1.414, A = [Math.cos(a) * r, Math.sin(a) * r], B = [Math.cos(b) * r, Math.sin(b) * r], o = tp.length / 3; tp.push(A[0], H0, A[1], B[0], H0, B[1], 0, H1, 0, A[0], H0 - 0.32, A[1], B[0], H0 - 0.32, B[1]); tu.push(k / 4, 0.3, (k + 1) / 4, 0.3, (k + 0.5) / 4, 1, k / 4, 0, (k + 1) / 4, 0); ti.push(o, o + 2, o + 1, o, o + 1, o + 3, o + 1, o + 4, o + 3); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(tu, 2)); g.setIndex(ti); g = g.toNonIndexed(); g.computeVertexNormals(); const T = []; for (let t = 5975; t < 6560; t += 7.4) for (const s of [-1, 1]) { if (R() < 0.25) continue; const u = s * (C.hw(t) + 6.7), x = C.toX(t, u); T.push([x, gnd(t, u), -t, -C.th(t)]); }
  im(g, std({ map: tent, side: THREE.DoubleSide, roughness: 0.75 }, { key: 'std' }), T); im(new THREE.CylinderGeometry(0.035, 0.035, 3.3, 6).translate(0, 1.65, 0), std({ color: 0xdedede, roughness: 0.4 }, { key: 'std' }), T, false);
  // 路地の上の電線と柱、大通りの架線
  const wire = [], pole = [], sag = (a, b, d, r = 0.012) => { const n = 7, f = (q) => a.clone().lerp(b, q).add(V(0, -Math.sin(q * Math.PI) * d, 0)); for (let i = 0; i < n; i++) wire.push(tube(f(i / n), f((i + 1) / n), r, r, 4)); };
  let prev = null; for (let t = 5144; t < 5300; t += 25) { const u = -(C.hw(t) + 1.15), x = C.toX(t, u), y = gnd(t, u); pole.push([x, y, -t]); const top = V(x, y + 7.6, -t); if (prev) for (let k = 0; k < 4; k++) sag(prev.clone().add(V(0.25 * k - 0.3, -0.32 * (k % 2), 0)), top.clone().add(V(0.25 * k - 0.3, -0.32 * (k % 2), 0)), 0.45); prev = top; }
  for (let t = 5990; t < 6560; t += 34) { const w = C.hw(t) + 9.1, a = V(C.toX(t, -w), C.cy(t) + 13, -t), b = V(C.toX(t + 6, w), C.cy(t) + 13, -t - 6); sag(a, b, 0.8, 0.016); } for (const o of [-1.4, 1.4]) for (let t = 5990; t < 6560; t += 34) sag(V(C.toX(t, o), C.cy(t) + 12.3, -t), V(C.toX(t + 34, o), C.cy(t + 34) + 12.3, -t - 34), 0.25, 0.014);
  scene.add(new THREE.Mesh(mg(wire), std({ color: 0x17191c, roughness: 0.6 }, { key: 'std' }))); im(new THREE.CylinderGeometry(0.09, 0.13, 8, 8).translate(0, 4, 0), std({ color: 0x4a3a2c, roughness: 0.9 }, { key: 'std' }), pole);
  // 路地に渡した三角旗
  const pf = [], cols = ['#d9262b', '#f4f4f4', '#1c62c4', '#f2c81e', '#2a8f4a'].map((c) => new THREE.Color(c)); const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.17, 0, 0, 0.17, 0, 0, 0, -0.42, 0], 3)); tri.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2)); tri.setIndex([0, 1, 2]);
  for (let t = 5296; t < 5950; t += 9.5) { if (t > 5695 && t < 5798) continue; const w = C.hw(t) + 0.3, n = 16, y = C.cy(t) + 5.6 + R() * 0.8, b = t + 3; for (let i = 1; i < n; i++) { const f = i / n, tt = t + (b - t) * f, x = C.toX(t, -w) + (C.toX(b, w) - C.toX(t, -w)) * f; pf.push([x, y - Math.sin(f * Math.PI) * 0.5, -tt, 0, cols[i % 5]]); } }
  im(tri, std({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.8 }, { key: 'pf2', vBegin: 'transformed.z+=sin(uTime*7.+instanceMatrix[3].x*3.+instanceMatrix[3].z*2.)*position.y*.6;' }), pf, false);
  // 曲がり角の青いマットと植木鉢
  const mat = [], pot = [], gr = []; for (let t = 5296; t < 5950; t += 1.25) { const k = C.curv(t); if (Math.abs(k) > 0.045) { const s = -Math.sign(k), u = s * (C.hw(t) + 0.2), x = C.toX(t, u); mat.push([x, gnd(t, u), -t, -C.th(t)]); } else if (R() < 0.07 && !C.stairAt(t)) { const s = R() < 0.5 ? -1 : 1, u = s * (C.hw(t) + 0.12), x = C.toX(t, u), y = gnd(t, u); pot.push([x, y, -t]); gr.push([x, y + 0.42, -t, 0.42, R() * 6, R()]); } }
  im(new THREE.BoxGeometry(0.2, 1.45, 1.5).translate(0, 0.72, 0), std({ color: 0x2a3fae, roughness: 0.75 }, { key: 'std' }), mat); im(new THREE.CylinderGeometry(0.17, 0.12, 0.34, 10).translate(0, 0.17, 0), std({ color: 0xa8552f, roughness: 0.9 }, { key: 'std' }), pot); greens(scene, gr, []);
}
