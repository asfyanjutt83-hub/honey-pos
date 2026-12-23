const CACHE = 'pos-v1'

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    const page = await fetch('/', { cache: 'reload' })
    const html = await page.clone().text()
    await cache.put('/', page)
    await cache.addAll(html.match(/\/assets\/[^"']+/g) || [])
    self.skipWaiting()
  })())
})

self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

// Internet first, saved copy if there is no internet. Database requests are never saved.
self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  const ours = url.origin === location.origin || url.hostname.startsWith('fonts.') || url.pathname.includes('/object/public/product-images/')
  if (request.method !== 'GET' || !ours) return
  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    try {
      const fresh = await fetch(request)
      if (fresh.ok) cache.put(request.mode === 'navigate' ? '/' : request, fresh.clone())
      return fresh
    } catch {
      const saved = await cache.match(request.mode === 'navigate' ? '/' : request, { ignoreVary: true })
      return saved || Response.error()
    }
  })())
})