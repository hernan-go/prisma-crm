/* global self */
// Let the browser drain controlled clients. Never force activation over protected work.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await self.caches.delete('oberon:portal:icons');
      await self.registration.unregister();
    })(),
  );
});
