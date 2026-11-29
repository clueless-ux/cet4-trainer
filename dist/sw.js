/* 四级训练工作台 —— 极简 Service Worker
   策略：network-first。有网就取最新的（避免更新后看到旧版），断网才回缓存。
   只缓存本工作台范围内的 GET，翻译接口和版本检查走网络。 */
const CACHE = 'cet4-desk-v1';
const SCOPE = new URL(self.registration.scope);

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('cet4-desk-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.cache === 'no-store') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;

  const index = new URL('index.html', SCOPE);
  const appNavigation = req.mode === 'navigate' && (url.pathname === SCOPE.pathname || url.pathname === index.pathname);
  if (appNavigation) {
    index.search = url.search;
    index.searchParams.delete('v');
  }
  const key = appNavigation ? index.href : req;

  e.respondWith(
    fetch(req).then(res => {
      if (res.ok && res.type === 'basic' && res.status !== 206) {
        const cp = res.clone();
        e.waitUntil(caches.open(CACHE).then(c => c.put(key, cp)).catch(() => {}));
      }
      return res;
    }).catch(async () => {
      const cache = await caches.open(CACHE).catch(() => null);
      const hit = await cache?.match(key);
      return hit || (appNavigation && await cache?.match(req)) || Response.error();
    })
  );
});
