// scripts/pwa.mjs supplies version and assets. Cache Storage is shared by
// every project on an origin, including other Fortemate GitHub Pages sites.
const scope = self.registration.scope
const prefix = 'dicechess-blitz:' + scope + ':'
const current = prefix + version
const files = new Map(assets.map(([path, integrity]) => [new URL(path, scope).href, integrity]))

self.addEventListener('install', (event) => {
  // A partial deployment must not replace the last complete offline version.
  const requests = Array.from(
    files,
    ([url, integrity]) => new Request(url, { cache: 'reload', integrity, credentials: 'omit' }),
  )
  event.waitUntil(caches.open(current).then((cache) => cache.addAll(requests)))
})

// Let the browser wait for existing games and spectator windows to close.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(prefix) && key !== current)
            .map((key) => caches.delete(key)),
        ),
      ),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (
    request.method !== 'GET' ||
    request.headers.has('Range') ||
    request.headers.has('Authorization')
  )
    return
  const url = new URL(request.url)
  url.hash = ''
  if (request.mode === 'navigate') url.search = ''
  const key = url.href === scope + 'index.html' ? scope : url.href
  // API requests, unlisted result links, downloads and other apps bypass us.
  if (!files.has(key)) return
  event.respondWith(
    caches
      .match(key, { cacheName: current })
      .catch(() => undefined)
      .then((response) => response || fetch(request)),
  )
})
