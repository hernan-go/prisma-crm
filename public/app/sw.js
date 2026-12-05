/* global self */
// Only public, digest-pinned icons can enter this cache. All other requests bypass it.
const cacheName = 'oberon:portal:icons';
const icons = new Map(
  [
    ['/branding/icon-192.png', '85df2d349cbe91c7fac101e13353cb6ae050ae6d24f4e95bce30b7b5583f6dab'],
    ['/branding/icon-512.png', '7f359e625323748250824b6fe73499f4877d203d1ef6da48979216b7e552cf3e'],
  ].map(([path, digest]) => [self.location.origin + path + '?v=' + digest, digest]),
);

async function icon(url, digest) {
  const cache = await self.caches.open(cacheName);
  const hit = await cache.match(url);
  if (hit) return hit;
  const bytes = digest.match(/../g).map((pair) => parseInt(pair, 16));
  const response = await self.fetch(url, {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    integrity: 'sha256-' + self.btoa(String.fromCharCode(...bytes)),
  });
  if (response.status !== 200 || response.headers.get('content-type') !== 'image/png')
    return self.Response.error();
  const image = new self.Response(await response.blob(), {
    headers: { 'Content-Type': 'image/png' },
  });
  await cache.put(url, image.clone());
  return image;
}

self.addEventListener('fetch', (event) => {
  const { method, url, destination } = event.request;
  const digest = icons.get(url);
  if (method === 'GET' && destination === 'image' && digest) event.respondWith(icon(url, digest));
});
self.addEventListener('message', (event) => {
  if (event.data !== 'activate' || !self.navigator.locks) return;
  // The sender can close after posting. Keep a worker-owned barrier until activation
  // finishes. Never wait for a page holding a shared lease or request its outer lock.
  event.waitUntil(
    self.navigator.locks.request(
      'oberon:portal:activation',
      { ifAvailable: true },
      async (lock) => {
        const target = self.registration.waiting;
        if (!lock || !target) return;
        let complete;
        const terminal = new Promise((resolve) => {
          complete = resolve;
        });
        const changed = () => {
          if (target.state === 'activated' || target.state === 'redundant') complete();
        };
        target.addEventListener('statechange', changed);
        try {
          await self.skipWaiting();
          changed();
          await terminal;
        } finally {
          target.removeEventListener('statechange', changed);
        }
      },
    ),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await self.caches.open(cacheName);
      for (const key of await cache.keys()) if (!icons.has(key.url)) await cache.delete(key);
      await self.clients.claim();
    })(),
  );
});
