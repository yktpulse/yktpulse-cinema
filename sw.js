const CACHE_PREFIX='yktpulse-cinema-';

// Keep the cinema app isolated: CacheStorage is shared by every project on
// yktpulse.github.io, so never delete caches belonging to other projects.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));

self.addEventListener('activate',event=>event.waitUntil(
  caches.keys()
    .then(keys=>Promise.all(
      keys.filter(key=>key.startsWith(CACHE_PREFIX)).map(key=>caches.delete(key))
    ))
    .then(()=>self.clients.claim())
));

// Intentionally no fetch handler: let Safari and the network load the current
// site files directly instead of serving potentially stale cached responses.
