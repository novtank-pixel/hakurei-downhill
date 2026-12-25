// 森・草花・氷のトンネル
import * as THREE from 'three';
import * as C from './course.js';
import { std, depthMat, canvasTex, U, SUN, SUN_COLOR } from './common.js';
import { rng, noise2, fbm, smooth, clamp, lerp } from './noise.js';
import { mg, tube } from './rider.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// 広葉樹の葉のかたまり（白樺・茂み・生け垣・糸杉で共用）
let leafT;
function leafTex() {
  return (leafT ??= canvasTex(512, 512, (c, w, h) => { const r = rng(77); c.clearRect(0, 0, w, h); c.strokeStyle = '#3a3020'; c.lineWidth = 3; for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28 + r(); c.beginPath(); c.moveTo(w / 2, h / 2); c.lineTo(w / 2 + Math.cos(a) * 200, h / 2 + Math.sin(a) * 200); c.stroke(); }
    for (let i = 0; i < 620; i++) { const a = r() * 6.283, d = Math.pow(r(), 0.62) * 232, x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d, v = i / 620, s = 9 + r() * 9; c.save(); c.translate(x, y); c.rotate(r() * 6.3); c.fillStyle = `rgb(${48 + v * 78 + r() * 26},${82 + v * 84 + r() * 22},${22 + v * 22})`; c.beginPath(); c.moveTo(-s, 0); c.quadraticCurveTo(0, -s * 0.75, s, 0); c.quadraticCurveTo(0, s * 0.75, -s, 0); c.fill(); c.strokeStyle = 'rgba(20,40,8,.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(-s, 0); c.lineTo(s, 0); c.stroke(); c.restore(); } }));
}
export function leafMat(color) {
  return std({ map: leafTex(), color, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 }, { key: 'broad', vBegin: `{ vec3 ip=vec3(0.);\n#ifdef USE_INSTANCING\n ip=instanceMatrix[3].xyz;\n#endif\n float k=sin(uTime*1.7+ip.x*.3+ip.z*.2+position.y*4.)+.5*sin(uTime*4.1+ip.x+position.x*9.); transformed.xz+=k*.010*(.2+position.y); }`, fNormal: 'normal=normalize(vNormal);', fMap: 'diffuseColor.rgb*=.72+.5*texture2D(uNoise,vWP.xz*.11).a;', fLight: 'reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*vec3(.9,1.,.4)*.16*pow(max(dot(normalize(vWP-cameraPosition),uSun),0.),2.);' });
}
export function blobGeo(seed, n, kind) { // 0=茂み 1=白樺の葉 2=糸杉
  const r = rng(seed * 31 + 5), p = [], no = [], uv = [], ix = [], a = V(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = V();
  for (let i = 0; i < n; i++) {
    let s, cy; const th = r() * 6.283, f = r(); if (kind === 0) { const d = Math.sqrt(r()) * 0.42; a.set(Math.cos(th) * d, 0.12 + f * 0.62 * (1 - d), Math.sin(th) * d); s = 0.30 + r() * 0.18; cy = 0.2; } else if (kind === 1) { const y = 0.36 + f * 0.60, R = 0.165 * Math.sin(Math.min(1, (1 - f) * 1.25 + 0.12) * 2.2) + 0.02, d = Math.sqrt(r()) * R; a.set(Math.cos(th) * d, y, Math.sin(th) * d); s = 0.085 + r() * 0.055; cy = 0.62; } else { const y = 0.03 + f * 0.93, R = 0.085 * Math.pow(1 - f, 0.55) * smooth(0, 0.1, f + 0.03) + 0.004; a.set(Math.cos(th) * R, y, Math.sin(th) * R); s = 0.055 + (1 - f) * 0.045; cy = y - 0.03; }
    e.set((r() - 0.5) * 2.4, th, (r() - 0.5) * 2.4); q.setFromEuler(e); const b = p.length / 3, l = Math.hypot(a.x, (a.y - cy) * 0.8, a.z) || 1, N = [a.x / l, ((a.y - cy) * 0.8) / l + 0.35, a.z / l], nl = Math.hypot(...N);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { v.set(x * s, y * s, 0).applyQuaternion(q).add(a); p.push(v.x, Math.max(v.y, kind === 0 ? -0.05 : 0), v.z); no.push(N[0] / nl, N[1] / nl, N[2] / nl); uv.push(x * 0.5 + 0.5, y * 0.5 + 0.5); } ix.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(no, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g;
}
const CH = 50; // 区画の長さ

// 針葉樹の枝
function branchTex(snow) {
  const r = rng(snow ? 5 : 9);
  return canvasTex(512, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h); c.lineCap = 'round'; const mid = h / 2;
    const twig = (x, y, a, l, d) => {
      const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l; c.strokeStyle = '#2c2116'; c.lineWidth = d ? 2 : 5; c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke();
      const n = l / 2.1; for (let i = 0; i < n; i++) { const f = i / n, px = x + (x2 - x) * f, py = y + (y2 - y) * f; for (const s of [-1, 1]) { const b = a + s * (0.75 + r() * 0.35), q = (11 + r() * 7) * (1 - f * 0.35), v = r(); c.strokeStyle = `rgb(${22 + v * 28},${44 + v * 40},${26 + v * 20})`; c.lineWidth = 2.1; c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(b) * q, py + Math.sin(b) * q); c.stroke(); } }
      if (snow) for (let i = 0; i < l / (d ? 21 : 7); i++) { const f = 0.08 + r() * (d ? 0.6 : 0.9), v = 225 + r() * 30; c.fillStyle = `rgba(${v - 6},${v - 1},${Math.min(255, v + 5)},.96)`; c.beginPath(); c.ellipse(x + (x2 - x) * f, y + (y2 - y) * f - 1, 8 + r() * 11, 4 + r() * 6, a, 0, 7); c.fill(); }
    };
    twig(0, mid, 0, w * 0.93, 0);
    for (let i = 0; i < 17; i++) { const f = 0.06 + i * 0.053, x = w * 0.93 * f, l = (h * 0.50) * Math.sin(Math.min(1, f * 1.4 + 0.28) * Math.PI * 0.86) * (0.85 + r() * 0.25); twig(x, mid, -0.88, l, 1); twig(x + 8, mid, 0.88, l, 1); }
  });
}
function treeGeo(seed, dense) { // 高さ1の木
  const r = rng(seed), p = [], n = [], uv = [], ix = []; const lv = dense ? 24 : 15;
  for (let i = 0; i < lv; i++) {
    const f = i / (lv - 1), y = 0.10 + 0.86 * Math.pow(f, 0.92), R = 0.205 * Math.pow(1 - f, 0.82) + 0.018, m = Math.round((dense ? 7 : 5) * (1 - f * 0.4)) + 1, off = r() * 6.3;
    for (let k = 0; k < m; k++) {
      const a = off + (k / m) * 6.283 + (r() - 0.5) * 0.5, L = R * (0.82 + r() * 0.36), W = L * 0.78, ca = Math.cos(a), sa = Math.sin(a), dr = 0.30 + 0.35 * (1 - f) + r() * 0.12, b0 = p.length / 3;
      for (let s = 0; s <= 2; s++) { const q = s / 2, d = L * q, yy = y - dr * L * q * q - 0.04 * L * q + (s === 2 ? 0.10 * L : 0);
        for (const e of [-1, 0, 1]) { p.push(ca * d - sa * W * 0.46 * e, yy - (e ? 0.46 * W * (0.55 + 0.45 * q) : 0), sa * d + ca * W * 0.46 * e); const nx = ca * 0.62, nz = sa * 0.62, nl = Math.hypot(nx, 0.72, nz); n.push(nx / nl - sa * e * 0.35, (e ? 0.45 : 0.9) / nl, nz / nl + ca * e * 0.35); uv.push(q * 0.98 + 0.01, e * 0.5 + 0.5); } }
      for (let s = 0; s < 2; s++) for (let e = 0; e < 2; e++) { const o = b0 + s * 3 + e; ix.push(o, o + 3, o + 1, o + 1, o + 3, o + 4); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g;
}
export function rockGeo(seed, det = 3) {
  const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position, v = V(), o = seed * 13.7;
  const planes = []; const r = rng(seed); for (let i = 0; i < 9; i++) planes.push([V(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), 0.62 + r() * 0.25]);
  const f = new Map();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); let d = 1; for (const [n, q] of planes) { const c = v.dot(n); if (c > 0.01) d = Math.min(d, q / c); } d += 0.07 * noise2(v.x * 3 + o, v.y * 3 + v.z * 2.3) + 0.03 * noise2(v.x * 9 + o, v.y * 9 - v.z * 7); v.multiplyScalar(d); p.setXYZ(i, v.x, v.y * 0.85, v.z); }
  g.computeVertexNormals(); return g;
}
export const ROCK_OPT = { key: 'rock', fHead: '', fNormal: 'vec3 rn=(texture2D(uNoise,vWP.xz*.35+vWP.y*.21).rgb-.5); normal=normalize(normal+rn*.75);',
  fMap: `{ float a=texture2D(uNoise,vWP.xy*.22+vWP.z*.13).a, b=texture2D(uNoise,vWP.zy*.9+vWP.x*.3).b; diffuseColor.rgb=mix(vec3(.10,.095,.095),vec3(.34,.31,.28),a*.5+b*.5); }`,
  fRough: `{ vec3 wn=normalize((vec4(normalize(vNormal),0.)*viewMatrix).xyz); float sn=smoothstep(.42,.68,wn.y+(texture2D(uNoise,vWP.xz*.6).a-.5)*.7)*smoothstep(2080.,2190.,vWP.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.91,.95),sn); }` };

export async function buildNature(scene, renderer, env, q, tick) {
  const R = rng(4242), chunks = [], nCh = Math.ceil(6900 / CH) + 4;
  for (let i = 0; i < nCh; i++) chunks.push({ t: -150 + i * CH, near: [[], []], far: [[], []], grass: [], birch: [], bush: [], peb: [] });
  const chOf = (t) => chunks[clamp(Math.floor((t + 150) / CH), 0, nCh - 1)];
  const slopeAt = (x, z) => Math.hypot(C.height(x + 2, z) - C.height(x - 2, z), C.height(x, z + 2) - C.height(x, z - 2)) / 4;
  // 木をまく
  const want = q.trees; let tries = 0, put = 0;
  while (put < want && tries < want * 9) {
    tries++; const t = 2950 + R() * 3900, wide = R(); const u = (R() < 0.5 ? -1 : 1) * (wide < 0.30 ? 15 + R() * 40 : 40 + Math.pow(R(), 1.35) * 780), au = Math.abs(u), w = C.hw(t);
    const tr = smooth(3790, 3900, t), forest = smooth(3230, 3480, t) * lerp(1, u < 0 ? smooth(70, 190, au) : 0.55 * smooth(150, 330, au), tr * (1 - smooth(4420, 4520, t))) * lerp(1, smooth(34, 90, au), smooth(4420, 4520, t) * (1 - smooth(4940, 5010, t))) * lerp(1, smooth(120, 260, au) * 0.7, smooth(4940, 5010, t)); if (R() > forest * (0.35 + 0.9 * smooth(-0.25, 0.25, fbm(t / 190, u / 190, 2)))) { if (R() > 0.03 || (t > 4420 && au < 130)) continue; }
    if (au < w + 8.5) continue; const x = C.toX(t, u), z = -t, y = C.ground(x, z); if (y > 2440 + noise2(x / 80, z / 80) * 60) continue; if (slopeAt(x, z) > 1.05) continue;
    const s = (8 + R() * 9) * (1 - smooth(2250, 2450, y) * 0.55), sn = y + noise2(x / 60, z / 60) * 60 > 2190 ? 0 : 1, c = chOf(t); (au < 48 ? c.near : c.far)[sn].push([x, y - 0.25, z, s, R() * 6.28, R()]); put++;
  }
  // 白樺の林・下草・山道の石
  const den = q.trees / 15000; for (let i = 0; i < 2600 * den; i++) { const t = 4462 + R() * 540, s = R() < 0.5 ? -1 : 1, u = s * (C.hw(t) + 2.7 + Math.pow(R(), 1.5) * 62); if (t > 4965 && Math.abs(u) < 17) continue; const x = C.toX(t, u), y = C.ground(x, -t); if (R() > smooth(4455, 4500, t) * (1 - smooth(4950, 5000, t))) continue; chOf(t).birch.push([x, y - 0.15, -t, 8.5 + R() * 5.5, R() * 6.28, R()]); }
  for (let i = 0; i < 2300 * den; i++) { const t = 3900 + R() * 1230, bz = t > 4470 && t < 4960, s = R() < 0.5 ? -1 : 1, off = bz ? 1.5 : 3.6, u = s * (C.hw(t) + off + Math.pow(R(), 1.7) * 26); if (t > 4960 && Math.abs(u) < 22) continue; if (!bz && R() < 0.62) continue; const x = C.toX(t, u), y = C.ground(x, -t); chOf(t).bush.push([x, y - 0.08, -t, (bz ? 0.7 : 0.5) + R() * R() * 1.5, R() * 6.28, R()]); }
  for (let i = 0; i < 5200 * den; i++) { const t = 3872 + R() * 1085, s = R() < 0.5 ? -1 : 1, k = R(), w = C.hw(t), u = s * (w - 0.55 + k * k * 4.2), x = C.toX(t, u), y = C.ground(x, -t), z = 0.025 + R() * R() * 0.045; chOf(t).peb.push([x, y + z * 0.1, -t, z, R() * 6.28, R()]); }
  // 草花
  if (q.grass) for (let i = 0; i < q.grass; i++) { const t = 3850 + R() * 1286, u = (R() < 0.5 ? -1 : 1) * (C.hw(t) + 0.35 + Math.pow(R(), 1.7) * 24), x = C.toX(t, u), y = C.ground(x, -t); if (y + noise2(x / 20, t / 20) * 50 > 2115) continue; if (noise2(x / 5, t / 5) < -0.32) continue; chOf(t).grass.push([x, y - 0.03, -t, 0.32 + R() * 0.42 + (R() < 0.1 ? 0.35 : 0), R() * 6.28, R()]); }
  await tick(0.3);

  const wind = { vBegin: `{ vec3 ip=vec3(0.); float sc=1.;\n#ifdef USE_INSTANCING\n ip=instanceMatrix[3].xyz; \n#endif\n float k=sin(uTime*1.3+ip.x*.15+ip.z*.11)+.5*sin(uTime*3.1+ip.x); transformed.x+=k*.006*position.y*position.y; transformed.y+=.0016*sin(uTime*4.+position.x*30.+ip.x)*length(position.xz)*3.; }` };
  const trunk = mg([tube(V(0, -0.03, 0), V(0, 0.98, 0), 0.0135, 0.002, 7)]);
  const bark = std({ color: 0x3a2d22, roughness: 0.95 }, { key: 'bark' });
  const gd = [treeGeo(3, true), treeGeo(8, true)], mats = [], imps = [];
  for (let k = 0; k < 2; k++) {
    const tex = branchTex(k === 0); const o = { ...wind, key: 'leaf', fLight: 'reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*.12*pow(max(dot(normalize(vWP-cameraPosition),uSun),0.),4.);' };
    const m = std({ map: tex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85, alphaToCoverage: q.msaa > 0 }, o); mats.push(m);
    // 遠くの木は、この木を写した1枚絵にする
    const s = new THREE.Scene(); const flat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.35, side: THREE.DoubleSide }); s.add(new THREE.Mesh(gd[k], flat), new THREE.Mesh(trunk, new THREE.MeshLambertMaterial({ color: 0x3a2d22 }))); s.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 3.0));
    const rt = new THREE.WebGLRenderTarget(256, 512, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.NoColorSpace }); rt.texture.anisotropy = 4;
    const cam = new THREE.OrthographicCamera(-0.25, 0.25, 1, -0.0, 0.01, 4); cam.position.set(0, 0, 2); const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setClearColor(k ? 0x26361f : 0x7c8c96, 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(s, cam); renderer.setRenderTarget(null); renderer.setClearColor(cc, ca);
    imps.push(rt.texture);
  }
  const impGeo = new THREE.PlaneGeometry(0.5, 1).translate(0, 0.5, 0);
  const impOpt = { key: 'imp', vHead: 'varying vec3 vC;', vNormal: `vec3 ip=instanceMatrix[3].xyz; vec3 tc=cameraPosition-ip; tc.y=0.; tc=normalize(tc); vec3 rt=vec3(tc.z,0.,-tc.x); objectNormal=normalize(rt*position.x*3.2+vec3(0.,.55,0.)+tc*.55);`, vBegin: 'transformed=rt*position.x*(fract(ip.x*7.3)>.5?1.:-1.)+vec3(0.,position.y,0.);' };
  const impM = imps.map((t) => { const m = std({ map: t, alphaTest: 0.38, roughness: 0.9, alphaToCoverage: q.msaa > 0 }, { ...impOpt, fMap: 'diffuseColor.rgb*=mix(.62,1.05,smoothstep(0.,.75,vMapUv.y));' }); return m; });
  const inst = (geo, mat, list, sc, cast, tilt) => {
    if (!list.length) return null; const m = new THREE.InstancedMesh(geo, mat, list.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
    list.forEach((a, i) => { E.set(tilt ? (a[5] - 0.5) * tilt : 0, a[4], tilt ? (a[4] - 3) * tilt * 0.15 : 0); Q.setFromEuler(E); M.compose(V(a[0], a[1], a[2]), Q, sc(a)); m.setMatrixAt(i, M); });
    m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); return m;
  };
  const up = (a) => V(a[3] * (0.9 + a[5] * 0.35), a[3], a[3] * (0.9 + a[5] * 0.35)), upI = (a) => V(a[3], a[3], a[3]); // 1枚絵は回さない
  const peb = rockGeo(2, 2), rm = std({ color: 0xffffff, roughness: 0.9 }, ROCK_OPT);
  const gt = canvasTex(256, 256, (c, w, h) => { const r = rng(12); for (let i = 0; i < 95; i++) { const x = 20 + r() * (w - 40), l = 90 + r() * 140, b = (r() - 0.5) * 70, v = r(); c.strokeStyle = `rgb(${70 + v * 70},${100 + v * 55},${30 + v * 25})`; c.lineWidth = 2 + r() * 3; c.beginPath(); c.moveTo(x, h); c.quadraticCurveTo(x, h - l * 0.6, x + b, h - l); c.stroke(); } const col = ['#ffffff', '#f7d038', '#c987e8', '#ffffff', '#ff8fb0']; for (let i = 0; i < 9; i++) { const x = 30 + r() * (w - 60), y = 20 + r() * 110; c.fillStyle = col[i % 5]; for (let k = 0; k < 6; k++) { c.beginPath(); c.ellipse(x + Math.cos(k) * 5, y + Math.sin(k) * 5, 4.5, 4.5, 0, 0, 7); c.fill(); } c.fillStyle = '#e8a020'; c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill(); } });
  const gg = mg([new THREE.PlaneGeometry(1.5, 1).translate(0, 0.5, 0), new THREE.PlaneGeometry(1.5, 1).translate(0, 0.5, 0).rotateY(1.57)]); { const n = gg.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); }
  const gm = std({ map: gt, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 }, { key: 'grass', vBegin: 'transformed.x+=sin(uTime*2.4+instanceMatrix[3].x*.6+instanceMatrix[3].z*.5)*.10*position.y;' });
  const bk = std({ color: 0xffffff, roughness: 0.85 }, { key: 'birchbark', fMap: '{ float a=texture2D(uNoise,vec2(vWP.x*.6+vWP.z*.6,vWP.y*2.6)).b, b=texture2D(uNoise,vec2(vWP.x+vWP.z,vWP.y*.35)).a; diffuseColor.rgb=mix(vec3(.74,.71,.66),vec3(.07,.06,.055),smoothstep(.56,.64,a)*.95)*(.75+.4*b); }' });
  const bt = [[0, 0], [0.012, 0.3], [-0.008, 0.6], [0.014, 0.95]], btr = mg([...[0, 1, 2].map((i) => tube(V(bt[i][0], bt[i][1] - (i ? 0 : 0.03), 0), V(bt[i + 1][0], bt[i + 1][1], 0), 0.0135 - i * 0.0035, 0.010 - i * 0.0036, 8)), ...[[0.38, 1, 0.13], [0.5, 3.1, 0.12], [0.62, 5, 0.1], [0.45, 4.2, 0.12]].map(([y, a, l]) => tube(V(0, y, 0), V(Math.cos(a) * l, y + l * 1.15, Math.sin(a) * l), 0.0045, 0.0015, 5))]), bl = blobGeo(3, q.lowGeo ? 46 : 92, 1), blm = leafMat('#e2ecc4'), bug = blobGeo(9, q.lowGeo ? 14 : 30, 0), bum = leafMat('#d7e8b8');
  chunks.forEach((c) => {
    c.mid = V(C.cx(c.t + 25), C.cy(c.t + 25), -c.t - 25); c.hi = []; c.lo = [];
    for (let k = 0; k < 2; k++) {
      const a = inst(gd[k], mats[k], c.near[k], up, true), b = inst(trunk, bark, c.near[k], up, true), d = inst(impGeo, impM[k], c.near[k].map((v) => [v[0], v[1], v[2], v[3], 0, v[5]]), upI, false), e = inst(impGeo, impM[k], c.far[k].map((v) => [v[0], v[1], v[2], v[3], 0, v[5]]), upI, false);
      [a, b].forEach((m) => m && c.hi.push(m)); if (d) c.lo.push(d);
    }
    c.wide = [inst(btr, bk, c.birch, upI, true), inst(bl, blm, c.birch, (a) => V(a[3] * (1 + a[5] * 0.5), a[3], a[3] * (1 + a[5] * 0.5)), true), inst(bug, bum, c.bush, upI, true)].filter(Boolean); c.small = inst(peb, rm, c.peb, (a) => V(a[3], a[3] * 0.7, a[3] * (0.8 + a[5] * 0.4)), false, 1.2);
    c.gr = inst(gg, gm, c.grass, upI, false); if (c.gr) c.gr.receiveShadow = true;
  });
  await tick(0.7);
  tunnel(scene); seracs(scene, R);
  return { update(cam) { for (const c of chunks) { const d = Math.hypot(cam.x - c.mid.x, cam.z - c.mid.z), n = d < q.treeLod; c.hi.forEach((m) => (m.visible = n)); c.lo.forEach((m) => (m.visible = !n)); if (c.gr) c.gr.visible = d < 190; if (c.small) c.small.visible = d < 95; for (const m of c.wide) m.visible = d < 620; } } };
}

const ICE = { key: 'ice', fHead: 'float iE;', fNormal: 'vec3 in1=(texture2D(uNoise,vWP.zy*.055+vWP.x*.04).rgb-.5), in2=(texture2D(uNoise,vWP.zy*.23+vWP.x*.17).rgb-.5); normal=normalize(normal+in1*.95+in2*.45);',
  fMap: `{ float a=texture2D(uNoise,vWP.zy*.045+vWP.x*.03).a, b=texture2D(uNoise,vWP.yz*.21).b; iE=a; diffuseColor.rgb=mix(vec3(.05,.24,.42),vec3(.50,.80,.92),smoothstep(.2,.85,a*.6+b*.4)); }`,
  fLight: `reflectedLight.indirectDiffuse+=mix(vec3(.004,.05,.13),vec3(.06,.36,.58),smoothstep(.25,.8,iE))*(.45+.55*smoothstep(-2.,7.,vWP.y-uPlayer.y))*1.15;` };
function tunnel(scene) {
  const [a, b] = C.TUNNEL, X = C.cx(1650), rows = 81, cols = 41, p = [], ix = [], mk = (R, H, sgn, disp) => { p.length = 0; ix.length = 0; for (let r = 0; r < rows; r++) { const t = a + ((b - a) * r) / (rows - 1), y0 = C.cy(t); for (let c = 0; c < cols; c++) { const th = -0.16 + (Math.PI + 0.32) * (c / (cols - 1)), n = 1 + disp * (fbm(t / 13, c / 5 + (R > 12 ? 9 : 0), 3)); p.push(X + Math.cos(th) * R * n, y0 - 0.4 + Math.sin(th) * H * n, -t + (r === 0 || r === rows - 1 ? noise2(c * 0.6, r) * 2.2 : 0)); } } for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) { const q = r * cols + c; if (sgn > 0) ix.push(q, q + 1, q + cols, q + 1, q + cols + 1, q + cols); else ix.push(q, q + cols, q + 1, q + 1, q + cols, q + cols + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...p], 3)); g.setIndex([...ix]); g.computeVertexNormals(); return g; };
  const ice = std({ color: 0xffffff, roughness: 0.13, metalness: 0.05, side: THREE.DoubleSide, envMapIntensity: 0.8 }, ICE), inn = mk(10.2, 8.6, 1, 0.16), out = mk(19, 14, -1, 0.22);
  const m1 = new THREE.Mesh(inn, ice), m2 = new THREE.Mesh(out, std({ color: 0xe6ecf4, roughness: 0.85, side: THREE.DoubleSide }, { key: 'snowobj', fNormal: 'normal=normalize(normal+(texture2D(uNoise,vWP.xz*.07+vWP.y*.03).rgb-.5)*.8);' })); m1.castShadow = m2.castShadow = true; m1.receiveShadow = m2.receiveShadow = true; scene.add(m1, m2);
  // 両端の氷の壁
  for (const [r, s] of [[0, 1], [rows - 1, -1]]) { const A = inn.attributes.position, B = out.attributes.position, q = [], id = []; for (let c = 0; c < cols; c++) { const o = r * cols + c; q.push(A.getX(o), A.getY(o), A.getZ(o), (A.getX(o) + B.getX(o)) / 2, (A.getY(o) + B.getY(o)) / 2 + 0.5, (A.getZ(o) + B.getZ(o)) / 2 + s * 1.6, B.getX(o), B.getY(o), B.getZ(o)); if (c < cols - 1) for (let k = 0; k < 2; k++) { const e = c * 3 + k; id.push(e, e + 1, e + 3, e + 1, e + 4, e + 3); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); g.setIndex(id); g.computeVertexNormals(); const m = new THREE.Mesh(g, ice); m.castShadow = m.receiveShadow = true; scene.add(m); }
  // つらら
  const R = rng(31), n = 260, im = new THREE.InstancedMesh(new THREE.ConeGeometry(0.11, 1, 7).rotateX(Math.PI).translate(0, -0.5, 0), ice, n), M = new THREE.Matrix4();
  for (let i = 0; i < n; i++) { const t = i < 70 ? (i % 2 ? a + R() * 3 : b - R() * 3) : a + 4 + R() * (b - a - 8), th = 0.5 + R() * 2.1, s = 0.5 + R() * 1.9; M.makeScale(0.6 + s * 0.5, s, 0.6 + s * 0.5).setPosition(X + Math.cos(th) * 9.3, C.cy(t) - 0.4 + Math.sin(th) * 8.3, -t); im.setMatrixAt(i, M); } scene.add(im);
}
function seracs(scene, R) { // 氷河の氷塊
  const L = []; for (let i = 0; i < 230; i++) { const t = 760 + R() * 820, s = R() < 0.5 ? -1 : 1, u = s * (C.hw(t) + 26 + Math.pow(R(), 1.4) * 150), x = C.toX(t, u), y = C.ground(x, -t), k = 1.6 + Math.pow(R(), 2) * 7; L.push([x, y, -t, k]); }
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = V(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + 0.35 * noise2(v.x * 1.7 + 3, v.y * 1.7 + v.z * 1.3); p.setXYZ(i, clamp(v.x * n, -0.72, 0.78), clamp(v.y * n, -0.8, 0.82), clamp(v.z * n, -0.76, 0.72)); } g.computeVertexNormals();
  const m = new THREE.InstancedMesh(g, std({ color: 0xffffff, roughness: 0.22, envMapIntensity: 0.9 }, { ...ICE, key: 'serac', fLight: ICE.fLight.replace('*1.15;', '*.35;'), fRough: 'vec3 sw=normalize((vec4(normalize(vNormal),0.)*viewMatrix).xyz); float sc=smoothstep(.35,.62,sw.y+(iE-.5)*.6); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.92,.96),sc); roughnessFactor=mix(roughnessFactor,.85,sc); iE*=1.-sc;' }), L.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion();
  L.forEach((a, i) => { Q.setFromEuler(new THREE.Euler((R() - 0.5) * 0.5, R() * 6.3, (R() - 0.5) * 0.5)); m.setMatrixAt(i, M.compose(V(a[0], a[1] + a[3] * 0.25, a[2]), Q, V(a[3] * (0.6 + R() * 0.5), a[3] * (0.8 + R() * 0.9), a[3] * (0.6 + R() * 0.5)))); }); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m);
}
