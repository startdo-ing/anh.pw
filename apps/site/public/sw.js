/**
 * Service worker of the /notes app.
 *
 * Caching, offline pages, the queue of unsent writes and the purge on sign-out
 * live in `src/lib/offline/worker.ts`. The build bundles that code, with the
 * list of build files, in place of the marker line below
 * (`scripts/generate-offline-worker.mjs`). Without it (dev server) this worker
 * only handles push messages and caches nothing.
 */
/* @notes-offline-runtime */
const NOTES_PATH = "/notes"
const offline = self.notesOffline

self.addEventListener("install", (event) => {
  if (offline) event.waitUntil(offline.install())
})

self.addEventListener("activate", (event) => {
  event.waitUntil((offline ? offline.activate() : dropCaches()).then(() => self.clients.claim()))
})

/** A dev server on an address that once served a build must not keep its caches. */
async function dropCaches() {
  const names = await caches.keys()
  await Promise.all(
    names.filter((name) => name.startsWith("notes-")).map((name) => caches.delete(name)),
  )
}

self.addEventListener("message", (event) => {
  const data = event.data ?? {}
  if (data.type === "SKIP_WAITING") {
    self.skipWaiting()
    return
  }
  const answer = (value) => event.ports[0]?.postMessage(value)
  event.waitUntil(
    Promise.resolve(offline ? offline.handleMessage(data) : undefined).then(answer, () =>
      answer(undefined),
    ),
  )
})

self.addEventListener("sync", (event) => {
  if (offline && event.tag === "notes-outbox") event.waitUntil(offline.sync())
})

self.addEventListener("fetch", (event) => {
  offline?.handleFetch(event)
})

// ─── Web push ────────────────────────────────────────────────────────────────
// The server sends JSON: { id, kind, title, body, url }. `url` is a same-origin path.

/** A same-origin URL to open for a notification; anything else falls back to /notes. */
function resolveNotificationUrl(raw) {
  const fallback = new URL(NOTES_PATH, self.location.origin)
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
      data: { url: typeof data.url === "string" ? data.url : NOTES_PATH },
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
