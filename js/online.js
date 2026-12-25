// みんなで走る係：部屋・控え室・位置のやりとり。ほかの人は「ライバルの1人」として動かす（通信の部品は net.js）
import * as THREE from 'three';
import * as C from './course.js';
import { Link } from './net.js';
import { RIVALS } from './race.js';
import { clamp } from './noise.js';

const GAS = 'https://script.google.com/macros/s/AKfycbydI5kz65zIeh0NsNcD-XQcrNLDbUn9wQ1uHm9NKosDsTZLspyaE7i-RxrlHf4pDQhA0Q/exec', LOCAL = ['127.0.0.1', 'localhost'].includes(location.hostname), API = LOCAL ? '/api' : GAS, VER = 1, MAX = 7;
const $ = (i) => document.getElementById(i), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000, MINE = '#ff4a12';
const slotOf = (look) => (look === 0 ? 3 : look <= 3 ? look - 1 : look);          // 並ぶ場所。親が真ん中、ほかの人もいちばん前の列
const color = (look) => (look === 0 ? MINE : RIVALS[look - 1].jacket);

export function setupOnline(M) { // M = { G, rivals, player(), run(), lobby(), say, store }
  const G = M.G, L = { seats: [], racing: false, no: 0 }, V = new THREE.Vector3(); let view = '', my = null, sent = 0, heard = 0, tags = [];
  const link = new Link(API, 'hakurei', {
    msg: recv,
    join: (id) => { if (!link.host) return; const h = link.peers.get(id)?.hello || {}; if (!L.seats.some((s) => s.id === id)) { const look = [1, 2, 3, 4, 5, 6].find((k) => !L.seats.some((s) => s.look === k)); if (!look) return; L.seats.push({ id, name: clean(h.name), look }); } share(); },
    leave: (id) => { L.seats = L.seats.filter((s) => s.id !== id); const r = G.net && M.rivals.find((q) => q.id === id); if (r && r.ghost) auto(r); share(); },
    state: (s) => {
      const n = (t) => { $('net').textContent = t; $('net').hidden = !t; }; if (s === 'up') n(''); else if (s === 'slow' && !link.host) n('ゆっくり通信でつないでいます'); else if (s === 'down' && !link.host) n('つなぎ直しています');
      else if (s === 'full') quit('この部屋は満員です（7人まで）。'); else if ((s === 'lost' || s === 'gone') && !G.net) quit('部屋とのつながりが切れました。');
    },
  });
  const clean = (n) => String(n || 'ななし').slice(0, 8);
  const share = () => { if (!link.host) return; link.send(['L', { seats: L.seats, racing: L.racing, ver: VER }]); if (view === 'lobby') draw(); if (!$('result').hidden) M.refresh(); };

  // ---------- 画面 ----------
  function show(v) { view = v; $('room').hidden = !v; for (const k of ['ask', 'lobby']) $(k).hidden = v !== k; }
  function draw() {
    $('rNo').textContent = link.room; $('seats').replaceChildren(...L.seats.map((s) => { const l = el('li', s.id === link.id ? 'me' : ''); l.style.setProperty('--c', color(s.look)); l.append(el('span', '', s.name), el('i', '', s.id === link.id ? 'あなた' : s.id === '0' ? '親' : '')); return l; }));
    $('rGo').hidden = !link.host; $('rNote').textContent = link.host ? (L.seats.length < 2 ? 'ほかの人が入ると、ここに名前が出ます。' : L.seats.length + '人そろっています。全員入ったらスタート。') : L.racing ? 'いまレース中です。終わるまで少し待ってください。' : '親がスタートするのを待っています。';
  }
  function name() { const v = clean($('nm').value.trim() || ''); if (!$('nm').value.trim()) { $('aMsg').textContent = '名前を入れてください。'; $('nm').focus(); return ''; } M.store.set('name', v); return v; }
  let mode = 'new';
  function ask(m) { mode = m; $('nm').value = M.store.get('name', ''); $('codeW').hidden = m === 'new'; $('aGo').textContent = m === 'new' ? '部屋をつくる' : '部屋にはいる'; $('aMsg').textContent = ''; show('ask'); (m === 'join' && $('nm').value ? $('code') : $('nm')).focus(); }
  async function enter() {
    const n = name(); if (!n) return; const b = $('aGo'), code = $('code').value.trim(); if (mode === 'join' && !/^[1-9]\d{3}$/.test(code)) { $('aMsg').textContent = '4けたの番号を入れてください。'; return; } b.disabled = true; $('aMsg').textContent = 'つないでいます…';
    try { if (mode === 'new') { await link.create(); L.seats = [{ id: '0', name: n, look: 0 }]; L.racing = false; show('lobby'); draw(); } else { L.seats = []; await link.join(code, { name: n }); $('aMsg').textContent = '部屋に入りました。'; } } catch (e) { if (e.message !== 'stop') $('aMsg').textContent = mode === 'new' ? '部屋をつくれませんでした。電波のよい所で、もう一度押してください。' : e.message === 'nohost' ? '部屋をつくった人とつながりませんでした。番号と、相手の画面が開いているかを確かめてください。' : 'その番号の部屋が見つかりません。'; } b.disabled = false;
  }
  function quit(t) { link.close(); $('net').hidden = true; if (G.net) { undress(); G.net = null; M.title(); } if (t) { ask('join'); $('aMsg').textContent = t; } else show(''); }
  $('mk').onclick = () => ask('new'); $('jn').onclick = () => ask('join'); $('aBack').onclick = () => { link.close(); show(''); }; $('aGo').onclick = enter; for (const k of ['nm', 'code']) $(k).addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') enter(); });
  $('rOut').onclick = () => quit(); $('rGo').onclick = () => start();
  $('rShare').onclick = async () => { const url = location.origin + location.pathname + '#r=' + link.room, text = '白嶺ダウンヒルで一緒に走ろう。部屋の番号は ' + link.room; try { if (navigator.share) { await navigator.share({ text, url }); return; } } catch (e) { if (e.name === 'AbortError') return; } try { await navigator.clipboard.writeText(text + '\n' + url); $('rNote').textContent = 'さそいの文をコピーしました。'; } catch { $('rNote').textContent = '番号 ' + link.room + ' を伝えてください。'; } };
  if (!API) $('multi').hidden = true;

  // ---------- レースの始まりと終わり ----------
  function start() { if (!link.host) return; L.racing = true; share(); const o = { people: L.seats.map((s) => ({ ...s })), at: link.clock() + 6500, no: ++L.no }; link.send(['GO', o]); begin(o); }
  function undress() { if (!my || !my.look) return; const r = M.rivals[my.look - 1], p = M.player(); [r.rider, p.rider] = [p.rider, r.rider]; for (const q of [r.rider, p.rider]) { q.head.visible = q.bib.visible = true; q.fp.value = 0; } my = null; }
  function begin(o) {
    undress(); my = o.people.find((s) => s.id === link.id) || null; if (!my) return; const p = M.player();
    M.rivals.forEach((r, i) => { r.id = 'c' + i; r.ghost = !link.host; r.human = false; r.slot = undefined; r.n = null; r.info = RIVALS[i]; });
    if (my.look) { const r = M.rivals[my.look - 1]; [r.rider, p.rider] = [p.rider, r.rider]; for (const q of [r.rider, p.rider]) { q.head.visible = q.bib.visible = true; q.fp.value = 0; } }
    for (const s of o.people) if (s !== my) { const r = M.rivals[(s.look || my.look) - 1]; Object.assign(r, { id: s.id, ghost: true, human: true, slot: slotOf(s.look), info: { ...RIVALS[(s.look || my.look) - 1], name: s.name, jacket: color(s.look) } }); }
    const k = slotOf(my.look); G.grid = [-5 - Math.floor(k / 6) * 3.2 - k * 0.001, ((k % 6) - 2.5) * 3.1 + (k > 5 ? 1.2 : 0)]; G.myC = color(my.look); G.net = { at: o.at, no: o.no, alone: false }; sent = heard = 0; link.busy = true; show(''); $('tags').replaceChildren(); tags = M.rivals.filter((r) => r.human).map((r) => { const e = el('b', '', r.info.name); e.style.setProperty('--c', r.info.jacket); $('tags').append(e); return [r, e]; }); M.run();
  }
  function lobby() { undress(); G.net = null; G.grid = null; G.myC = null; M.rivals.forEach((r, i) => { r.ghost = r.human = false; r.slot = undefined; r.info = RIVALS[i]; }); $('tags').replaceChildren(); link.busy = false; M.title(); if (link.live) { if (link.host) { L.racing = false; link.send(['BACK']); share(); } else link.again(); show('lobby'); draw(); } }
  const auto = (r) => { r.ghost = false; r.n = null; r.auto = true; r.delay = 0; };

  // ---------- 位置のやりとり ----------
  const now = () => (link.live && !G.net.alone ? link.clock() : performance.now() + G.net.off) - G.net.at;
  function pack() {
    const p = M.player(), v = p.vel, th = C.th(p.t), c = r3(G.clock), no = G.net.no, l = [[link.id, no, c, r2(p.t), r2(C.toU(p.pos.x, p.pos.z)), r2(p.speed), r2(-v.z), r2(v.x * Math.cos(th) + v.z * Math.sin(th)), r2(p.pos.y), r2(v.y), (p.air ? 1 : 0) | (p.crash ? 2 : 0), r2(p.lean), r2(p.flip), r2(p.whip), r2(p.superm)]];
    if (link.host) for (const r of M.rivals) if (!r.ghost) l.push([r.id, no, c, r2(r.t), r2(r.u), r2(r.v), r2(r.rt || 0), r2(r.uv), r2(r.y), r2(r.vy), (r.air ? 1 : 0) | (r.crash ? 2 : 0) | (r.trick ? 4 : 0), r2(r.lean), 0, 0, 0]); else if (r.fresh) { r.fresh = false; l.push(r.raw); }
    return l;
  }
  function recv(from, m) {
    const k = m[0]; if (k === 'L' && !link.host) { Object.assign(L, m[1]); if (!G.net) { show('lobby'); draw(); if (m[1].ver !== VER) $('rNote').textContent = 'ゲームが新しくなっています。全員、画面を開き直してください。'; } return; } if (k === 'GO' && !link.host) { begin(m[1]); return; } if (k === 'BACK' && !link.host) { if (G.net) lobby(); return; } if (!G.net) return; if (from === '0' && k !== 'S') heard = performance.now();
    if (k === 'S') for (const a of m[1]) { const r = M.rivals.find((q) => q.id === a[0]); if (!r || a[1] !== G.net.no || (r.n && a[2] <= r.n.c)) continue; if (!r.ghost) { if (!r.human) continue; r.ghost = true; r.auto = false; } r.n = { c: a[2], t: a[3], u: a[4], v: a[5], rt: a[6], uv: a[7], y: a[8], vy: a[9], f: a[10], lean: a[11], flip: a[12], whip: a[13], sup: a[14] }; r.raw = a; r.fresh = true; r.seen = heard = performance.now(); }
    else if (k === 'F') { if (link.host) link.send(m, null, from); const r = M.rivals.find((q) => q.id === m[1]); if (r && m[3] === G.net.no) { if (!r.done && r.human) M.say(r.info.name + ' ゴール', M.fmt(m[2]), 'thin', 1600); r.done = m[2]; if (!$('result').hidden) M.refresh(); } }
  }
  return {
    link, get people() { return my; }, start, lobby, quit, begin,
    get host() { return link.host || !link.live; },
    // 毎コマ：時計を親に合わせる。戻り値＝合図からの秒
    clock() { return now() / 1000; },
    tick() {
      const t = performance.now(), N = G.net; if (!N.alone) N.off = link.clock() - t;
      if (!N.alone && t - sent > 48) { sent = t; link.cast(['S', pack()]); }
      if (link.host) { for (const r of M.rivals) { if (r.human && r.ghost && G.clock > 2 && !r.done && t - (r.seen || t) > (link.slowTo(r.id) ? 10000 : 4500)) auto(r); if (!r.ghost && r.done && !r.told) { r.told = true; link.send(['F', r.id, r3(r.done), N.no]); } } }
      else if (!N.alone && G.clock > 3 && heard && t - heard > (link.slowTo('0') ? 14000 : 6500)) { N.alone = true; for (const r of M.rivals) if (r.ghost) auto(r); $('net').textContent = '部屋とのつながりが切れました。このまま走れます'; $('net').hidden = false; }
    },
    goal(t) { if (!G.net.alone) link.send(['F', link.id, r3(t), G.net.no]); },
    running() { return M.rivals.filter((r) => r.human && !r.done && !r.auto).length; },
    names(cam) { for (const [r, e] of tags) { const d = r.pos.distanceTo(cam.position); V.copy(r.pos); V.y += 2.35; V.project(cam); const ok = G.net && d < 160 && V.z < 1 && Math.abs(V.x) < 1.05 && Math.abs(V.y) < 1.05; e.hidden = !ok; if (ok) e.style.transform = `translate(${((V.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px,${((-V.y * 0.5 + 0.5) * innerHeight).toFixed(1)}px) translate(-50%,-100%)`; } },
    invited() { const h = (location.hash + location.search).match(/[#&?]r=([1-9]\d{3})/); if (!h || !API) return; history.replaceState(null, '', location.pathname + location.search.replace(/[?&]r=\d+/, '')); ask('join'); $('code').value = h[1]; if ($('nm').value) enter(); else $('aMsg').textContent = '名前を入れて「部屋にはいる」を押してください。'; },
  };
}
