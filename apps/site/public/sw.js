const CACHE_NAME = "notes-cache-v2"
const ASSETS_TO_CACHE = ["/notes", "/manifest.webmanifest", "/images/brian-avatar.jpg"]

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS_TO_CACHE)))
  self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      ),
  )
  self.clients.claim()
})

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") {
    return
  }

  const url = new URL(event.request.url)
  // Let the browser handle cross-origin requests (e.g. Google Fonts, analytics) natively
  // so Service Worker fetch() doesn't fail under connect-src CSP.
  if (url.origin !== self.location.origin) {
    return
  }
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) {
    return
  }

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cached = await caches.match(event.request)
      return cached ?? Response.error()
    }),
  )
})
