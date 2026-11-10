/*
 * PCPC service-worker kill switch.
 *
 * An earlier version of this app (and its installed copy) may have left a service worker in your
 * browser for this address. Service workers outlive the app that created them and can keep serving
 * old cached pages. Browsers re-check /sw.js on every visit, so shipping THIS file at that address
 * makes any old worker replace itself with this one, which cleans up and removes itself.
 *
 * The current app registers no service worker. Offline support arrives in phase F6.
 */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.map((name) => caches.delete(name)));
      await self.registration.unregister();
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      windows.forEach((client) => client.navigate(client.url));
    })(),
  );
});

// Never answer requests from a cache: always go to the network.
self.addEventListener('fetch', () => {});
