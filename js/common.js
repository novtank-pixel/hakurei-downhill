// 全素材で共通の光（山の影・雲の影・空気の色）と模様
import * as THREE from 'three';
import { noise2, fbm, rng, clamp } from './noise.js';
import { height, cx, cy, TUNNEL, CLOUD } from './course.js';

export const SUN = new THREE.Vector3(0.66, 0.5, -0.56).normalize();
export const SUN_COLOR = new THREE.Color(1.0, 0.9, 0.76);

const BX = 3000, BT0 = -1000, BT1 = 7900, BS = 10;
export const U = {
  uTime: { value: 0 }, uSun: { value: SUN }, uNoise: { value: null }, uBake: { value: null }, uStone: { value: null },
  uBakeRect: { value: new THREE.Vector4(-BX, -BT0, 1 / (2 * BX), 1 / (BT1 - BT0)) },
  uPlayer: { value: new THREE.Vector3() }, uTunX: { value: cx(1650) },
  uCloud: { value: new THREE.Vector2(CLOUD.base, CLOUD.top) },
};

// くり返せる模様：RG=傾き B=別の模様 A=高さ
export function makeNoiseTexture(n = 512) {
  const h = new Float32Array(n * n), h2 = new Float32Array(n * n);
  const tile = (x, y, f, ox) => { // つなぎ目のない重ね合わせ
    const a = x / n, b = y / n, A = a * a * (3 - 2 * a), B = b * b * (3 - 2 * b), q = (i, j) => fbm((a - i) * f + ox, (b - j) * f + ox * 1.7, 5, 0.52);
    return (q(0, 0) * (1 - A) + q(1, 0) * A) * (1 - B) + (q(0, 1) * (1 - A) + q(1, 1) * A) * B;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { h[y * n + x] = tile(x, y, 7, 3.1) * 1.5; h2[y * n + x] = tile(x, y, 11, 51.7) * 1.5; }
  const d = new Uint8Array(n * n * 4), w = (v) => (v + n) % n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const gx = (h[y * n + w(x + 1)] - h[y * n + w(x - 1)]) * 16, gy = (h[w(y + 1) * n + x] - h[w(y - 1) * n + x]) * 16, o = (y * n + x) * 4;
    d[o] = clamp(gx * 127 + 128, 0, 255); d[o + 1] = clamp(gy * 127 + 128, 0, 255);
    d[o + 2] = clamp(h2[y * n + x] * 127 + 128, 0, 255); d[o + 3] = clamp(h[y * n + x] * 127 + 128, 0, 255);
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  U.uNoise.value = t; return t;
}
// 石積みの模様：RG=傾き B=石ごとの色 A=高さ（目地が低い）
export function makeStoneTexture(n = 512, k = 11) {
  const r = rng(515), px = [], h = new Float32Array(n * n), id = new Float32Array(n * n); for (let i = 0; i < k * k; i++) px.push([r() * 0.8 + 0.1, r() * 0.8 + 0.1, r()]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const X = (x / n) * k + 0.18 * noise2(x / 23, y / 23), Y = (y / n) * k * 1.0 + 0.18 * noise2(x / 23 + 9, y / 23), ci = Math.floor(X), cj = Math.floor(Y); let a = 9, b = 9, q = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const c = px[((cj + j + k) % k) * k + ((ci + i + k) % k)], d = Math.max(Math.abs(ci + i + c[0] - X) * 0.82, Math.abs(cj + j + c[1] - Y)) * 0.6 + Math.hypot(ci + i + c[0] - X, cj + j + c[1] - Y) * 0.4; if (d < a) { b = a; a = d; q = c[2]; } else if (d < b) b = d; }
    const e = clamp((b - a) / 0.22, 0, 1); h[y * n + x] = e * e * (3 - 2 * e) * (0.72 + 0.28 * q) + 0.10 * fbm(x / 40, y / 40, 3); id[y * n + x] = q;
  }
  const d = new Uint8Array(n * n * 4), w = (v) => (v + n) % n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (y * n + x) * 4; d[o] = clamp(128 + (h[y * n + w(x + 1)] - h[y * n + w(x - 1)]) * 260, 0, 255); d[o + 1] = clamp(128 + (h[w(y + 1) * n + x] - h[w(y - 1) * n + x]) * 260, 0, 255); d[o + 2] = id[y * n + x] * 255; d[o + 3] = clamp(h[y * n + x], 0, 1) * 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; U.uStone.value = t;
}

// 山の影と空の見え方を焼き込む：R=日なた G=空の開け具合
export async function bakeLight(tick) {
  const W = (2 * BX) / BS, H = (BT1 - BT0) / BS, h = new Float32Array(W * H);
  for (let j = 0; j < H; j++) { for (let i = 0; i < W; i++) h[j * W + i] = height(-BX + (i + 0.5) * BS, -(BT0 + (j + 0.5) * BS)); if (j % 90 === 0) await tick(j / H * 0.5); }
  const at = (x, y) => { x = clamp(x, 0, W - 1.01); y = clamp(y, 0, H - 1.01); const i = x | 0, j = y | 0, a = x - i, b = y - j, o = j * W + i; return (h[o] * (1 - a) + h[o + 1] * a) * (1 - b) + (h[o + W] * (1 - a) + h[o + W + 1] * a) * b; };
  // ぼかした高さとの差＝くぼみ
  const blur = (src, r) => {
    const t = new Float32Array(W * H), o = new Float32Array(W * H);
    for (let j = 0; j < H; j++) { let s = 0; for (let i = -r; i <= r; i++) s += src[j * W + clamp(i, 0, W - 1)]; for (let i = 0; i < W; i++) { t[j * W + i] = s / (2 * r + 1); s += src[j * W + Math.min(W - 1, i + r + 1)] - src[j * W + Math.max(0, i - r)]; } }
    for (let i = 0; i < W; i++) { let s = 0; for (let j = -r; j <= r; j++) s += t[clamp(j, 0, H - 1) * W + i]; for (let j = 0; j < H; j++) { o[j * W + i] = s / (2 * r + 1); s += t[Math.min(H - 1, j + r + 1) * W + i] - t[Math.max(0, j - r) * W + i]; } }
    return o;
  };
  const b1 = blur(blur(h, 4), 4), b2 = blur(blur(h, 14), 14);
  const d = new Uint8Array(W * H * 4), len = Math.hypot(SUN.x, SUN.z), sx = SUN.x / len, sj = -SUN.z / len, tan = SUN.y / len;
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const o = j * W + i, y0 = h[o] + 3; let v = 1, s = 22;
      while (s < 2600 && v > 0) { const q = at(i + (sx * s) / BS, j + (sj * s) / BS), gap = y0 + s * tan - q; if (gap < s * 0.045) v = Math.min(v, clamp(gap / (s * 0.045) * 0.5 + 0.5, 0, 1)); if (y0 + s * tan > 5200) break; s *= 1.16; }
      d[o * 4] = v * 255; d[o * 4 + 1] = clamp(1 - Math.max(0, b1[o] - h[o]) * 0.018 - Math.max(0, b2[o] - h[o]) * 0.0042, 0.3, 1) * 255; d[o * 4 + 3] = 255;
    }
    if (j % 60 === 0) await tick(0.5 + j / H * 0.5);
  }
  const t = new THREE.DataTexture(d, W, H); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.uBake.value = t;
}

export const GLSL_COMMON = /* glsl */`
uniform float uTime; uniform vec3 uSun; uniform sampler2D uNoise; uniform sampler2D uBake; uniform sampler2D uStone; uniform vec4 uBakeRect; uniform vec3 uPlayer; uniform float uTunX; uniform vec2 uCloud;
float hash12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 hash33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
// 雲の濃さ（場所ごと）。村の上は晴れ間を広げる
float cloudCover(vec2 xz){
  float t=-xz.y; vec2 q=xz+vec2(uTime*5.,uTime*2.);
  float n=texture2D(uNoise,q/7400.).a*.62+texture2D(uNoise,q.yx/2300.+.37).b*.38;
  float hole=smoothstep(3000.,4100.,t)*(1.-smoothstep(1500.,5200.,abs(xz.x-150.)));
  return smoothstep(.30,.56,n+.10-hole*.30);
}
vec2 lightBake(vec3 p){
  vec2 uv=vec2((p.x-uBakeRect.x)*uBakeRect.z,(-p.z+uBakeRect.y)*uBakeRect.w);
  vec2 e=smoothstep(vec2(0.),vec2(.03),uv)*smoothstep(vec2(0.),vec2(.03),1.-uv);
  vec2 b=mix(vec2(1.),texture2D(uBake,clamp(uv,0.,1.)).rg,e.x*e.y);
  if(p.y<uCloud.y){ vec3 s=p+uSun*((uCloud.x-p.y)/uSun.y); float c=cloudCover(s.xz); b.x*=mix(1.,.30,c*.85*smoothstep(uCloud.y,uCloud.x,p.y)); }
  float t=-p.z; float tun=smoothstep(${TUNNEL[0]}.,${TUNNEL[0] + 14}.,t)*smoothstep(${TUNNEL[1]}.,${TUNNEL[1] - 14}.,t)*smoothstep(11.,9.,abs(p.x-uTunX));
  b.y*=mix(1.,.72,tun); b.x*=1.-tun;
  return b;
}`;

const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(/getDirectionalLightInfo\( directionalLight, directLight \);/g, 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color*=vLB.x;');
// 素材に共通の光を仕込む
export function patch(mat, o = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWP;\n${GLSL_COMMON}\n${o.vHead || ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.vNormal || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vBegin || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n{vec4 q=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nq=instanceMatrix*q;\n#endif\nvWP=(modelMatrix*q).xyz;}\n${o.vEnd || ''}`);
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWP;\n${GLSL_COMMON}\n${o.fHead || ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\nvec2 vLB=lightBake(vWP);\n${o.fMap || ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${o.fRough || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.fNormal || ''}`)
      .replace('#include <lights_fragment_begin>', LIGHTS)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=vLB.y; reflectedLight.indirectSpecular*=vLB.y*mix(.5,1.,vLB.x);\n${o.fLight || ''}`);
    if (o.mask !== undefined) f = f.replace('#include <dithering_fragment>', `#include <dithering_fragment>\ngl_FragColor.a=${o.mask.toFixed(2)};`);
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => o.key || 'base' + (o.mask ?? '');
  return mat;
}
export const std = (p, o) => patch(new THREE.MeshStandardMaterial(p), o);
// 影用の素材にも同じ変形をかける
export function depthMat(o, p = {}) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, ...p });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${GLSL_COMMON}\n${o.vHead || ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vBegin || ''}`);
  };
  m.customProgramCacheKey = () => 'd' + (o.key || '');
  return m;
}
export function canvasTex(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = o.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 8;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// 空
export const GLSL_SKY = /* glsl */`
vec3 skyColor(vec3 d,vec3 sun,bool disk){
  float y=max(d.y,0.), s=max(dot(d,sun),0.);
  vec3 c=mix(vec3(.34,.58,.95),vec3(.022,.115,.42),1.-exp(-y*3.4));
  c=mix(c,vec3(.70,.82,.96),exp(-y*11.)*.72);
  c+=vec3(1.,.72,.42)*pow(s,7.)*.20*exp(-y*1.6)+vec3(1.,.86,.62)*pow(s,60.)*.35;
  if(d.y<0.) c=mix(c,vec3(.60,.70,.84),smoothstep(0.,-.25,d.y));
  if(disk) c+=vec3(1.,.9,.72)*(smoothstep(.99965,.99985,s)*60.+pow(s,900.)*2.2);
  return c;
}`;
export const rand = rng(77);
