/* LEARN FOREVER のサービスワーカー（⑤ネット無し・2026-11-28）
 * - アプリの本体（index.html・config.js・ts-fsrs・アイコン）は端末に取っておく。
 *   index.html と config.js は「ネットが先・だめなら取っておいた分」＝更新はつながったときにすぐ届く
 * - 字体（Google Fonts）は一度取れたら取っておいた分を使う
 * - 絵（Drive の縮小版）は一度見たものを取っておく（多くて 250 枚・古いものから捨てる）。
 *   アプリが「今日のカードの絵」を先に知らせてくるので、つながっているうちに取っておける
 * - GAS への送受信（POST）・音声はさわらない（記録はアプリが端末に持ち、つながったら送る） */
const VER = 'lf-v10';   // 本体・アイコンを変えたら上げる（端末に取っておいた古い分を入れ替えるため）
const SHELL = 'shell-' + VER, FONTS = 'fonts-v1', IMGS = 'imgs-v1';
const SHELL_FILES = ['./', './index.html', './config.js', './ts-fsrs-5.4.2.umd.js', './manifest.webmanifest',
  './icons/icon-192-v2.png', './icons/apple-touch-icon-v2.png', './icons/favicon-32-v2.png'];
const IMG_MAX = 250;   // 教養のカードも1枚ずつ絵が付くので 80→250（2026-12-23）

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(k => k.startsWith('shell-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function isImg(url) { return url.hostname === 'drive.google.com' && url.pathname === '/thumbnail'; }

async function trim(name, max) {
  const c = await caches.open(name), keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}

async function keepImg(urlStr) {
  const c = await caches.open(IMGS);
  if (await c.match(urlStr)) return;
  try {
    const r = await fetch(urlStr, { mode: 'no-cors' });
    if (r.type === 'opaque' || r.ok) { await c.put(urlStr, r); await trim(IMGS, IMG_MAX); }
  } catch (e) { /* つながっていなければ、次の機会に */ }
}

self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.type === 'prefetch' && Array.isArray(d.urls)) {
    e.waitUntil(d.urls.slice(0, 100).reduce((p, u) => p.then(() => keepImg(u)), Promise.resolve()));
  }
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 本体：同じ場所のファイル
  if (url.origin === self.location.origin) {
    const fresh = req.mode === 'navigate' || /\/(index\.html|config\.js)?$/.test(url.pathname);
    if (fresh) {
      e.respondWith(fetch(req).then(r => {
        if (r.ok) { const copy = r.clone(); caches.open(SHELL).then(c => c.put(req.mode === 'navigate' ? './index.html' : req, copy)); }
        return r;
      }).catch(() => caches.match(req.mode === 'navigate' ? './index.html' : req, { ignoreSearch: true })
        .then(m => m || caches.match('./index.html'))));
      return;
    }
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(m => m || fetch(req).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(SHELL).then(c => c.put(req, copy)); }
      return r;
    })));
    return;
  }

  // 字体
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(c => c.match(req).then(m => m || fetch(req).then(r => {
      if (r.ok || r.type === 'opaque') c.put(req, r.clone());
      return r;
    }))));
    return;
  }

  // 絵
  if (isImg(url)) {
    e.respondWith(caches.open(IMGS).then(c => c.match(req.url).then(m => m || fetch(req).then(r => {
      if (r.ok || r.type === 'opaque') { c.put(req.url, r.clone()).then(() => trim(IMGS, IMG_MAX)); }
      return r;
    }))));
  }
});
