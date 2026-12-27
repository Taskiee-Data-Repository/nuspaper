// Keeps pages you have opened readable offline. Always tries the network first.
const NAME = 'nuspaper-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== NAME).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (u.pathname === '/login') { e.waitUntil(caches.delete(NAME)); return; } // Signing out clears saved pages.
  const page = r.mode === 'navigate', file = u.pathname.startsWith('/_next/static/') || /\.(png|webmanifest)$/.test(u.pathname);
  if (file) { e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then((res) => { if (res.ok) { const c = res.clone(); caches.open(NAME).then((x) => x.put(r, c)); } return res; }))); return; }
  if (!page) return;
  e.respondWith(fetch(r).then((res) => {
    if (res.ok && !res.redirected) { const c = res.clone(); e.waitUntil(caches.open(NAME).then(async (x) => { await x.put(r, c); const keys = (await x.keys()).filter((k) => !new URL(k.url).pathname.startsWith('/_next/')); for (const k of keys.slice(0, Math.max(0, keys.length - 60))) await x.delete(k); })); }
    return res;
  }).catch(async () => (await caches.match(r)) || (await caches.match('/')) || new Response('<h1>You are offline</h1><p>Open Nuspaper once online to save pages.</p>', { headers: { 'Content-Type': 'text/html' } })));
});
