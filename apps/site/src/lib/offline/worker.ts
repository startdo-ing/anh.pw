/**
 * The caching half of the /notes service worker. `scripts/generate-offline-worker.mjs`
 * bundles this file into `dist/client/sw.js` together with the list of build
 * files; `public/sw.js` calls it. On the dev server there is no bundle and the
 * worker caches nothing.
 */
import {
  assetCacheName,
  assetsInHtml,
  type BuildManifest,
  NOTES_SHELL_PATH,
  obsoleteCaches,
  routeRequest,
  SHELL_REQUEST_HEADER,
  STATIC_FILES,
  shellCacheName,
  shellMatchesBuild,
} from "./cachePolicy"
import { flushOutbox } from "./outbox"
import { createIndexedDbStore, OFFLINE_DB_NAME } from "./store"

interface WorkerClient {
  url: string
  postMessage(message: unknown): void
}
interface WorkerScope {
  location: { origin: string }
  registration: { installing: unknown; waiting: unknown }
  clients: {
    matchAll(options: { type: "window"; includeUncontrolled: boolean }): Promise<WorkerClient[]>
  }
}
export interface WorkerFetchEvent {
  request: Request
  respondWith(response: Promise<Response> | Response): void
  waitUntil(work: Promise<unknown>): void
}

/** On a slow connection the shell opens after this long; its data follows. */
const NAVIGATION_TIMEOUT_MS = 3_000

export function createNotesWorker(scope: WorkerScope, build: BuildManifest) {
  const store = createIndexedDbStore()

  async function notesWindows(): Promise<WorkerClient[]> {
    const windows = await scope.clients.matchAll({ type: "window", includeUncontrolled: true })
    return windows.filter((client) => new URL(client.url).pathname.startsWith(NOTES_SHELL_PATH))
  }

  async function tell(message: unknown) {
    for (const client of await notesWindows()) client.postMessage(message)
  }

  // ── Filling the caches ────────────────────────────────────────────────────

  /** Copies what an older build already downloaded; file names carry their hash. */
  async function storeAsset(cache: Cache, path: string) {
    if (await cache.match(path)) return
    const existing = await caches.match(path)
    if (existing) return cache.put(path, existing)
    const response = await fetch(path)
    if (!response.ok) throw new Error(`${path}: ${response.status}`)
    await cache.put(path, response)
  }

  async function storeAll(cache: Cache, paths: readonly string[]) {
    const waiting = [...paths]
    const work = async () => {
      for (let path = waiting.pop(); path; path = waiting.pop()) await storeAsset(cache, path)
    }
    await Promise.all(Array.from({ length: 6 }, work))
  }

  /** Stores the page without notes. Quietly does nothing when signed out or mid-deploy. */
  async function storeShell(): Promise<boolean> {
    try {
      const response = await fetch(NOTES_SHELL_PATH, {
        credentials: "same-origin",
        cache: "no-store",
        redirect: "manual",
        headers: { [SHELL_REQUEST_HEADER]: "1" },
      })
      // The header comes back only from a server that left the notes out.
      if (!response.ok || response.headers.get(SHELL_REQUEST_HEADER) !== "1") return false
      const html = await response.clone().text()
      if (!shellMatchesBuild(html, build)) return false
      await storeAll(await caches.open(assetCacheName(build)), assetsInHtml(html))
      const headers = new Headers(response.headers)
      headers.delete("Set-Cookie")
      await (await caches.open(shellCacheName(build))).put(
        NOTES_SHELL_PATH,
        new Response(html, { status: 200, headers }),
      )
      return true
    } catch {
      return false
    }
  }

  async function install() {
    await storeAll(await caches.open(assetCacheName(build)), build.assets)
    await (await caches.open(shellCacheName(build))).addAll([...STATIC_FILES])
    await storeShell()
  }

  async function prune(keepOlderAssets: boolean) {
    const names = await caches.keys()
    await Promise.all(
      obsoleteCaches(names, build, { keepOlderAssets }).map((name) => caches.delete(name)),
    )
  }

  async function activate() {
    await prune((await notesWindows()).length > 1)
  }

  // ── Answering requests ────────────────────────────────────────────────────

  async function asset(request: Request): Promise<Response> {
    const cache = await caches.open(assetCacheName(build))
    const hit = (await cache.match(request)) ?? (await caches.match(request))
    if (hit) return hit
    const response = await fetch(request)
    if (response.ok && response.type === "basic") await cache.put(request, response.clone())
    return response
  }

  async function shell(): Promise<Response | undefined> {
    return (await caches.open(shellCacheName(build))).match(NOTES_SHELL_PATH)
  }

  async function app(request: Request): Promise<Response> {
    const network = fetch(request)
    network.catch(() => {})
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const first = await Promise.race([
        network,
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), NAVIGATION_TIMEOUT_MS)
        }),
      ])
      if (first === null) return (await shell()) ?? (await network)
      if ([502, 503, 504].includes(first.status)) return (await shell()) ?? first
      return first
    } catch {
      return (await shell()) ?? offlinePage(request)
    } finally {
      clearTimeout(timer)
    }
  }

  function offlinePage(request: Request): Response {
    const language = (request.headers.get("Accept-Language") ?? "").toLowerCase()
    const copy = language.startsWith("en")
      ? ["You are offline", "This page needs a connection.", "Open your notes"]
      : language.startsWith("zh")
        ? ["当前离线", "此页面需要网络连接。", "打开笔记"]
        : ["Bạn đang ngoại tuyến", "Trang này cần có kết nối mạng.", "Mở ghi chú"]
    const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${copy[0]}</title><style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;display:grid;place-content:center;min-height:100dvh;margin:0;padding:24px;text-align:center}h1{font-size:20px;margin:0}p{margin:8px 0 20px}a{color:inherit;font-weight:600;padding:10px 16px;border:1px solid;border-radius:8px;text-decoration:none}</style><main><h1>${copy[0]}</h1><p>${copy[1]}</p><a href="/notes">${copy[2]}</a></main>`
    return new Response(html, {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    })
  }

  function handleFetch(event: WorkerFetchEvent) {
    const { request } = event
    const route = routeRequest({
      method: request.method,
      mode: request.mode,
      url: new URL(request.url),
      origin: scope.location.origin,
    })
    if (route === "logout") event.waitUntil(purge())
    else if (route === "asset") event.respondWith(asset(request))
    else if (route === "app") event.respondWith(app(request))
    else if (route === "static") {
      event.respondWith(
        fetch(request).catch(async () => (await caches.match(request)) ?? Response.error()),
      )
    } else if (route === "brief") {
      event.respondWith(
        fetch(request).catch(async () =>
          (await shell())
            ? Response.redirect(`${NOTES_SHELL_PATH}#offline-brief`)
            : offlinePage(request),
        ),
      )
    } else if (route === "owner-page") {
      event.respondWith(fetch(request).catch(() => offlinePage(request)))
    }
  }

  // ── Private data ──────────────────────────────────────────────────────────

  /**
   * The session ended: nothing private stays. The shell holds no notes, but it
   * was rendered for the owner (settings, language), so it goes too.
   */
  async function purge() {
    await Promise.allSettled([
      (async () => {
        const databases = await indexedDB.databases()
        if (databases.some((entry) => entry.name === OFFLINE_DB_NAME)) await store.purge()
      })(),
      (async () => {
        for (const name of await caches.keys()) {
          if (name.startsWith("notes-")) await (await caches.open(name)).delete(NOTES_SHELL_PATH)
        }
      })(),
    ])
    await tell({ type: "PRIVATE_PURGED" })
  }

  /** Background Sync: the queue goes out even when no page is open. */
  async function sync() {
    const run = () => flushOutbox({ store, fetcher: (url, init) => fetch(url, init), force: true })
    const result = navigator.locks
      ? await navigator.locks.request("anh-notes-outbox", run)
      : await run()
    if (result.stopped === "session") return purge()
    if (result.sent > 0) await tell({ type: "OUTBOX_SENT" })
    // A rejected sync event is repeated by the browser later.
    if (result.stopped !== "done") throw new Error(`Queue not sent: ${result.stopped}`)
  }

  /** Messages from the page. */
  async function handleMessage(data: { type?: string; script?: string }): Promise<unknown> {
    if (data.type === "PURGE_PRIVATE_CACHE") return purge()
    if (data.type === "NOTES_READY") {
      // A newer build may already be stored and waiting: to this worker its caches look obsolete.
      const { installing, waiting } = scope.registration
      if (!installing && !waiting) await prune((await notesWindows()).length > 1)
      return storeShell()
    }
    // Is the page asking already the build this worker belongs to?
    if (data.type === "MATCHES_BUILD") return build.assets.includes(data.script ?? "")
    return undefined
  }

  return { install, activate, handleFetch, handleMessage, sync }
}
