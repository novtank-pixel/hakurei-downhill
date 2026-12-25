// 電波が無くても遊べるように、一式をスマホの中に控える係。中身を直したら VER の数字を上げる
const VER = 3, NAME = 'hakurei-' + VER, FONT = 'hakurei-font';
const T = 'https://cdn.jsdelivr.net/npm/three@0.180.0/';
const OWN = ['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png', ...['app', 'audio', 'common', 'course', 'crowd', 'fx', 'main', 'nature', 'net', 'noise', 'online', 'race', 'render', 'rider', 'terrain', 'town'].map((n) => 'js/' + n + '.js')];
const LIB = [T + 'build/three.module.js', T + 'build/three.core.js', T + 'examples/jsm/utils/BufferGeometryUtils.js'];
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await caches.open(NAME); await c.addAll([...OWN.map((u) => new Request(u, { cache: 'reload' })), ...LIB]); await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (/^hakurei-\d+$/.test(k) && k !== NAME) await caches.delete(k); // 同じ番地のほかのゲームの控えには触らない
  await self.clients.claim();
})()));
self.addEventListener('message', (e) => { const l = e.data && e.data.keep; if (l) e.waitUntil(caches.open(FONT).then((c) => Promise.all(l.map(async (u) => { try { if (/^https:\/\/fonts\./.test(u) && !(await c.match(u))) await c.add(u); } catch { /* 次の機会に */ } })))); });
self.addEventListener('fetch', (e) => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET') return;
  if (/^fonts\./.test(u.hostname)) { e.respondWith((async () => { const c = await caches.open(FONT), m = await c.match(q.url); if (m) return m; const r = await fetch(q); if (r.ok) c.put(q.url, r.clone()); return r; })()); return; }
  if (u.origin !== location.origin && !u.href.startsWith(T)) return;
  e.respondWith((async () => { const c = await caches.open(NAME); return (await c.match(q.mode === 'navigate' ? './' : q.url)) || fetch(q); })());
});
