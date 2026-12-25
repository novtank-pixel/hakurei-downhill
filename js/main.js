// 進行役：読み込み → タイトル → 空撮 → レース → 結果
import * as THREE from 'three';
import * as C from './course.js';
import { U, SUN, SUN_COLOR, makeNoiseTexture, makeStoneTexture, bakeLight } from './common.js';
import { buildTerrain } from './terrain.js';
import { buildNature } from './nature.js';
import { buildCrowd, CPS } from './crowd.js';
import { buildTown } from './town.js';
import { Pipeline, makeSky } from './render.js';
import { buildShared, Rider } from './rider.js';
import { Player, Rival, RIVALS, LEVELS } from './race.js';
import { Fx } from './fx.js';
import { Sound } from './audio.js';
import { clamp, lerp, damp, smooth, noise2 } from './noise.js';
import { touch, upright, playMode, setupApp } from './app.js';
import { setupOnline } from './online.js';

const $ = (i) => document.getElementById(i), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const qs = new URLSearchParams(location.search), manual = qs.has('manual');
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('hakurei.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('hakurei.' + k, JSON.stringify(v)); } catch { /* 保存できない環境 */ } },
};
const QUAL = {
  high: { px: 3.0e6, msaa: 4, cloudSteps: 30, blurTaps: 10, blur: 0.55, rowStep: 1.25, farStep: 105, trees: 15000, treeLod: 105, grass: 26000, crowd: 1, l0: 24, l1: 70, l2: 430, particles: 3600, flakes: 5000, shadow: 4096, body: 0.0135 },
  mid: { px: 1.7e6, msaa: 4, cloudSteps: 20, blurTaps: 7, blur: 0.5, rowStep: 1.25, farStep: 140, trees: 10000, treeLod: 75, grass: 14000, crowd: 0.75, l0: 15, l1: 48, l2: 300, particles: 2400, flakes: 3000, shadow: 2048, body: 0.0155 },
  low: { px: 0.75e6, msaa: 0, cloudSteps: 12, blurTaps: 5, blur: 0.45, rowStep: 2.5, farStep: 210, trees: 5000, treeLod: 45, grass: 5000, crowd: 0.45, l0: 0, l1: 26, l2: 170, particles: 1300, flakes: 1200, shadow: 1024, body: 0.02, lowGeo: true },
};
let qName = qs.get('q') || store.get('q', 'auto');
if (!QUAL[qName] && qName !== 'auto') qName = 'auto';
const Q = QUAL[qName === 'auto' ? (touch ? 'low' : 'high') : qName];

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false, powerPreference: 'high-performance', stencil: false }); } catch (e) {
  $('ltext').textContent = 'この端末のブラウザでは立体表示（WebGL2）が使えません。別のブラウザか端末で開いてください。'; throw e;
}
renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setPixelRatio(1); renderer.setClearColor(0x000000, 1); renderer.info.autoReset = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(70, 1.6, 0.25, 45000); scene.add(cam);
const pipe = new Pipeline(renderer, Q), sky = makeSky(); scene.add(sky);
const sun = new THREE.DirectionalLight(SUN_COLOR, 5.6), SH = 105;
sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow); sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.06; sun.shadow.radius = 2.2;
Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 10, far: 700 }); scene.add(sun, sun.target);

let scale = 1, fx, nature, crowd, player, net;
const rivals = [], snd = new Sound();
function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2), k = Math.min(dpr, Math.sqrt(Q.px / (w * h))) * scale;
  const W = Math.max(320, Math.round(w * k)), H = Math.max(200, Math.round(h * k));
  renderer.setSize(W, H, false); pipe.size(W, H); cam.aspect = w / h; cam.updateProjectionMatrix(); if (fx) fx.m.uniforms.uH.value = H;
}
const G = { state: 'load', time: 0, go: false, finished: false, lv: store.get('lv', 'normal'), pow: 0.35, boosting: false, draft: false, camMode: store.get('cam', 0), cpI: 0, maxV: 0, airBest: 0, tricks: 0, crashes: 0, rank: 12, count: 0, intro: 0, endT: 0 };
if (!LEVELS[G.lv]) G.lv = 'normal';
G.level = LEVELS[G.lv];
const I = { steer: 0, pedal: 0, brake: 0, jump: false, boost: false };
export const fmt = (s) => { const m = Math.floor(s / 60), x = s - m * 60; return m + ':' + (x < 10 ? '0' : '') + x.toFixed(2); };

// ---------------- 読み込み ----------------
const breath = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => setTimeout(r, 0); requestAnimationFrame(() => c.port2.postMessage(0)); setTimeout(r, 40); });
async function load() {
  const P = (a, b, s) => async (f) => { $('lbar').style.transform = 'scaleX(' + (a + (b - a) * f) + ')'; if (s) $('ltext').textContent = s; await breath(); };
  await P(0, 0.03, '空を晴らしています')(1);
  try { await Promise.race([Promise.all(['italic 900 40px "Barlow Condensed"', '700 40px "Barlow Condensed"', '900 40px "Noto Sans JP"'].map((f) => document.fonts.load(f, 'HAKUREI雪解水山湯製麺3842'))), new Promise((r) => setTimeout(r, 2500))]); } catch { /* 代わりの書体で続ける */ }
  makeNoiseTexture(512); makeStoneTexture(512); await P(0, 0.1)(1);
  await bakeLight(P(0.1, 0.25, '標高3,842mの山を削り出しています'));
  { const s = new THREE.Scene(), k = makeSky(); k.material.uniforms.uDisk = { value: 0 }; s.add(k); const g = new THREE.PMREMGenerator(renderer); scene.environment = g.fromScene(s, 0, 0.1, 200).texture; scene.environmentIntensity = 1.22; }
  await buildTerrain(scene, Q, P(0.25, 0.5, '雪を積もらせています'));
  nature = await buildNature(scene, renderer, null, Q, P(0.5, 0.65, '森と氷のトンネルを作っています'));
  const town = await buildTown(scene, Q, P(0.65, 0.72, '麓の街に石を積んでいます'));
  crowd = await buildCrowd(scene, Q, P(0.72, 0.82, '観客が山を登ってきます'), town);
  await P(0.82, 0.85, '選手が自転車を整えています')(1);
  buildShared(Q.body);
  const me = new Rider({ no: '1', jacket: '#ff4a12', accent: '#ffffff', pants: '#171b24', helmet: '#ff4a12', bike: '#ff4a12', pack: '#23272f' }, 0);
  scene.add(me.root); player = new Player(me);
  for (let i = 0; i < RIVALS.length; i++) { const r = new Rider(RIVALS[i], 0); scene.add(r.root); const a = new Rival(r, i); a.info = RIVALS[i]; rivals.push(a); if (i % 3 === 0) await P(0.85, 0.92)(i / 11); }
  fx = new Fx(scene, Q); resize(); drawProfile();
  await P(0.92, 0.95, '最後の点検をしています')(1);
  resetRace(); G.state = 'title';
  for (const t of [1650, 4100, 4700, 5320, 6200]) { player.reset(t, 0); G.state = 'race'; frame(0.016, true); await P(0.95, 1)(t / 6200); }
  net = setupOnline({ G, rivals, player: () => player, say, fmt, store, title: toTitle, run: () => { playMode(); snd.start(); quick(); }, refresh: showResult }); toTitle(); net.invited(); $('load').classList.add('off'); last = performance.now();
  if (!manual) requestAnimationFrame(loop);
  window.__ready = true;
}
function showBest() {
  const b = store.get('best.' + G.lv, null); $('best').textContent = b ? '自己ベスト ' + fmt(b.time) + '（' + b.rank + '位）' : 'まだ記録がありません';
  document.querySelectorAll('[data-lv]').forEach((e) => e.setAttribute('aria-pressed', e.dataset.lv === G.lv));
  document.querySelectorAll('[data-q]').forEach((e) => e.setAttribute('aria-pressed', e.dataset.q === qName));
}
function resetRace() {
  Object.assign(G, { time: 0, clock: 0, go: false, finished: false, pow: 0.35, boosting: false, draft: false, cpI: 0, maxV: 0, airBest: 0, jumpBest: 0, kI: 0, tricks: 0, crashes: 0, count: 0, intro: 0, endT: 0, rank: 4 });
  player.reset(...(G.grid || [-5.003, 1.55])); rivals.forEach((r) => r.reset()); fx.tr.length = 0; camI.snap = true; $('list').replaceChildren(); $('msg').replaceChildren();
  for (const r of [player, ...rivals]) { r.rider.root.quaternion.identity(); r.pose(1, 1, true); }
}

// ---------------- 出来事 ----------------
G.power = (d) => { G.pow = clamp(G.pow + d, 0, 1); };
G.emit = (k, d = {}) => {
  if (k === 'land') { snd.land(d.vn); if (d.vn > 3) burst(player.pos, 26, 2.2); camI.kick = Math.min(1, d.vn / 13); G.airBest = Math.max(G.airBest, d.air); G.lastD = d.d || 0; if (d.air > 0.8) { G.jumpBest = Math.max(G.jumpBest, G.lastD); say(Math.round(G.lastD) + 'm ジャンプ', '滞空 ' + d.air.toFixed(1) + '秒', 'thin', 1300); } }
  if (k === 'trick') { G.tricks++; snd.trick(); say(d.name, Math.round(G.lastD) + 'm　滞空 ' + d.air.toFixed(1) + '秒　パワー＋' + Math.round(d.pt * 100), 'gold', 1700); }
  if (k === 'crash') { G.crashes++; snd.crash(); burst(player.pos, 90, 5); camI.kick = 1.4; say('クラッシュ！', d.why, 'red', 1800); }
  if (k === 'net') { snd.net(); burst(player.pos, 12, 2); camI.kick = 0.4; }
  if (k === 'hop') snd.hop();
  if (k === 'respawn') camI.snap = true;
};
function burst(p, n, pw) { const s = V(); for (let i = 0; i < 6; i++) { s.set(Math.random() - 0.5, 0, Math.random() - 0.5); fx.spray(p, player.vel, Math.ceil(n / 6), pw, s, -p.z > 3850 ? 1 : smooth(2210, 2070, p.y)); } }
let sayT = 0;
function say(a, b, c = '', ms = 1600) {
  const x = document.createElement('div'), h = document.createElement('b'), s = document.createElement('span'); x.className = 'm ' + c; h.textContent = a; s.textContent = b || ''; x.append(h, s);
  $('msg').replaceChildren(x); clearTimeout(sayT); sayT = setTimeout(() => $('msg').replaceChildren(), ms);
}

// ---------------- 入力 ----------------
const K = {}, KM = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'j', ShiftLeft: 'b', ShiftRight: 'b', KeyX: 'b' };
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.target.tagName === 'INPUT' || !$('room').hidden) return;
  const k = KM[e.code], run = ['race', 'count', 'intro'].includes(G.state);
  if (k && run) { K[k] = 1; e.preventDefault(); }
  if (e.repeat) return;
  if (e.code === 'Enter' || e.code === 'Space') { if (G.state === 'title' && document.activeElement?.tagName !== 'BUTTON') begin(); else if (G.state === 'intro') endIntro(); }
  if (e.code === 'KeyC' && run) cycleCam();
  if (e.code === 'KeyM') { snd.music = !snd.music; say(snd.music ? '音楽 オン' : '音楽 オフ', '', 'thin', 800); }
  if (e.code === 'KeyR' && G.state === 'race' && !player.crash && !G.finished) { player.reset(player.t, 0, 6); camI.snap = true; }
  if (e.code === 'Escape' || e.code === 'KeyP') pause();
});
addEventListener('keyup', (e) => { const k = KM[e.code]; if (k) K[k] = 0; });
addEventListener('blur', () => { for (const k in K) K[k] = 0; if (!manual) pause(true); });
{ // 左右は1枚の板。指を離さずに左から右へずらせる
  const el = $('padL'), L = el.children[0], R = el.children[1]; let id = null;
  const put = (e) => { const q = el.getBoundingClientRect(), r = e.clientX > q.left + q.width / 2; K.l = r ? 0 : 1; K.r = r ? 1 : 0; L.classList.toggle('on', !r); R.classList.toggle('on', r); };
  const off = (e) => { if (e.pointerId !== id) return; id = null; K.l = K.r = 0; L.classList.remove('on'); R.classList.remove('on'); };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); id = e.pointerId; try { el.setPointerCapture(id); } catch { /* 無くても動く */ } put(e); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) put(e); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => el.addEventListener(n, off)); el.addEventListener('contextmenu', (e) => e.preventDefault());
}
document.querySelectorAll('[data-k]').forEach((b) => {
  const k = b.dataset.k, off = () => { K[k] = 0; b.classList.remove('on'); };
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); K[k] = 1; b.classList.add('on'); try { b.setPointerCapture(e.pointerId); } catch { /* 無くても動く */ } });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => b.addEventListener(n, off)); b.addEventListener('contextmenu', (e) => e.preventDefault());
});
if (touch) document.body.classList.add('touch');
const pad = { s: 0, c: 0 };
function readInput() {
  let s = (K.r ? 1 : 0) - (K.l ? 1 : 0), u = K.u || touch, d = K.d ? 1 : 0, j = K.j, b = K.b;
  const gp = navigator.getGamepads ? [...navigator.getGamepads()].find((g) => g) : null;
  if (gp) {
    const x = gp.axes[0] || 0, B = (i) => gp.buttons[i]?.value || 0;
    if (Math.abs(x) > 0.12) s = clamp(x * 1.15, -1, 1); if (B(14)) s = -1; if (B(15)) s = 1;
    if (B(7) > 0.1 || B(12)) u = 1; d = Math.max(d, B(6), B(13)); j = j || B(0) > 0.5; b = b || B(2) > 0.5 || B(5) > 0.5;
    if (B(9) && !pad.s) { if (G.state === 'title') begin(); else if (G.state === 'intro') endIntro(); else pause(); }
    if (B(3) && !pad.c) cycleCam(); pad.s = B(9); pad.c = B(3);
  }
  Object.assign(I, { steer: s, pedal: u ? 1 : 0, brake: d, jump: !!j, boost: !!b });
  if (G.bot) bot();
}
function bot() { // 自動運転（動作確認用）
  const p = player, t = p.t, u0 = C.toU(p.pos.x, p.pos.z); let tu = clamp(C.curv(t + p.speed * 0.7) * 230, -4, 4), vm = 99;
  { const m = Math.max(0.6, C.hw(t + p.speed * 0.5) - 1.1); tu = clamp(tu, -m, m); }
  const e = C.th(t + 4 + p.speed * 0.42) + clamp((tu - u0) * 0.05, -0.35, 0.35) - p.yaw;
  for (const q of [10, 25, 42]) { const k = Math.abs(C.curv(t + q)); if (k > 0.002) vm = Math.min(vm, Math.sqrt((G.bot === 2 ? 12.5 : 17) / k) + q * 0.1); }
  Object.assign(I, { steer: clamp(e * 3.2, -1, 1), brake: !p.air && p.speed > vm + 2 ? 0.7 : 0, pedal: 1, boost: G.bot === 2 ? G.pow > 0.9 && !G.boosting : G.pow > 0.5 || (G.boosting && G.pow > 0.05), jump: false });
}
function cycleCam() { G.camMode = (G.camMode + 1) % 3; store.set('cam', G.camMode); camI.snap = true; say(['後方カメラ', '近接カメラ', '選手の目線'][G.camMode], '', 'thin', 900); }

// ---------------- 進行 ----------------
function begin() { playMode(); snd.start(); resetRace(); G.state = 'intro'; document.body.dataset.s = 'intro'; document.activeElement?.blur?.(); }
function endIntro() { if (G.state !== 'intro') return; G.state = 'count'; G.count = 3.6; G.lastC = 4; camI.snap = true; document.body.dataset.s = 'race'; }
function pause(force) {
  if (G.net) { if (force !== true && ['race', 'count'].includes(G.state)) { $('pause').hidden = !$('pause').hidden; $('pT').textContent = 'メニュー'; $('retry').hidden = true; $('quit').textContent = net.host ? '部屋をとじる' : '部屋を出る'; } return; } $('pT').textContent = '一時停止'; $('retry').hidden = false; $('quit').textContent = 'タイトルへ';
  if (G.state === 'pause') { if (force === true) return; G.state = G.back; $('pause').hidden = true; snd.ctx?.resume(); return; }
  if (!['race', 'count'].includes(G.state)) return;
  G.back = G.state; G.state = 'pause'; $('pause').hidden = false; snd.ctx?.suspend(); $('resume').focus();
}
function toTitle() { $('pause').hidden = true; $('result').hidden = true; snd.ctx?.resume(); resetRace(); G.state = 'title'; document.body.dataset.s = 'title'; showBest(); }
function quick() { playMode(); $('pause').hidden = true; $('result').hidden = true; snd.ctx?.resume(); resetRace(); G.state = 'intro'; endIntro(); document.activeElement?.blur?.(); }
$('start').onclick = begin; $('again').onclick = () => (G.net ? net.start() : quick()); $('retry').onclick = quick; $('toTitle').onclick = () => (G.net ? (net.host ? net.lobby() : net.quit()) : toTitle()); $('quit').onclick = () => (G.net ? net.quit() : toTitle()); $('resume').onclick = () => pause(); $('skip').onclick = endIntro;
$('camB').onclick = (e) => { cycleCam(); e.currentTarget.blur(); }; $('pauB').onclick = () => pause();
$('full').onclick = (e) => { e.currentTarget.blur(); if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); };
document.querySelectorAll('[data-lv]').forEach((e) => { e.onclick = () => { G.lv = e.dataset.lv; G.level = LEVELS[G.lv]; store.set('lv', G.lv); showBest(); }; });
document.querySelectorAll('[data-q]').forEach((e) => { e.onclick = () => { if (e.dataset.q === qName) return; store.set('q', e.dataset.q); location.reload(); }; });

function finish() {
  G.finished = true; G.endT = 0; G.fin = G.time; const r = G.rank; snd.horn(); snd.roar = 1.6; fx.confetti(player.pos.clone().add(V(0, 0, -18)));
  const old = store.get('best.' + G.lv, null); G.rec = !old || G.time < old.time; if (G.rec) store.set('best.' + G.lv, { time: G.time, rank: r });
  if (G.net) net.goal(G.time);
  say(r === 1 ? '優勝！' : r + '位でゴール', fmt(G.time) + (G.rec && old ? '　自己ベスト更新' : ''), r <= 3 ? 'gold' : '', 4200);
}
function showResult() {
  const on = G.net, wait = on ? net.running() : 0, again = G.state === 'finish'; if (on) { G.rank = 1 + rivals.filter((r) => r.done && r.done < G.fin).length; $('pause').hidden = true; } $('again').hidden = !!on && !net.host; $('again').disabled = wait > 0; $('again').textContent = on ? (wait ? 'あと' + wait + '人 走っています' : 'もう一度走る') : 'もう一度走る'; $('toTitle').textContent = on ? (net.host ? '控え室へ' : '部屋を出る') : 'タイトルへ'; $('rWait').textContent = on && !net.host ? '次のレースは、部屋の親が始めます。' : '';
  G.state = 'finish'; document.body.dataset.s = 'finish'; $('rRank').textContent = G.rank; $('rTime').textContent = fmt(G.time);
  $('rHead').textContent = G.rank === 1 ? '白嶺を制した' : G.rank <= 3 ? '表彰台に立った' : G.rank <= 6 ? '入賞まで駆け抜けた' : '麓まで駆け下りた';
  const rows = [...rivals.map((r) => ({ n: r.info.name, c: r.info.jacket, t: r.done || Math.max(G.clock, G.fin) + Math.max(0.2, (C.FINISH - r.t) / Math.max(r.v, 14)), run: on && !r.done, h: r.human })), { n: 'あなた', c: G.myC || '#ff4a12', t: G.fin, me: 1 }].sort((a, b) => a.t - b.t);
  $('rList').replaceChildren(...rows.map((x, i) => { const l = document.createElement('li'); l.className = x.me ? 'me' : x.h ? 'hu' : ''; l.style.setProperty('--c', x.c); for (const [c, s] of [['p', i + 1], ['n', x.n], ['g', x.run ? '走行中' : i ? '+' + (x.t - rows[0].t).toFixed(2) : fmt(x.t)]]) { const e = document.createElement('span'); e.className = c; e.textContent = s; l.append(e); } return l; }));
  $('rV').textContent = Math.round(G.maxV * 3.6); $('rA').textContent = Math.round(G.jumpBest); $('rT').textContent = G.tricks; $('rC').textContent = G.crashes;
  $('rB').textContent = G.rec ? 'この難しさの自己ベストです' : '自己ベスト ' + fmt(store.get('best.' + G.lv, { time: G.time }).time); $('result').hidden = false; if (!again) $('again').focus();
}

// ---------------- カメラ ----------------
const camI = { pos: V(), look: V(), yaw: 0, fov: 70, kick: 0, snap: true, oy: 0, sl: -0.4, sh: 0 }, a1 = V(), a2 = V(), a3 = V(), camVel = V(), lastCam = V();
const wrap = (a) => ((a + Math.PI) % 6.283185 + 6.283185) % 6.283185 - Math.PI;
function camera(dt) {
  const s = G.state, p = player, rp = p.rider.root.position; let fov = 68, roll = 0; cam.up.set(0, 1, 0);
  if (s === 'title') { // 頂上でゆっくり回る
    const a = U.uTime.value * 0.055 + 2.55, w = innerWidth > 820 ? 1 : 0;
    a1.set(rp.x + Math.sin(a) * 9.5, 0, rp.z + 0.5 + Math.cos(a) * 9.5); a1.y = Math.max(rp.y + 1.5 + 0.5 * Math.sin(a * 0.7), C.height(a1.x, a1.z) + 1.0); cam.position.copy(a1);
    a2.set(rp.x, rp.y + 1.75, rp.z); a3.subVectors(a2, a1).normalize(); a2.x += a3.z * 2.9 * w; a2.z -= a3.x * 2.9 * w; cam.lookAt(a2); fov = 56;
  } else if (s === 'intro') { // 空撮
    G.intro += upright() ? 0 : dt; const k = clamp(G.intro / 7.2, 0, 1); if (k >= 1) { endIntro(); camera(dt); return; }
    if (k < 0.62) {
      const e = k / 0.62, m = smooth(0, 1, e), t = lerp(1250, 60, m); a1.set(C.cx(t) + lerp(210, 38, e), C.cy(t) + lerp(330, 34, m), -t - 60); a1.y = Math.max(a1.y, C.height(a1.x, a1.z) + 14);
      a2.set(C.cx(-10), C.cy(-10) + lerp(-160, 3, m), 10); fov = 62; roll = lerp(0.22, 0, e);
    } else { const e = (k - 0.62) / 0.38, x = lerp(-10, 9, e); a1.set(rp.x + x, rp.y + 1.05, rp.z - 5.2 - e * 1.4); a2.set(rp.x + x * 0.35, rp.y + 1.35, rp.z + 2); fov = 48; }
    cam.position.copy(a1); cam.lookAt(a2);
  } else if (G.finished && (G.endT > 0.7 || s === 'finish')) { // ゴール後に回り込む
    const a = 0.5 + G.endT * 0.16, d = 6.4; a1.set(rp.x + Math.sin(a) * d, rp.y + 1.7, rp.z - Math.cos(a) * d); a1.y = Math.max(a1.y, C.ground(a1.x, a1.z) + 0.8);
    if (s === 'finish') G.endT += dt; if (!camI.end) { camI.end = true; camI.pos.copy(cam.position); camI.look.copy(rp); } camI.pos.lerp(a1, 1 - Math.exp(-2.4 * dt)); cam.position.copy(camI.pos);
    a2.set(rp.x, rp.y + 1.35, rp.z); camI.look.lerp(a2, 1 - Math.exp(-6 * dt)); cam.lookAt(camI.look); fov = 58;
  } else {
    camI.end = false; const v = p.speed, vk = clamp(v / 40, 0, 1.15), hy = p.crash ? camI.yaw : v > 3 ? Math.atan2(p.vel.x, -p.vel.z) : p.yaw, dy = wrap(hy - camI.yaw);
    camI.yaw += camI.snap ? dy : dy * (1 - Math.exp(-(p.air ? 2.5 : 6.5) * dt)); const sx = Math.sin(camI.yaw), sz = -Math.cos(camI.yaw);
    if (camI.snap) camI.sl = p.pitch; else if (!p.air) camI.sl = damp(camI.sl, p.pitch, 4, dt); const sl = Math.tan(clamp(camI.sl, -0.95, 0.4)); camI.kick = damp(camI.kick, 0, 5, dt);
    if (G.camMode === 2 && !p.crash) { // 選手の目線
      // 自転車に固定した目の位置から、少し下を見る（ハンドルと手が映る）
      p.rider.root.updateMatrixWorld(); a1.set(0, 1.50 - p.comp * 0.06, -0.06); p.rider.root.localToWorld(a1); if (!p.air) a1.y = Math.max(a1.y, C.ground(a1.x, a1.z) + 1.0);
      a2.set(Math.sin(p.yaw), Math.tan(clamp(p.pitch, -0.9, 0.6)) - 0.40, -Math.cos(p.yaw)).normalize(); const n = U.uTime.value * 15, sh = vk * 0.010 + camI.kick * 0.05; a1.x += noise2(n, 1) * sh; a1.y += noise2(n, 9) * sh; cam.position.copy(a1); camI.pos.copy(a1);
      a1.addScaledVector(a2, 10); cam.lookAt(a1); roll = -p.lean * 0.5; fov = 90 + vk * 12;
    } else { // 追いかける
      const near = G.camMode === 1, D = near ? 2.5 : 3.35 + vk * 0.65, H = near ? 1.4 : 1.72, ah = 7; a1.set(rp.x - sx * D, rp.y + H - sl * D * 0.93, rp.z - sz * D);
      camI.oy = camI.snap ? a1.y : clamp(damp(camI.oy, a1.y, p.air ? 7 : 15, dt), a1.y - 1.1, a1.y + 1.1); if (C.inAlley(-a1.z) || C.inAlley(p.t)) { const ct = -a1.z, m = C.hw(ct) - 0.05, q = clamp(C.toU(a1.x, a1.z), -m, m); a1.x = C.toX(ct, q);
        // 曲がり角の壁が選手を隠す時は、見通せる所まで横へ寄せる
        let lo = 0, hi = 0; for (const e of [-0.42, 0, 0.42]) { const pt = -rp.z, pw = C.hw(pt) + 0.05, px = C.toX(pt, clamp(C.toU(rp.x, rp.z) + e, -pw, pw)); for (let k = 0.2; k < 1; k += 0.1) { const t = -lerp(rp.z, a1.z, k); if (!C.inAlley(t)) continue; const w = C.hw(t) + 0.05, x = lerp(px, a1.x, k); lo = Math.max(lo, (C.toX(t, -w) - x) / k); hi = Math.min(hi, (C.toX(t, w) - x) / k); } }
        const sf = lo > -hi ? lo : hi;
        camI.sh = camI.snap ? sf : damp(camI.sh, sf, 14, dt); a1.x = C.toX(ct, clamp(C.toU(a1.x + camI.sh, a1.z), -m, m)); } else camI.sh = 0; camI.pos.set(a1.x, Math.max(camI.oy, C.ground(a1.x, a1.z) + 0.55), a1.z);
      const n = U.uTime.value * 13, sh = vk * vk * 0.045 * (p.air ? 0.25 : 1) + camI.kick * 0.22; cam.position.set(camI.pos.x + noise2(n, 1) * sh, camI.pos.y + noise2(n, 9) * sh - camI.kick * 0.12, camI.pos.z + noise2(n, 5) * sh);
      a2.set(rp.x + sx * ah, rp.y + (near ? 1.35 : 1.25) + sl * ah * 0.86, rp.z + sz * ah); cam.lookAt(a2); roll = -p.lean * 0.20; fov = (near ? 74 : 67) + smooth(0.15, 1.1, vk) * 27 + (G.boosting ? 6 : 0);
    }
    camI.snap = false;
  }
  camI.fov = s === 'race' ? damp(camI.fov, fov, 4, dt) : fov; const F = cam.aspect < 1 ? Math.min(100, camI.fov * 1.28) : camI.fov;
  if (Math.abs(cam.fov - F) > 0.01) { cam.fov = F; cam.updateProjectionMatrix(); }
  cam.rotateZ(roll); cam.updateMatrixWorld(); camVel.subVectors(cam.position, lastCam).divideScalar(Math.max(dt, 1e-3)); lastCam.copy(cam.position);
}
const sR = V(), sU = V();
function shadows() { // 影の範囲をカメラの前へ動かす
  const ti = G.state === 'title'; cam.getWorldDirection(a1); a1.y = 0; a1.normalize(); a2.copy(ti ? player.rider.root.position : cam.position).addScaledVector(a1, ti ? 0 : 74); if (!ti) a2.y = C.ground(a2.x, a2.z);
  const tx = (SH * 2) / Q.shadow; sR.set(SUN.z, 0, -SUN.x).normalize(); sU.crossVectors(SUN, sR); const x = Math.round(a2.dot(sR) / tx) * tx, y = Math.round(a2.dot(sU) / tx) * tx, z = a2.dot(SUN);
  a2.set(0, 0, 0).addScaledVector(sR, x).addScaledVector(sU, y).addScaledVector(SUN, z); sun.target.position.copy(a2); sun.position.copy(a2).addScaledVector(SUN, 340);
}

// ---------------- 画面表示 ----------------
let prof, hudT = 0;
function drawProfile() {
  const c = $('prof'), w = 720, h = 150, b = document.createElement('canvas'), y = b.getContext('2d'); c.width = b.width = w; c.height = b.height = h;
  prof = { w, h, b, X: (t) => 14 + (clamp(t, 0, C.FINISH) / C.FINISH) * (w - 28), Y: (t) => 16 + ((3842 - C.cy(clamp(t, 0, C.FINISH))) / 2430) * (h - 40) };
  const line = () => { for (let t = 0; t <= C.FINISH; t += 30) y.lineTo(prof.X(t), prof.Y(t)); };
  y.beginPath(); y.moveTo(prof.X(0), h - 4); line(); y.lineTo(prof.X(C.FINISH), h - 4); y.closePath(); const g = y.createLinearGradient(0, 0, w, 0);
  [[0, 'rgba(255,255,255,.60)'], [0.55, 'rgba(190,220,245,.45)'], [0.8, 'rgba(90,150,90,.45)'], [1, 'rgba(90,150,70,.5)']].forEach((s) => g.addColorStop(...s)); y.fillStyle = g; y.fill();
  y.strokeStyle = '#fff'; y.lineWidth = 3; y.beginPath(); line(); y.stroke(); y.fillStyle = 'rgba(255,255,255,.75)'; for (const [t] of CPS) y.fillRect(prof.X(t) - 1, prof.Y(t), 2, h - 4 - prof.Y(t));
}
const set = (id, v) => { const e = $(id); if (e._v !== v) { e._v = v; e.textContent = v; } };
function hud(dt) {
  const p = player; set('spd', String(Math.round(p.speed * 3.6))); $('pow').style.transform = 'scaleX(' + G.pow.toFixed(3) + ')'; $('pw').classList.toggle('on', G.boosting); set('time', fmt(G.time));
  if ((hudT -= dt) > 0) return; hudT = 0.12;
  set('rank', String(G.rank)); set('alt', Math.round(p.pos.y).toLocaleString('en-US')); set('left', (Math.max(0, C.TOTAL_PATH - C.sample('ds', clamp(p.t, 0, C.FINISH))) / 1000).toFixed(1)); $('draft').classList.toggle('on', G.draft);
  const x = $('prof').getContext('2d'); x.clearRect(0, 0, prof.w, prof.h); x.drawImage(prof.b, 0, 0); const dot = (t, r) => { x.beginPath(); x.arc(prof.X(t), prof.Y(t), r, 0, 7); x.fill(); };
  for (const r of rivals) { x.fillStyle = r.info.jacket; dot(r.t, 5); } x.fillStyle = '#fff'; dot(p.t, 12); x.fillStyle = G.myC || '#ff4a12'; dot(p.t, 9);
  const L = [...rivals.map((r) => ({ n: r.info.name, c: r.info.jacket, t: r.t, s: r.done ? 1e5 - r.done : r.t, d: r.done })), { n: 'あなた', c: G.myC || '#ff4a12', t: p.t, s: G.finished ? 1e5 - G.fin : p.t, me: 1 }].sort((a, b) => b.s - a.s), me = L.findIndex((q) => q.me);
  const show = L.map((q, i) => [q, i]).filter(([, i]) => i < 3 || Math.abs(i - me) <= 1).slice(0, 6), e = $('list');
  while (e.children.length < show.length) { const l = document.createElement('li'); l.append(document.createElement('span'), document.createElement('span'), document.createElement('span')); e.append(l); }
  while (e.children.length > show.length) e.lastChild.remove();
  show.forEach(([q, i], k) => { const l = e.children[k], gp = (q.t - p.t) / Math.max(12, p.speed); l.className = q.me ? 'me' : ''; l.style.setProperty('--c', q.c); l.children[0].textContent = i + 1; l.children[1].textContent = q.n; l.children[2].textContent = q.me ? '' : q.d ? 'ゴール' : (gp > 0 ? '−' : '+') + Math.abs(gp).toFixed(1); });
}

// ---------------- 1コマ ----------------
const H = 1 / 120, side = V(), hc = V(); let acc = 0;
function sim(dt) {
  const p = player; readInput();
  if (G.state === 'count') { G.count = G.net ? 0.6 - net.clock() : G.count - dt; const c = Math.ceil(G.count - 0.6); if (c !== G.lastC) { G.lastC = c; if (c > 0) { snd.beep(false); say(String(c), '', 'num', 900); } else { snd.beep(true); snd.roar = 1; say('GO!', '', 'num go', 1000); G.state = 'race'; G.go = true; } } }
  if (G.state === 'race' || G.state === 'finish') G.clock = G.net ? net.clock() : G.clock + dt; if (G.state === 'race') { if (G.finished) G.endT += dt; else G.time = G.net ? G.clock : G.time + dt; }
  G.lead = null; if (G.net) { G.lead = p.t; for (const r of rivals) if (r.human && !r.auto) G.lead = Math.max(G.lead, r.t); net.tick(); }
  G.boosting = I.boost && G.pow > 0 && G.go && !G.finished && !p.crash && !p.air; if (G.boosting) G.power(-dt * 0.30); else if (G.go && !p.crash) G.power(dt * 0.012);
  G.draft = false; for (const r of rivals) { const d = r.t - p.t; if (d > 1.5 && d < 13 && Math.abs(r.u - C.toU(p.pos.x, p.pos.z)) < 1.5) G.draft = G.go && !G.finished; } if (G.draft) G.power(dt * 0.05);
  acc += dt; let n = 0; while (acc >= H && n < 14) { p.step(H, I, G); for (const r of rivals) r.step(H, G, rivals, p); collide(); acc -= H; n++; } if (n >= 14) acc = 0;
  if (G.state === 'race' && !G.finished) {
    G.maxV = Math.max(G.maxV, p.speed); G.rank = 1 + rivals.filter((r) => r.done || r.t > p.t).length; const cp = CPS[G.cpI];
    if (cp && p.t >= cp[0]) { G.cpI++; snd.cp(); snd.roar = 0.7; const gp = (Math.max(...rivals.map((r) => r.t)) - p.t) / Math.max(15, p.speed); say(cp[1] + ' 通過　' + fmt(G.time), gp > 0 ? '先頭と ' + gp.toFixed(1) + '秒差　' + G.rank + '位' : '先頭　2位と ' + Math.abs(gp).toFixed(1) + '秒差', '', 2200); }
    const jk = C.KICKERS[G.kI]; if (jk && p.t > jk.t - Math.max(42, p.speed * 2.6)) { if (p.t < jk.t - 12) say('ジャンプ台　' + jk.n, G.kI < 3 ? (touch ? '飛んだら「ブレーキ」長押しで宙返り' : '飛んだら ↓ 長押しで宙返り、Space でスーパーマン') : '', 'thin', 1500); G.kI++; }
    if (p.t >= C.FINISH) finish();
  }
  if (G.finished && G.state === 'race' && G.endT > 5.2) showResult();
  // 雪煙とタイヤ跡
  if (!p.air && !p.crash && p.speed > 3) {
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw), sl = clamp(Math.abs(p.slip) / 5, 0, 1) + (p.drift ? 0.8 : 0) + (p.deep || 0) * 0.8, e = (p.slip || p.steer) > 0 ? 1 : -1; hc.set(p.pos.x - s * 0.45, p.pos.y, p.pos.z + c * 0.45); side.set(c * e, 0, s * e);
    const k = (p.speed / 24) * (0.9 + sl * 5) * dt * 60; fx.spray(hc, p.vel, Math.floor(k * (p.t > 5140 ? 0.10 : p.t > 3870 ? 0.6 : 1) + Math.random()), 0.7 + sl * 3.8, side, p.dirt || 0); fx.track(hc, (0.34 + sl * 0.25) * (1 - (p.dirt || 0) * 0.4));
  } else fx.track(p.pos, 0);
  for (const r of rivals) if (!r.air && r.v > 6 && r.pos.distanceToSquared(cam.position) < 4200) {
    const th = C.th(r.t), lt = clamp(Math.abs(r.lean) * 1.4, 0, 1); hc.set(r.pos.x - Math.sin(th) * 0.5, r.pos.y, r.pos.z + Math.cos(th) * 0.5); side.set(Math.cos(th), 0, Math.sin(th)).multiplyScalar(-Math.sign(r.lean)); a3.set(Math.sin(th), 0, -Math.cos(th)).multiplyScalar(r.v);
    if (Math.random() < (0.55 + lt) * (r.t > 5140 ? 0.12 : 1)) fx.spray(hc, a3, 1 + Math.round(lt * 2), 0.7 + lt * 2.4, side, r.t > 3850 ? 1 : 0);
  }
}
function collide() {
  const p = player; if (!G.go || p.crash) return;
  for (const r of rivals) {
    if (r.crash) continue; const dx = p.pos.x - r.pos.x, dz = p.pos.z - r.pos.z, d2 = dx * dx + dz * dz; if (d2 > 0.72 || Math.abs(p.pos.y - r.pos.y) > 1.1) continue;
    const c = Math.cos(C.th(p.t)), s = Math.sin(C.th(p.t)), l = dx * c + dz * s >= 0 ? 1 : -1, k = (0.85 - Math.sqrt(d2)) * 0.18; p.pos.x += c * l * k; p.pos.z += s * l * k; p.vel.x += c * l * 0.5; p.vel.z += s * l * 0.5; r.uv -= l * 1.2;
    if (U.uTime.value - (r.bump || -9) > 0.5) { r.bump = U.uTime.value; snd.net(); camI.kick = 0.25; }
  }
}
function frame(dt, quiet) {
  const run = G.state !== 'pause', p = player; if (run) { U.uTime.value += dt; sim(dt); }
  const al = clamp(acc / H, 0, 1); if (run) { p.pose(al, dt); for (const r of rivals) { const d = r.pos.distanceTo(cam.position); r.rider.root.visible = d < 900 && (d > 2.1 || G.state === 'title' || G.finished); r.pose(al, dt, d < 260); } }
  camera(run ? dt : 1e-3); p.rider.head.visible = p.rider.bib.visible = !(G.camMode === 2 && ['race', 'count', 'pause'].includes(G.state) && !p.crash && !G.finished); p.rider.fp.value = p.rider.head.visible ? 0 : 1;
  U.uPlayer.value.copy(p.rider.root.position).y += 1; sky.position.copy(cam.position); shadows(); nature.update(cam.position); crowd.update(cam.position, dt, p.pos);
  const tun = p.t > C.TUNNEL[0] && p.t < C.TUNNEL[1], alt = cam.position.y; if (run) fx.update(dt, cam.position, camVel, tun ? 0 : lerp(0.12, 1, smooth(2130, 2500, alt)) * (0.55 + 0.45 * smooth(3000, 3700, alt)));
  pipe.speed = damp(pipe.speed, G.state === 'race' ? smooth(16, 44, p.speed) : 0, 4, dt); renderer.info.reset(); pipe.render(scene, cam, dt); if (quiet) return;
  if (['race', 'count'].includes(G.state)) hud(dt); if (G.net) net.names(cam); if (G.net && G.state === 'finish' && (G.refT = (G.refT || 0) + dt) > 1) { G.refT = 0; showResult(); }
  if (run) snd.update(dt, { v: G.state === 'race' ? p.speed : 0, air: p.air || p.crash > 0, deep: p.deep || 0, dirt: p.dirt || 0, skid: (p.drift ? 0.7 : 0) + Math.abs(p.slip || 0) * 0.08, crowd: crowd.near, heli: clamp(1 - cam.position.distanceTo(crowd.heli.position) / 160, 0, 1), tunnel: tun, quiet: G.state !== 'race', music: ['race', 'count', 'intro'].includes(G.state), level: G.rank < 4 ? 1 : 0.5 });
}
let last = 0, fA = 16, fN = 0;
function loop(now) {
  requestAnimationFrame(loop); const ms = now - last; last = now; frame(clamp(ms / 1000, 0.001, 0.05)); if (document.hidden || ms > 250) return;
  fA = fA * 0.96 + ms * 0.04; if (++fN < 90) return; // 重い時は解像度を下げる
  if (fA > 21.5 && scale > 0.5) { scale *= 0.86; resize(); fN = 0; } else if (fA < 12 && scale < 1) { scale = Math.min(1, scale * 1.08); resize(); fN = 30; }
}
addEventListener('resize', () => { if (fx) resize(); if (upright()) pause(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(true); snd.ctx?.suspend(); } else if (G.state !== 'pause') snd.ctx?.resume(); });
addEventListener('pointerdown', () => { if (snd.ctx && snd.ctx.state !== 'running' && G.state !== 'pause') snd.ctx.resume(); }); // 電話などで止まった音を戻す
setupApp(() => ['intro', 'count', 'race', 'pause', 'finish'].includes(G.state));
window.__g = { get net() { return net; }, G, C, U, THREE, cam, scene, renderer, pipe, rivals, sun, frame, begin, endIntro, showResult, quick, camI, get player() { return player; }, get crowd() { return crowd; }, get fx() { return fx; }, stat: () => ({ fA, scale, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }) };
load().catch((e) => { console.error(e); $('ltext').textContent = '読み込みに失敗しました。通信を確かめて、ページを開き直してください。'; });
