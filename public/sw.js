// Keeps opened pages and downloaded editions readable offline, shows notifications, and receives shared PDFs.
const PAGES = 'nuspaper-v3', OFFLINE = 'nuspaper-offline', SHARED = 'nuspaper-shared';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => ![PAGES, OFFLINE, SHARED].includes(x)).map((x) => caches.delete(x)))).then(() => self.clients.claim())));

const saved = async (r, any) => {
  for (const name of [PAGES, OFFLINE]) { const hit = await (await caches.open(name)).match(r, { ignoreVary: true }); if (hit) return hit; }
  if (any) for (const name of [PAGES, OFFLINE]) { const hit = await (await caches.open(name)).match(r, { ignoreVary: true, ignoreSearch: true }); if (hit) return hit; }
};
const page = (title, text) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><body style="font:17px/1.5 system-ui;max-width:32rem;margin:18vh auto;padding:0 24px"><h1>${title}</h1><p>${text}</p><p><a href="/">Go to the front page</a></p>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method === 'POST' && u.origin === location.origin && u.pathname === '/share') {
    e.respondWith((async () => {
      try {
        const file = (await r.formData()).get('pdf');
        if (file && file.size) { const c = await caches.open(SHARED); await c.put('/shared.pdf', new Response(file, { headers: { 'Content-Type': 'application/pdf', 'X-Name': encodeURIComponent(file.name || 'paper.pdf') } })); return Response.redirect('/?shared=1', 303); }
      } catch { /* fall through */ }
      return Response.redirect('/', 303);
    })());
    return;
  }
  if (r.method !== 'GET') return;
  // Without a connection, photos come from the downloaded edition.
  if (r.destination === 'image' && !self.navigator.onLine) { e.respondWith(saved(r, false).then((hit) => hit || Response.error())); return; }
  if (u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/pdf/')) return;
  if (u.pathname === '/login') { if (!u.search) e.waitUntil(Promise.all([caches.delete(PAGES), caches.delete(OFFLINE)])); return; } // Signing out clears saved pages.
  const file = u.pathname.startsWith('/_next/static/') || /\.(png|webmanifest)$/.test(u.pathname);
  if (file) { e.respondWith(saved(r, false).then((hit) => hit || fetch(r).then((res) => { if (res.ok) { const c = res.clone(); caches.open(PAGES).then((x) => x.put(r, c)); } return res; }))); return; }
  if (r.mode !== 'navigate') return;
  e.respondWith(fetch(r).then((res) => {
    if (res.ok && !res.redirected) { const c = res.clone(); e.waitUntil(caches.open(PAGES).then(async (x) => { await x.put(r, c); const keys = (await x.keys()).filter((k) => !new URL(k.url).pathname.startsWith('/_next/')); for (const k of keys.slice(0, Math.max(0, keys.length - 60))) await x.delete(k); })); }
    return res;
  }).catch(async () => (await saved(r, u.pathname !== '/')) || page('You are offline', 'This page was not saved on this device. Use the download button on the front page before you lose the connection.')));
});

self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* empty message */ }
  e.waitUntil(self.registration.showNotification(m.title || 'Nuspaper', { body: m.body || '', icon: '/icon-192.png', badge: '/icon-192.png', tag: m.tag, data: { url: m.url || '/' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', location.origin);
  if (url.origin !== location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => { const c = list.find((x) => 'focus' in x); return c ? c.focus().then(() => c.navigate(url.href)) : self.clients.openWindow(url.href); }));
});
