const CACHE_NAME = "notes-cache-v4"
const PRECACHE_ASSETS = ["/manifest.webmanifest", "/images/brian-avatar.jpg"]
const NOTES_SHELL_PATH = "/notes"

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(PRECACHE_ASSETS)
      try {
        const res = await fetch(NOTES_SHELL_PATH, { credentials: "same-origin" })
        if (res.ok && !res.redirected && new URL(res.url).pathname === NOTES_SHELL_PATH) {
          await cache.put(NOTES_SHELL_PATH, res)
        }
      } catch {
        // Ignore offline/auth errors while warming the notes shell
      }
    }),
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting()
  }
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
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/auth/") ||
    url.pathname === "/health" ||
    url.pathname === "/version.json"
  ) {
    return
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (
          url.pathname === NOTES_SHELL_PATH &&
          response.ok &&
          !response.redirected &&
          response.type === "basic"
        ) {
          const clone = response.clone()
          void caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone))
        }
        return response
      })
      .catch(async () => {
        const cached =
          (await caches.match(event.request)) ??
          (url.pathname === NOTES_SHELL_PATH ? await caches.match(NOTES_SHELL_PATH) : undefined)
        return cached ?? Response.error()
      }),
  )
})
