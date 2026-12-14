const CACHE_NAME = "notes-cache-v7"
const ASSET_CACHE = "notes-assets-v1"
const PRECACHE_ASSETS = ["/manifest.webmanifest", "/images/icon-192.png", "/images/icon-512.png"]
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
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== ASSET_CACHE)
            .map((key) => caches.delete(key)),
        ),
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

  // Hashed build assets are immutable: cache-first.
  if (url.pathname.startsWith("/_astro/")) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const hit = await cache.match(event.request)
        if (hit) return hit
        const res = await fetch(event.request)
        if (res.ok && res.type === "basic") void cache.put(event.request, res.clone())
        return res
      }),
    )
    return
  }

  // App shell: serve cached /notes instantly, refresh it in the background.
  if (event.request.mode === "navigate" && url.pathname === NOTES_SHELL_PATH && !url.search) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME)
        const cached = await cache.match(NOTES_SHELL_PATH)
        const network = fetch(event.request)
          .then((res) => {
            if (res.ok && !res.redirected && res.type === "basic") {
              void cache.put(NOTES_SHELL_PATH, res.clone())
            }
            return res
          })
          .catch(() => null)
        if (cached) {
          event.waitUntil(network)
          return cached
        }
        return (await network) ?? Response.error()
      })(),
    )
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
