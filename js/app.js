// スマホのアプリらしくする係：全画面・横向き・画面を消さない・ホーム画面への追加・電波が無い時の控え
const $ = (i) => document.getElementById(i), ua = navigator.userAgent;
export const touch = matchMedia('(pointer:coarse)').matches;
const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const home = /\.github\.io$|^localhost$|^127\.0\.0\.1$/.test(location.hostname); // 自分の置き場で開いた時だけ
const installed = () => ['fullscreen', 'standalone'].some((m) => matchMedia('(display-mode:' + m + ')').matches && !document.fullscreenElement) || navigator.standalone === true;

// LINEの中の画面ではホーム画面に追加できないので、いつものブラウザで開き直す
if (home && / Line\//.test(ua) && !/openExternalBrowser/.test(location.search)) location.replace(location.pathname + '?openExternalBrowser=1' + location.hash);

export const upright = () => touch && innerHeight > innerWidth * 1.25; // 縦に持っている

let lock = null;
async function awake() { try { if (!lock && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch { /* 無い機種 */ } }
export async function playMode() { // スタートを押した時に呼ぶ
  if (!touch) return; awake();
  try { if (!installed() && !document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); } catch { /* iPhoneは不可 */ }
  try { await screen.orientation.lock('landscape'); } catch { /* 手で横にしてもらう */ }
}
export function setupApp(busy) {
  if (!document.documentElement.requestFullscreen || installed()) $('full').hidden = true;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && busy()) awake(); });
  if (!home) return;
  let ask = null; const btn = $('inst'), how = $('how'), show = () => { btn.hidden = installed() || !touch; };
  show(); addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; show(); }); addEventListener('appinstalled', () => { btn.hidden = true; how.hidden = true; });
  btn.onclick = async () => {
    if (ask) { const a = ask; ask = null; a.prompt(); await a.userChoice.catch(() => {}); return; }
    $(ios ? 'howI' : 'howA').hidden = false; how.hidden = false; $('howX').focus();
  };
  $('howX').onclick = () => { how.hidden = true; };
  if (!('serviceWorker' in navigator) || (!/github\.io$/.test(location.hostname) && !/[?&]sw/.test(location.search))) return; // 手元で直している間は控えない
  const had = !!navigator.serviceWorker.controller; let once = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !once && !busy()) { once = true; location.reload(); } }); // 新しい版が届いた
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(() => navigator.serviceWorker.ready).then((r) => {
    r.active.postMessage({ keep: performance.getEntriesByType('resource').map((e) => e.name).filter((u) => /fonts\.(googleapis|gstatic)\.com/.test(u)) });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); });
  }).catch(() => {});
}
