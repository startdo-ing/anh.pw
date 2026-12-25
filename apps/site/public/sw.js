const CACHE_NAME = "notes-cache-v9"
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

// ─── Web push ────────────────────────────────────────────────────────────────
// The server sends JSON: { id, kind, title, body, url }. `url` is a same-origin path.

/** A same-origin URL to open for a notification; anything else falls back to /notes. */
function resolveNotificationUrl(raw) {
  const fallback = new URL(NOTES_SHELL_PATH, self.location.origin)
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//")) return fallback
  try {
    const url = new URL(raw, self.location.origin)
    return url.origin === self.location.origin ? url : fallback
  } catch {
    return fallback
  }
}

self.addEventListener("push", (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : "" }
  }
  const title = typeof data.title === "string" && data.title ? data.title : "anh.pw Notes"
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : "",
      icon: "/images/icon-192.png",
      badge: "/images/icon-192.png",
      // One notification per item: a repeat replaces it instead of stacking.
      tag: typeof data.id === "string" ? data.id : undefined,
      data: { url: typeof data.url === "string" ? data.url : NOTES_SHELL_PATH },
    }),
  )
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const target = resolveNotificationUrl(event.notification.data?.url)
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
      const sameOrigin = windows.filter((client) => {
        try {
          return new URL(client.url).origin === self.location.origin
        } catch {
          return false
        }
      })
      // Already showing that address: just bring it forward.
      const exact = sameOrigin.find((client) => client.url === target.href)
      if (exact) return exact.focus()
      // Reuse an open Notes window, otherwise open a new one.
      const notes = sameOrigin.find((client) => new URL(client.url).pathname.startsWith("/notes"))
      if (notes && "navigate" in notes) {
        try {
          const navigated = await notes.navigate(target.href)
          if (navigated) return navigated.focus()
        } catch {
          // Fall through to a new window.
        }
      }
      return self.clients.openWindow(target.href)
    })(),
  )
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
