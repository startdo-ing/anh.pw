const CACHE_NAME = "notes-cache-v8"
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

/**
 * The cached /notes shell is server-rendered WITH private notes inlined, and Cache
 * Storage ignores the page's `Cache-Control: no-store`. Drop it whenever the
 * session ends so signed-out browsers do not keep (or instantly re-show) notes.
 */
async function purgePrivateShell() {
  const cache = await caches.open(CACHE_NAME)
  const keys = await cache.keys()
  await Promise.all(
    keys
      .filter((request) => new URL(request.url).pathname === NOTES_SHELL_PATH)
      .map((request) => cache.delete(request)),
  )
}

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting()
  }
  if (event.data && event.data.type === "PURGE_PRIVATE_CACHE") {
    event.waitUntil(purgePrivateShell())
  }
})

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url)

  if (event.request.method !== "GET") {
    // Signing out (any logout form posts here): forget the private shell. The
    // request itself is left to the browser.
    if (url.origin === self.location.origin && url.pathname === "/auth/logout") {
      event.waitUntil(purgePrivateShell())
    }
    return
  }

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
          .then(async (res) => {
            if (res.ok && !res.redirected && res.type === "basic") {
              void cache.put(NOTES_SHELL_PATH, res.clone())
            } else if (res.redirected || res.status === 401 || res.status === 403) {
              // Session expired or signed out elsewhere: the cached copy is stale private data.
              await purgePrivateShell()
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
