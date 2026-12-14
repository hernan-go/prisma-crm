/* global self */
// Only public, digest-pinned icons can enter this cache. All other requests bypass it.
const cacheName = 'oberon:portal:icons';
const badgeDigest = '95361d4d8a12c6a1e02cf73354c3e594688fdc499da6a79e4f6a71a17d3474a7';
const badgeUrl = self.location.origin + '/branding/notification-badge.svg?v=' + badgeDigest;
const icons = new Map(
  [
    [
      '/branding/portal-icon-192.png',
      'b48fcc464d1ba8e17ac9246755864eb6ad2a2bf369a8f5738d854c0ff25eb8d0',
    ],
    [
      '/branding/portal-icon-512.png',
      '4c59602748abadbb8006ae066beb8484c7f3d2b17f4b4d437ab5c7d342348f33',
    ],
  ].map(([path, digest]) => [self.location.origin + path + '?v=' + digest, digest]),
);
icons.set(badgeUrl, badgeDigest);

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
  const mime = url === badgeUrl ? 'image/svg+xml' : 'image/png';
  if (response.status !== 200 || response.headers.get('content-type') !== mime)
    return self.Response.error();
  const image = new self.Response(await response.blob(), {
    headers: { 'Content-Type': mime },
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

// The destination is a constant. Showing or clicking a push never records an opening.
self.addEventListener('push', (event) => {
  const activity = event.data?.json()?.activity;
  if (typeof activity !== 'string' || !activity.trim()) return;
  event.waitUntil(
    self.registration.showNotification(activity, {
      body: 'Tenés un nuevo comunicado.',
      badge: badgeUrl,
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/app/participantes'));
});
