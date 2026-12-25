// 観客・旗・柵・ゲート・村・気球・ヘリ・ゴンドラ
import * as THREE from 'three';
import * as C from './course.js';
import { std, depthMat, canvasTex, U } from './common.js';
import { rng, clamp, smooth, noise2 } from './noise.js';
import { polygonize, rc, smin, ell, mg, tube } from './rider.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const CPS = [[1500, '氷河'], [2640, '岩稜'], [3325, '雲の下'], [3846, '雪の森'], [4466, '山道'], [4972, '白樺の林'], [5974, '旧市街']];

function personGeo(s) {
  const sh = [V(-0.19, 1.40, 0), V(0.19, 1.40, 0)], el = [V(-0.40, 1.55, 0.04), V(0.40, 1.55, 0.04)], ha = [V(-0.54, 1.78, 0.08), V(0.54, 1.78, 0.08)], th = Math.max(0, s - 0.03) * 0.35; let D = [];
  const f = (x, y, z) => {
    const a = Math.abs(x), k = x < 0 ? 0 : 1;
    const legs = Math.min(rc(a, y, z, V(0.095, 0.90, 0), V(0.115, 0.48, 0.02), 0.10 + th, 0.075 + th), rc(a, y, z, V(0.115, 0.48, 0.02), V(0.125, 0.12, -0.01), 0.075 + th, 0.062 + th));
    const boot = rc(a, y, z, V(0.128, 0.07, -0.02), V(0.145, 0.055, 0.11), 0.062 + th, 0.055 + th);
    const tor = smin(rc(x * 0.80, y, z, V(0, 0.95, 0), V(0, 1.30, 0), 0.155, 0.155), rc(x, y, z, sh[0], sh[1], 0.095, 0.095), 0.07) + 0.006 * Math.sin(y * 62);
    const arm = Math.min(rc(x, y, z, sh[k], el[k], 0.078 + th, 0.062 + th), rc(x, y, z, el[k], ha[k], 0.062 + th, 0.046 + th)), glove = rc(x, y, z, ha[k], V(ha[k].x * 1.05, 1.86, 0.09), 0.05 + th, 0.045 + th);
    const head = Math.min(ell(x, y - 1.635, z - 0.01, 0.082, 0.112, 0.098), rc(x, y, z, V(0, 1.45, 0), V(0, 1.56, 0), 0.062, 0.055)), hat = Math.min(smin(ell(x, y - 1.70, z + 0.008, 0.098, 0.088, 0.108), rc(x, y, z, V(0, 1.68, -0.005), V(0, 1.69, -0.005), 0.099, 0.09), 0.02), rc(x, y, z, V(0, 1.81, 0), V(0, 1.815, 0), 0.038, 0.038));
    const hatc = y < 1.655 && z > 0.02 ? 9 : hat; D = [tor, legs, hatc, head, arm, glove, boot];
    return smin(smin(Math.min(legs, boot), tor, 0.05), Math.min(smin(arm, tor, 0.05), glove, head, hatc), 0.012);
  };
  const g = polygonize(f, [-0.68, -0.03, -0.24], [0.68, 1.95, 0.28], s), P = g.attributes.position, n = P.count, m = new Float32Array(n * 4), a = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = P.getX(i), y = P.getY(i); f(x, y, P.getZ(i)); let b = 0; D.forEach((d, k) => { if (d < D[b]) b = k; }); const q = [0, 1, 2, 3, 0, -1, -1][b]; if (q >= 0) m[i * 4 + q] = 1; a[i] = (b === 4 || b === 5 ? smooth(0.14, 0.27, Math.abs(x)) : 0) * Math.sign(x); }
  g.setAttribute('aM', new THREE.BufferAttribute(m, 4)); g.setAttribute('aArm', new THREE.BufferAttribute(a, 1)); return g;
}
const PERSON = {
  key: 'person',
  vHead: `attribute vec4 iP,iA; attribute vec4 aM; attribute float aArm;
void person(inout vec3 p,inout vec3 n){
  float ph=iA.x*6.283, sp=5.5+fract(iA.x*13.)*4.5; vec3 to=uPlayer-iP.xyz; float d=length(to);
  float ex=max(iA.z,smoothstep(75.,12.,d)); float up=smoothstep(.25,.65,ex+.35*sin(uTime*.7+ph*3.)-fract(iA.x*5.)*.45);
  float s=aArm<0.?-1.:1.; vec3 c=vec3(.19*s,1.40,0.); float w=abs(aArm);
  float a=mix(-1.55-.25*fract(iA.x*9.), .15+.50*sin(uTime*sp+ph+s*fract(iA.x*3.)*2.), up)*s; float cs=cos(a), sn=sin(a);
  vec3 q=p-c; q=vec3(q.x*cs-q.y*sn,q.x*sn+q.y*cs,q.z+(1.-up)*.10); p=mix(p,q+c,w); vec3 m=vec3(n.x*cs-n.y*sn,n.x*sn+n.y*cs,n.z); n=normalize(mix(n,m,w));
  p.y+=up*step(.45,fract(iA.x*7.))*abs(sin(uTime*sp*.55+ph))*.20*step(.06,p.y+.05);
  p.x+=.035*sin(uTime*1.3+ph)*p.y;
  float ty=atan(to.x,to.z), dy=mod(ty-iP.w+3.14159,6.28318)-3.14159; float y=iP.w+clamp(dy,-1.15,1.15)*.85*smoothstep(130.,70.,d); float cy=cos(y), sy=sin(y);
  p*=iA.y; p=vec3(p.x*cy+p.z*sy,p.y,-p.x*sy+p.z*cy)+iP.xyz; n=vec3(n.x*cy+n.z*sy,n.y,-n.x*sy+n.z*cy);
}`,
  vNormal: 'vec3 dum=position; person(dum,objectNormal);', vBegin: 'vec3 dn=vec3(0.,1.,0.); person(transformed,dn);',
};
const PCOL = { ...PERSON, vHead: PERSON.vHead + ' attribute vec3 iC,iD,iE; varying vec3 vCol;', vEnd: 'vec3 sk=mix(vec3(.62,.36,.24),vec3(.30,.16,.10),step(.8,fract(iA.x*17.))); float rs=1.-clamp(aM.x+aM.y+aM.z+aM.w,0.,1.); vCol=iC*aM.x+iD*aM.y+iE*aM.z+sk*aM.w+vec3(.03)*rs;', fHead: 'varying vec3 vCol;', fMap: 'diffuseColor.rgb=vCol;' };

const JK = ['#d9262b', '#f08a1c', '#f2c81e', '#1c62c4', '#13a0b5', '#2a8f4a', '#e64b8a', '#7a3fb0', '#20252e', '#e9edf2', '#0f3a7a', '#b5122a', '#ff6a3a', '#3bb7e8', '#8bc34a', '#c0c6cf', '#3b4252', '#54606e', '#7a2430', '#28513f', '#c9b48a'].map((c) => { const k = new THREE.Color(c), h = {}; k.getHSL(h); return k.setHSL(h.h, h.s * 0.82, h.l * 0.92); });
const PT = ['#1a1d24', '#23304a', '#3a3f49', '#2b2622', '#4a4e57', '#10141c', '#5a4632'].map((c) => new THREE.Color(c));

export async function buildCrowd(scene, q, tick, town) {
  const R = rng(909), lods = [personGeo(q.lowGeo ? 0.05 : 0.032), personGeo(0.055), personGeo(0.085)]; await tick(0.2);
  const LEN = 40, ch = [], N = Math.ceil(6760 / LEN) + 1; for (let i = 0; i < N; i++) ch.push({ t: -80 + i * LEN, p: [] });
  const add = (t, u, y, s = 1, ex = R()) => { const x = C.toX(t, u), z = -t; if (y === null) y = C.ground(x, z); const c = ch[clamp(Math.floor((t + 80) / LEN), 0, N - 1)]; const tx = C.cx(t - 4) - x, tz = -(t - 4) - z; c.p.push([x, y - 0.02, z, Math.atan2(tx, tz), R(), s * (0.90 + R() * 0.16) * (R() < 0.1 ? 0.72 : 1), ex]); };
  for (let t = -45; t < 6640; t += 0.62 / q.crowd) {
    const d = C.crowdDensity(t), cl = d > 0.8 ? 1 : 0.35 + 0.9 * smooth(-0.1, 0.35, noise2(t / 34, 3.3)); if (d <= 0) continue;
    for (const s of [-1, 1]) { const k = C.KICKERS.some((q) => t > q.t - 22 && t < q.t + 48) ? 1.5 : 1; const rows = (t > C.AVENUE ? 5 : d > 0.85 ? 4 : d > 0.5 ? 2.5 : 1.3) * k; for (let r = 0; r < rows; r++) if (R() < d * cl * 0.62) add(t + R() * 0.5, s * (C.hw(t) + 3.0 + r * 0.78 + R() * 0.35), null); }
  }
  // 観覧席
  const stands = []; for (const [a, b] of [[5064, 5118], [6486, 6548]]) for (const s of [-1, 1]) stands.push([a, b, s]);
  for (const [a, b, s] of stands) for (let t = a + 1; t < b - 1; t += 0.72 / Math.min(1, q.crowd)) for (let r = 0; r < 8; r++) if (R() < 0.86) { const u0 = C.hw((a + b) / 2) + 8.2; add(t + R() * 0.2, s * (u0 + r * 0.95 + 0.4), C.ground(C.toX(t, s * u0), -t) + 0.65 + r * 0.55, 1, 0.3 + R() * 0.7); }
  for (const [x, y, z, a] of town.people) ch[clamp(Math.floor((-z + 80) / LEN), 0, N - 1)].p.push([x, y - 0.02, z, a, R(), 0.90 + R() * 0.14, 0.2 + R() * 0.8]);
  const mat = std({ color: 0xffffff, roughness: 0.82 }, PCOL), dm = depthMat({ ...PERSON }), all = []; let total = 0;
  for (const c of ch) {
    const n = c.p.length; if (!n) continue; total += n; const iP = new Float32Array(n * 4), iA = new Float32Array(n * 4), iC = new Float32Array(n * 3), iD = new Float32Array(n * 3), iE = new Float32Array(n * 3);
    let mx = 0, my = 0, mz = 0; c.p.forEach((p, i) => { iP.set(p.slice(0, 4), i * 4); iA.set([p[4], p[5], p[6] * 0.75, 0], i * 4); JK[(R() * JK.length) | 0].toArray(iC, i * 3); PT[(R() * PT.length) | 0].toArray(iD, i * 3); JK[(R() * JK.length) | 0].toArray(iE, i * 3); mx += p[0] / n; my += p[1] / n; mz += p[2] / n; });
    const at = { iP: new THREE.InstancedBufferAttribute(iP, 4), iA: new THREE.InstancedBufferAttribute(iA, 4), iC: new THREE.InstancedBufferAttribute(iC, 3), iD: new THREE.InstancedBufferAttribute(iD, 3), iE: new THREE.InstancedBufferAttribute(iE, 3) };
    c.mid = V(mx, my, mz); c.n = n; c.m = lods.map((L, k) => { const g = new THREE.InstancedBufferGeometry(); for (const a in L.attributes) g.setAttribute(a, L.attributes[a]); for (const a in at) g.setAttribute(a, at[a]); g.setIndex(L.index); g.instanceCount = n; g.boundingSphere = new THREE.Sphere(c.mid.clone(), 42); const m = new THREE.Mesh(g, mat); m.customDepthMaterial = dm; m.castShadow = k < 2; m.receiveShadow = true; m.visible = false; scene.add(m); return m; }); all.push(c);
  }
  await tick(0.5);
  props(scene, R, q, stands); await tick(0.75);
  const vil = village(scene, R); const sky = skyThings(scene, R); await tick(1);
  return { total, near: 0, heli: sky.heli, update(cam, dt, player) {
    let near = 0; for (const c of all) { const d = c.mid.distanceTo(cam), l = d < q.l0 ? 0 : d < q.l1 ? 1 : d < q.l2 ? 2 : 3; c.m.forEach((m, k) => (m.visible = k === l)); const e = c.mid.distanceTo(player); if (e < 90) near += c.n * (1 - e / 90); } this.near = near; sky.update(dt, player);
  } };
}

// 帯（柵・幕）を道に沿って張る
function ribbon(scene, t0, t1, s, off, h0, h1, mat, rep, cast) {
  for (let a = t0; a < t1; a += 100) {
    const b = Math.min(t1, a + 100), n = Math.max(2, Math.ceil((b - a) / 2)) + 1, p = [], uv = [], ix = [], no = [];
    for (let i = 0; i < n; i++) { const t = a + ((b - a) * i) / (n - 1), u = s * (C.hw(t) + off), x = C.toX(t, u), y = C.ground(x, -t), d = C.sample('ds', t) / rep, th = C.th(t); for (const h of [h0, h1]) { p.push(x, y + h, -t); no.push(-s * Math.cos(th), 0.15, -s * Math.sin(th)); uv.push(s > 0 ? -d : d, h === h0 ? 0 : 1); } if (i < n - 1) { const o = i * 2; ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(no, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; scene.add(m);
  }
}
const FONT = '"Barlow Condensed","Arial Narrow",sans-serif';
function props(scene, R, q, stands) {
  const net = canvasTex(128, 128, (c, w) => { c.clearRect(0, 0, w, w); c.strokeStyle = '#ff5a14'; c.lineWidth = 7; for (let i = -1; i <= 4; i++) { c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32 + 64, w); c.moveTo(i * 32 + 64, 0); c.lineTo(i * 32, w); c.stroke(); } c.fillStyle = '#ff5a14'; c.fillRect(0, 0, w, 9); c.fillRect(0, w - 9, w, 9); }, { repeat: true });
  const netM = std({ map: net, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.7 }, { key: 'std' });
  const ad = [['HAKUREI', '#0b4fa8', '#fff'], ['峠のパン', '#ffffff', '#0a7d4b'], ['アルペン製麺', '#d61f26', '#fff'], ['AORINGO', '#7cb518', '#fff'], ['雪解水 3842', '#0e8fc7', '#fff'], ['VÉLO NORD', '#14171d', '#ffd400'], ['山の湯', '#f3f0e6', '#b3261e'], ['KITA CABLE', '#ff7a1a', '#14171d']];
  const ban = canvasTex(4096, 128, (c, w, h) => { const k = w / ad.length; ad.forEach(([t, b, f], i) => { c.fillStyle = b; c.fillRect(i * k, 0, k, h); c.fillStyle = f; c.font = `italic 900 92px ${FONT},"Noto Sans JP"`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, i * k + k / 2, h / 2 + 6, k - 40); }); }, { repeat: true });
  const banM = std({ map: ban, side: THREE.DoubleSide, roughness: 0.55 }, { key: 'std' });
  const tape = canvasTex(64, 8, (c) => { c.fillStyle = '#f6f6f6'; c.fillRect(0, 0, 64, 8); c.fillStyle = '#dd1c22'; c.fillRect(0, 0, 32, 8); }, { repeat: true }), tapeM = std({ map: tape, side: THREE.DoubleSide, roughness: 0.6 }, { key: 'std' });
  const Z = [[-50, 110, 'b'], [110, 1565, 'n'], [1775, 2560, 'n'], [2560, 2680, 'b'], [2680, 3240, 'n'], [3240, 3400, 'b'], [3400, 3862, 'n'], [3862, 4404, 't'], [4404, 4486, 'b'], [4486, 4950, 't'], [4950, 5138, 'b'], [5964, 6560, 'b']];
  for (const [a, b, k] of Z) for (const s of [-1, 1]) if (k === 'n') ribbon(scene, a, b, s, 2.35, 0.05, 1.15, netM, 1.1, false); else if (k === 't') ribbon(scene, a, b, s, 2.35, 0.86, 0.94, tapeM, 1.2, false); else ribbon(scene, a, b, s, 2.35, 0.03, a > 5900 ? 1.12 : 0.98, banM, 31, true);
  // 支柱・コースの目印
  const M = new THREE.Matrix4(), poles = [], mk = []; for (let t = -48; t < 5138; t += 5) { if (t > 1565 && t < 1775) continue; for (const s of [-1, 1]) { const x = C.toX(t, s * (C.hw(t) + 2.4)); poles.push([x, C.ground(x, -t), -t]); } }
  const im = (g, m, L, cast = true) => { const o = new THREE.InstancedMesh(g, m, L.length); L.forEach((a, i) => { M.makeRotationY(a[3] || 0).setPosition(a[0], a[1], a[2]); if (a[4]) M.scale(V(a[4], a[4], a[4])); o.setMatrixAt(i, M); if (a[5]) o.setColorAt(i, a[5]); }); o.castShadow = cast; o.receiveShadow = true; o.computeBoundingSphere(); scene.add(o); return o; };
  im(new THREE.CylinderGeometry(0.022, 0.022, 1.35, 6).translate(0, 0.65, 0), std({ color: 0xffb020, roughness: 0.5 }, { key: 'std' }), poles, false);
  // 旗門
  const red = new THREE.Color('#e01f26'), blue = new THREE.Color('#1558c8'); let gi = 0;
  for (let t = 60; t < 3850; t += 38) { if (t > 1560 && t < 1790) continue; gi++; const s = Math.abs(C.curv(t)) > 0.003 ? Math.sign(C.curv(t)) : gi % 2 ? 1 : -1, x = C.toX(t, s * (C.hw(t) + 0.55)); mk.push([x, C.ground(x, -t), -t, -C.th(t), 1, gi % 2 ? red : blue]); }
  const gate = mg([new THREE.CylinderGeometry(0.018, 0.018, 1.9, 6).translate(-0.38, 0.95, 0), new THREE.CylinderGeometry(0.018, 0.018, 1.9, 6).translate(0.38, 0.95, 0), new THREE.BoxGeometry(0.76, 0.62, 0.012).translate(0, 1.42, 0)]); im(gate, std({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide }, { key: 'stdc' }), mk);
  // 国旗
  const cell = 128, flags = canvasTex(1024, 256, (c) => {
    const st = (i, cs, v) => { const X = (i % 8) * cell, Y = (i >> 3) * cell, n = cs.length; cs.forEach((k, j) => { c.fillStyle = k; v ? c.fillRect(X + (j * cell) / n, Y, cell / n + 1, cell) : c.fillRect(X, Y + (j * cell) / n, cell, cell / n + 1); }); return [X, Y]; };
    const cr = (i, b, a, e, w = 0.3) => { const [X, Y] = st(i, [b]); c.save(); c.beginPath(); c.rect(X, Y, cell, cell); c.clip(); const L = (k, s) => { c.fillStyle = k; c.fillRect(X + cell * 0.36 - s / 2, Y, s, cell); c.fillRect(X, Y + cell / 2 - s / 2, cell, s); }; L(a, cell * w); if (e) L(e, cell * w * 0.5); c.restore(); };
    let p = st(0, ['#fff']); c.fillStyle = '#bc002d'; c.beginPath(); c.arc(p[0] + 64, p[1] + 64, 36, 0, 7); c.fill(); st(1, ['#0055a4', '#fff', '#ef4135'], 1); st(2, ['#008c45', '#f4f5f0', '#cd212a'], 1); st(3, ['#111', '#d00', '#ffce00']); p = st(4, ['#d52b1e']); c.fillStyle = '#fff'; c.fillRect(p[0] + 52, p[1] + 24, 24, 80); c.fillRect(p[0] + 24, p[1] + 52, 80, 24);
    cr(5, '#ba0c2f', '#fff', '#00205b'); st(6, ['#ed2939', '#fff', '#ed2939']); cr(7, '#006aa7', '#fecc00', null, 0.18); cr(8, '#fff', '#002f6c', null, 0.24); cr(9, '#c8102e', '#fff', null, 0.16); st(10, ['#000', '#fdda24', '#ef3340'], 1); st(11, ['#ae1c28', '#fff', '#21468b']); st(12, ['#aa151b', '#f1bf00', '#f1bf00', '#aa151b']); st(13, ['#d80621', '#fff', '#fff', '#d80621'], 1); st(14, ['#1fa34a', '#fff'], 1); p = st(15, ['#0a7d4b']); c.fillStyle = '#fff'; c.font = `900 44px ${FONT}`; c.textAlign = 'center'; c.fillText('峠のパン', p[0] + 64, p[1] + 80);
  });
  const fg = new THREE.PlaneGeometry(1, 0.66, 10, 3).translate(0.5, 0, 0), L = [];
  const fo = { key: 'flag', vHead: 'attribute vec4 iP,iA; varying vec2 vFU;', vBegin: `{ float w=transformed.x; float ph=iA.x*20.; float sw=iA.z*sin(uTime*(2.2+iA.x*2.)+ph); vec3 p=transformed*iA.y; p.z+=sin(w*6.-uTime*9.+ph)*.13*w*iA.y; p.y+=sin(w*4.-uTime*7.+ph)*.05*w*iA.y-w*w*.10*iA.y; p.y+=iA.w; float c0=cos(sw*.55), s0=sin(sw*.55); p.xy=vec2(p.x*c0-p.y*s0,p.x*s0+p.y*c0); float c=cos(iP.w), s=sin(iP.w); transformed=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c)+iP.xyz; }`, vEnd: 'float fi=floor(iA.x*15.999); vFU=vec2((mod(fi,8.)+uv.x*.98+.01)/8.,1.-(floor(fi/8.)+1.-uv.y*.98-.01)/2.);', fHead: 'varying vec2 vFU; uniform sampler2D uFl;', fMap: 'diffuseColor.rgb*=texture2D(uFl,vFU).rgb;', uniforms: { uFl: { value: flags } } };
  for (let t = -30; t < 6600; t += 3.1) { const d = C.crowdDensity(t); if (R() > d * 0.75) continue; const s = R() < 0.5 ? -1 : 1, u = s * (C.hw(t) + 3.3 + R() * 2.4), x = C.toX(t, u), z = -t, y = C.ground(x, z); L.push([x, y, z, R() * 1.4 - 0.7 + (s > 0 ? 0 : 0.4), R(), 0.75 + R() * 0.75, 1, 2.35 + R() * 0.8]); }
  for (let t = -40; t < 40; t += 8) for (const s of [-1, 1]) { const u = s * (C.hw(t) + 7.5), x = C.toX(t, u), y = C.ground(x, -t); L.push([x, y, -t, 0.3, R(), 2.4, 0, 6]); }
  for (let t = 5990; t < 6560; t += 18) for (const s of [-1, 1]) { const u = s * (C.hw(t) + 8.6), x = C.toX(t, u), y = C.ground(x, -t); L.push([x, y, -t, 0.3, R(), 2.2, 0, 6.5]); }
  const chunk = 60, g0 = new THREE.CylinderGeometry(0.012, 0.016, 1, 5).translate(0, 0.5, 0); const fm = std({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.75 }, fo), pm = std({ color: 0xd8d8d8, roughness: 0.4 }, { key: 'fpole', vHead: fo.vHead, vBegin: `{ float ph=iA.x*20.; float sw=iA.z*sin(uTime*(2.2+iA.x*2.)+ph); vec3 p=transformed; p.xz*=1.+iA.y*.7; p.y*=iA.w+.34*iA.y; float c0=cos(sw*.55), s0=sin(sw*.55); p.xy=vec2(p.x*c0-p.y*s0,p.x*s0+p.y*c0); transformed=p+iP.xyz; }`, vEnd: 'vFU=vec2(0.);' });
  for (let i = 0; i < L.length; i += chunk) { const S = L.slice(i, i + chunk), a = new Float32Array(S.length * 4), b = new Float32Array(S.length * 4), c = V(); S.forEach((f, k) => { a.set(f.slice(0, 4), k * 4); b.set(f.slice(4), k * 4); c.add(V(f[0], f[1], f[2])); }); c.divideScalar(S.length); const A = new THREE.InstancedBufferAttribute(a, 4), B = new THREE.InstancedBufferAttribute(b, 4); for (const [g, m] of [[fg, fm], [g0, pm]]) { const h = new THREE.InstancedBufferGeometry(); for (const k in g.attributes) h.setAttribute(k, g.attributes[k]); h.setIndex(g.index); h.setAttribute('iP', A); h.setAttribute('iA', B); h.instanceCount = S.length; h.boundingSphere = new THREE.Sphere(c, 180); scene.add(new THREE.Mesh(h, m)); } }
  // 空気でふくらませたゲート
  const arch = (t, txt, col, sub, big = 1) => {
    const w = C.hw(t) + 3.2, H = 6.4 * big, r = 0.78 * big, c = C.th(t), gx = C.cx(t), gy = C.cy(t), G = new THREE.Group(); G.position.set(gx, gy, -t); G.rotation.y = -c;
    const pts = [V(-w, -0.6, 0), V(-w, H * 0.55, 0), V(-w * 0.86, H * 0.90, 0), V(-w * 0.55, H, 0), V(0, H * 1.02, 0), V(w * 0.55, H, 0), V(w * 0.86, H * 0.90, 0), V(w, H * 0.55, 0), V(w, -0.6, 0)];
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.4), 80, r, 18), p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const k = Math.floor(i / 19), a = Math.abs(((k / 80) * 26) % 1 - 0.5); const s = -0.10 * Math.pow(a * 2, 6) * big; p.setXYZ(i, p.getX(i) + n.getX(i) * s, p.getY(i) + n.getY(i) * s, p.getZ(i) + n.getZ(i) * s); } g.computeVertexNormals();
    const m = new THREE.Mesh(g, std({ color: col, roughness: 0.42 }, { key: 'std' })); m.castShadow = m.receiveShadow = true; G.add(m);
    const bw = w * 1.35, tx = canvasTex(1024, 192, (k, W, h) => { k.fillStyle = '#0c1320'; k.fillRect(0, 0, W, h); k.fillStyle = col; k.fillRect(0, h - 16, W, 16); k.fillRect(0, 0, W, 10); k.fillStyle = '#fff'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.font = `italic 900 118px ${FONT},"Noto Sans JP"`; k.fillText(txt, W / 2, sub ? 76 : 100, W - 40); if (sub) { k.font = `700 40px ${FONT},"Noto Sans JP"`; k.fillStyle = '#ffd84a'; k.fillText(sub, W / 2, 152); } });
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bw * 0.1875, 0.12), std({ map: tx, roughness: 0.5, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.22 }, { key: 'em' })); b.position.set(0, H * 0.985 - bw * 0.03, r + 0.12); b.castShadow = true; G.add(b); const b2 = b.clone(); b2.position.z = -r - 0.12; b2.rotation.y = Math.PI; G.add(b2); scene.add(G);
  };
  arch(3, 'START', '#d9262b', 'HAKUREI DOWNHILL  3842m', 1.12); for (const [t, n] of CPS) arch(t, n, '#1558c8', `CHECKPOINT  ${Math.round(C.cy(t))}m`); arch(C.FINISH, 'FINISH', '#e0a100', `${Math.round(C.cy(C.FINISH))}m  麓の街`, 1.3);
  // 観覧席
  const sg = [], bxs = (w, h, d, x, y, z, ry) => { const b = new THREE.BoxGeometry(w, h, d); b.rotateY(ry); b.translate(x, y, z); sg.push(b); };
  for (const [a, b, s] of stands) { const n = Math.round((b - a) / 6), L2 = (b - a) / n; for (let i = 0; i < n; i++) { const t = a + (i + 0.5) * L2, u0 = C.hw((a + b) / 2) + 8.2, y0 = C.ground(C.toX(t, s * u0), -t); for (let r = 0; r < 8; r++) { const x = C.toX(t, s * (u0 + r * 0.95 + 0.4)); bxs(0.95, 0.65 + r * 0.55 + 1.5, L2 / Math.cos(C.th(t)) + 0.05, x, y0 + (0.65 + r * 0.55 - 1.5) / 2, -t, -C.th(t)); } } }
  const st = new THREE.Mesh(mg(sg), std({ color: 0x7d8794, roughness: 0.6, metalness: 0.3 }, { key: 'std' })); st.castShadow = st.receiveShadow = true; scene.add(st);
  // 山頂の五色の旗
  const pf = [], cols = ['#2866c9', '#f4f4f4', '#d33a2f', '#2f9a4d', '#f2c230'].map((c) => new THREE.Color(c));
  for (let k = 0; k < 7; k++) { const t0 = -46 + k * 7, s = k % 2 ? 1 : -1, A = V(C.toX(t0, s * 15), 0, -t0), B = V(C.toX(t0 + 12, -s * 24), 0, -t0 - 12); A.y = C.ground(A.x, A.z) + 7.4; B.y = C.ground(B.x, B.z) + 5.5; for (let i = 1; i < 46; i++) { const f = i / 46, x = A.x + (B.x - A.x) * f, z = A.z + (B.z - A.z) * f, y = A.y + (B.y - A.y) * f - Math.sin(f * Math.PI) * 1.1 + 1.6; pf.push([x, y, z, Math.atan2(-(B.z - A.z), B.x - A.x), 1, cols[i % 5]]); } }
  im(new THREE.PlaneGeometry(0.42, 0.34).translate(0, -0.17, 0), std({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.8 }, { key: 'pf', vBegin: 'transformed.z+=sin(uTime*8.+instanceMatrix[3].x*3.+instanceMatrix[3].z*2.)*position.y*.7;' }), pf, false);
}

function colored(list) { // 色つき部品をまとめる
  const g = mg(list.map(([g]) => g)), col = new Float32Array(g.attributes.position.count * 3); let o = 0; const k = new THREE.Color();
  list.forEach(([b, c]) => { const n = b.index ? b.index.count : b.attributes.position.count; k.set(c); for (let i = 0; i < n; i++) k.toArray(col, (o + i) * 3); o += n; }); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}
const B = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
function gable(w, h, d, y, t = 0.28) { // 切妻屋根
  const a = Math.atan2(h, w / 2), l = Math.hypot(w / 2, h) + 0.2; return [-1, 1].map((s) => new THREE.BoxGeometry(l, t, d).rotateZ(-s * a).translate((s * w) / 4, y + h / 2, 0));
}
function village(scene, R) {
  const chalet = (v) => { const w = 9 + v * 2, d = 11 + v, L = [[B(w, 5, d, 0, 0.5, 0), '#d9d2c4'], [B(w + 0.3, 3.2, d + 0.3, 0, 4.5, 0), v % 2 ? '#6b4326' : '#81522d']]; const tri = new THREE.Shape(); tri.moveTo(-w / 2 - 0.15, 0); tri.lineTo(w / 2 + 0.15, 0); tri.lineTo(0, 3.6); L.push([new THREE.ExtrudeGeometry(tri, { depth: d + 0.3, bevelEnabled: false }).translate(0, 6.1, -d / 2 - 0.15), v % 2 ? '#6b4326' : '#81522d']);
    gable(w + 3.2, 4.6, d + 3, 5.4).forEach((g) => L.push([g, v === 1 ? '#7a2f22' : '#4b443f'])); L.push([B(1, 2.6, 1, w * 0.22, 9.4, d * 0.2), '#8b8378']);
    for (const s of [-1, 1]) for (let f = 0; f < 2; f++) for (let i = -1; i <= 1; i++) { L.push([B(1.25, 1.4, 0.12, i * 2.7, 1.9 + f * 2.9, s * (d / 2 + 0.17)), '#f3efe6'], [B(1.0, 1.15, 0.14, i * 2.7, 1.9 + f * 2.9, s * (d / 2 + 0.18)), '#1b2a3a'], [B(0.5, 1.4, 0.10, i * 2.7 - 0.9, 1.9 + f * 2.9, s * (d / 2 + 0.18)), v === 2 ? '#a3352c' : '#2f6b46'], [B(0.5, 1.4, 0.10, i * 2.7 + 0.9, 1.9 + f * 2.9, s * (d / 2 + 0.18)), v === 2 ? '#a3352c' : '#2f6b46']); if (f) L.push([B(1.7, 0.3, 0.4, i * 2.7, 1.05 + f * 2.9, s * (d / 2 + 0.4)), i ? '#d8324a' : '#e86ba0']); }
    for (const s of [-1, 1]) { L.push([B(w + 0.4, 0.18, 1.5, 0, 3.1, s * (d / 2 + 0.8)), '#5a3a20'], [B(w + 0.4, 0.9, 0.1, 0, 3.65, s * (d / 2 + 1.5)), '#6e4628']); } return colored(L); };
  const mat = std({ vertexColors: true, roughness: 0.8 }, { key: 'vc', fRough: 'vec3 hw=normalize((vec4(normalize(vNormal),0.)*viewMatrix).xyz); float hs=smoothstep(.45,.62,hw.y+(texture2D(uNoise,vWP.xz*.09).a-.5)*.55)*.75*step(.3,texture2D(uNoise,vWP.xz*.013).b); diffuseColor.rgb=mix(diffuseColor.rgb*(.8+.4*texture2D(uNoise,vWP.xy*.4+vWP.z*.4).a),vec3(.86,.89,.93),hs*step(1900.,vWP.y));' });
  const pl = [[], [], []]; let tries = 0; const used = []; while (used.length < 46 && tries++ < 6000) { const t = 4700 + R() * 1900, s = R() < 0.5 ? -1 : 1, u = s * ((t < 5130 ? 44 : 122) + R() * 170), x = C.toX(t, u), z = -t;  if (used.some((a) => Math.hypot(a[0] - x, a[1] - z) < 21)) continue; const y = Math.min(C.height(x + 5, z), C.height(x - 5, z), C.height(x, z + 6), C.height(x, z - 6)); if (Math.abs(C.height(x + 7, z) - C.height(x - 7, z)) > 5) continue; used.push([x, z]); pl[(R() * 3) | 0].push([x, y - 0.1, z, R() * 6.3]); }
  const M = new THREE.Matrix4(); pl.forEach((L, v) => { const m = new THREE.InstancedMesh(chalet(v), mat, L.length); L.forEach((a, i) => m.setMatrixAt(i, M.makeRotationY(a[3]).setPosition(a[0], a[1], a[2]))); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); });
  // 教会
  const c = colored([[B(10, 9, 18, 0, 4, 0), '#efe9dc'], ...gable(12, 6, 19.5, 8.4).map((g) => [g, '#5a4c44']), [B(5.4, 22, 5.4, 0, 10, 11), '#f2ecdf'], [new THREE.ConeGeometry(4.3, 15, 8).translate(0, 28.5, 11), '#8c2f25'], [new THREE.CylinderGeometry(1.5, 1.5, 0.2, 24).rotateX(Math.PI / 2).translate(0, 17.5, 13.8), '#fbfbf6'], [new THREE.CylinderGeometry(1.5, 1.5, 0.2, 24).rotateX(Math.PI / 2).translate(0, 17.5, 8.2), '#fbfbf6'], [B(0.2, 2.6, 0.2, 0, 37, 11), '#d8b040'], [B(1.4, 0.2, 0.2, 0, 37.4, 11), '#d8b040'], ...[-1, 1].flatMap((s) => [-6, -2, 2, 6].map((z) => [B(0.1, 4, 1.3, s * 5.02, 4.6, z), '#23344a']))]);
  const m = new THREE.Mesh(c, mat), t = 5905, x = C.toX(t, -98); m.position.set(x, C.height(x, -t) - 0.5, -t); m.rotation.y = 0.35; m.castShadow = m.receiveShadow = true; scene.add(m);
}
function skyThings(scene, R) {
  // 気球
  const pals = [['#e2322b', '#f7c325'], ['#1c6fd1', '#ffffff'], ['#ef7d1a', '#7a1f5c'], ['#1c9c6b', '#f5e9c8'], ['#d83a7c', '#ffd23f'], ['#f4f4f4', '#d11f2a'], ['#5a35a8', '#36c5d8']], prof = []; for (let i = 0; i <= 26; i++) { const f = i / 26, a = f * Math.PI * 0.90; prof.push(new THREE.Vector2(Math.sin(a) * (a < 1.7 ? 1 : 1 - (a - 1.7) * 0.10) + 0.001, Math.cos(a) * (a < 1.57 ? 1 : 1.32))); }
  const env = new THREE.LatheGeometry(prof.reverse(), 48), balls = [], pos = [[-620, 520, 3150], [480, 1050, 3230], [-300, 1900, 3080], [900, 2100, 3120], [-420, 3450, 2560], [-300, 4250, 2130], [-340, 4800, 2010], [330, 5350, 1850], [-210, 5900, 1660], [120, 6900, 1640]];
  pos.forEach(([x, t, y], i) => { const [a, b] = pals[i % 7], tx = canvasTex(512, 256, (c, w, h) => { for (let k = 0; k < 16; k++) { c.fillStyle = k % 2 ? a : b; c.fillRect((k * w) / 16, 0, w / 16 + 1, h); } c.fillStyle = i % 2 ? a : '#fff'; c.fillRect(0, h * 0.45, w, h * 0.13); c.fillStyle = b; for (let k = 0; k < 32; k += 2) { c.beginPath(); c.moveTo((k * w) / 32, h * 0.45); c.lineTo(((k + 1) * w) / 32, h * 0.58); c.lineTo(((k + 2) * w) / 32, h * 0.45); c.fill(); } }); const G = new THREE.Group(), e = new THREE.Mesh(env, std({ map: tx, roughness: 0.6, side: THREE.DoubleSide }, { key: 'ball', fLight: 'reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*.10;' })); e.scale.setScalar(11); G.add(e); const bs = new THREE.Mesh(mg([B(1.8, 1.4, 1.8, 0, -18.5, 0), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([p, q]) => tube(V(p * 0.85, -17.8, q * 0.85), V(p * 2.6, -13.6, q * 2.6), 0.04, 0.04, 4))]), std({ color: 0x6b4526, roughness: 0.9 }, { key: 'std' })); G.add(bs); G.position.set(C.cx(t) + x * 0.9, y, -t); G.userData = { y, p: i * 1.7 }; scene.add(G); balls.push(G); });
  // ヘリ（中継）
  const heli = new THREE.Group(), hb = colored([[new THREE.SphereGeometry(1, 24, 16).scale(1.05, 1.1, 2.1), '#d11f2a'], [new THREE.SphereGeometry(0.93, 24, 16).scale(1.05, 0.95, 1.5).translate(0, 0.12, -0.75), '#101820'], [tube(V(0, 0.35, 1.4), V(0, 0.7, 5.8), 0.42, 0.16, 12), '#f4f4f4'], [B(0.12, 1.7, 0.8, 0, 1.2, 5.8), '#d11f2a'], [B(1.8, 0.08, 0.5, 0, 0.75, 5.0), '#f4f4f4'], [tube(V(0, 0.9, 0), V(0, 1.65, 0), 0.16), '#333'], ...[-1, 1].flatMap((s) => [[tube(V(s * 1.05, -1.65, -1.8), V(s * 1.05, -1.65, 1.8), 0.055), '#222'], [tube(V(s * 0.6, -0.8, -0.7), V(s * 1.05, -1.65, -0.8), 0.045), '#222'], [tube(V(s * 0.6, -0.8, 0.7), V(s * 1.05, -1.65, 0.8), 0.045), '#222']]), [new THREE.SphereGeometry(0.3, 12, 8).translate(0, -1.15, -1.5), '#16181c']]);
  const hm = new THREE.Mesh(hb, std({ vertexColors: true, roughness: 0.3, metalness: 0.2 }, { key: 'vc2' })); heli.add(hm); const rot = new THREE.Mesh(mg([B(11, 0.05, 0.32, 0, 0, 0), B(0.32, 0.05, 11, 0, 0, 0)]), std({ color: 0x1a1a1a, roughness: 0.6 }, { key: 'std' })); rot.position.y = 1.65; heli.add(rot); const disc = new THREE.Mesh(new THREE.CircleGeometry(5.5, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x334, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false })); disc.position.y = 1.66; heli.add(disc); scene.add(heli);
  const hv = V(40, 3900, -200), hp = V(40, 3890, -160); let ha = 0;
  // ゴンドラ
  const T = []; for (let t = 2700; t <= 5210; t += 278) { const x = C.toX(t, 62), g = C.height(x, -t); T.push(V(x, g + 17, -t)); }
  const tw = [], arm = []; T.forEach((p) => { tw.push(tube(V(p.x, p.y - 19, p.z), V(p.x, p.y, p.z), 0.55, 0.35, 10), B(7, 0.4, 0.5, p.x, p.y, p.z)); }); const tm = new THREE.Mesh(mg(tw), std({ color: 0x59626d, roughness: 0.5, metalness: 0.5 }, { key: 'std' })); tm.castShadow = true; scene.add(tm);
  const cb = []; for (const s of [-3.2, 3.2]) for (let i = 0; i < T.length - 1; i++) for (let k = 0; k < 6; k++) { const f = (q) => T[i].clone().lerp(T[i + 1], q).add(V(s, -Math.sin(q * Math.PI) * 5 - 0.1, 0)); cb.push(tube(f(k / 6), f((k + 1) / 6), 0.035, 0.035, 4)); } scene.add(new THREE.Mesh(mg(cb), std({ color: 0x20242a, roughness: 0.6 }, { key: 'std' })));
  const cg = colored([[new THREE.CapsuleGeometry(1.05, 0.9, 6, 16).translate(0, -3.4, 0), '#e8b21a'], [new THREE.CylinderGeometry(1.08, 1.08, 0.85, 16).translate(0, -3.2, 0), '#14202c'], [tube(V(0, -2, 0), V(0, 0, 0), 0.05), '#333']]), nG = 26, gon = new THREE.InstancedMesh(cg, std({ vertexColors: true, roughness: 0.35 }, { key: 'vc2' }), nG); gon.frustumCulled = false; scene.add(gon); const M = new THREE.Matrix4();
  return { heli, update(dt, pl) {
    const t = U.uTime.value; balls.forEach((b) => { b.position.y = b.userData.y + Math.sin(t * 0.15 + b.userData.p) * 7; b.rotation.y = t * 0.03 + b.userData.p; });
    const tt = -pl.z; hv.set(C.toX(tt + 62, 40), Math.max(C.height(C.toX(tt + 62, 40), -(tt + 62)), pl.y - 25) + 27 + (tt > 5080 ? 20 : 0) + Math.sin(t * 0.4) * 3, pl.z - 62); const k = 1 - Math.exp(-dt * 1.1); const ox = hp.x, oz = hp.z; if (hp.distanceTo(hv) > 400) hp.copy(hv); hp.lerp(hv, k); heli.position.copy(hp); const want = Math.atan2(-(pl.x - hp.x), -(pl.z - hp.z)); ha += (((want - ha + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI) * Math.min(1, dt * 2); heli.rotation.set(0, ha + 0.9, clamp((hp.x - ox) / Math.max(dt, 0.004) * -0.012, -0.35, 0.35)); rot.rotation.y = t * 38;
    for (let i = 0; i < nG; i++) { const up = i % 2, f = ((i / nG + (up ? -1 : 1) * t * 0.0022) % 1 + 1) % 1 * (T.length - 1), a = Math.min(T.length - 2, f | 0), q = f - a, p = T[a].clone().lerp(T[a + 1], q); M.makeRotationY(0).setPosition(p.x + (up ? 3.2 : -3.2), p.y - Math.sin(q * Math.PI) * 5 - 0.1, p.z); gon.setMatrixAt(i, M); } gon.instanceMatrix.needsUpdate = true;
  } };
}
