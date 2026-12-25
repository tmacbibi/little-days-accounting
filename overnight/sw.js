// 只管 overnight/ 這個資料夾。與記帳 App 同網域，所以只清理自己前綴的快取。
const P = 'overnight-', CACHE = P + 'v6';
const FILES = ['./', 'index.html', 'styles.css', 'core.js', 'app.js', 'holidays.json', 'rules.json', 'data/research.json', 'manifest.webmanifest', 'fonts/saira-500.woff2', 'fonts/saira-700.woff2', 'icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith(P) && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // 名單（GitHub）永遠走網路，不進快取
  e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
