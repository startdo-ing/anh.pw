/**
 * What the service worker may cache, and what it must delete. Pure.
 *
 * Exactly two caches exist per build: the page shell with the icons, and the
 * build's own assets. The shell is the /notes page rendered without any notes,
 * so no private text is ever in Cache Storage.
 */
export const NOTES_SHELL_PATH = "/notes"
/** Asks the server for /notes without the owner's data. */
export const SHELL_REQUEST_HEADER = "X-Notes-Shell"
export const SHELL_CACHE_PREFIX = "notes-shell-"
export const ASSET_CACHE_PREFIX = "notes-assets-"
export const STATIC_FILES = [
  "/manifest.webmanifest",
  "/images/icon-192.png",
  "/images/icon-512.png",
  "/images/icon-maskable-512.png",
] as const

export interface BuildManifest {
  /** Changes when, and only when, the built files change. */
  id: string
  /** Paths (`/_astro/…`) the /notes page can need, including lazily loaded views. */
  assets: string[]
}

export function shellCacheName(build: BuildManifest): string {
  return `${SHELL_CACHE_PREFIX}${build.id}`
}

export function assetCacheName(build: BuildManifest): string {
  return `${ASSET_CACHE_PREFIX}${build.id}`
}

export type RequestRoute =
  /** Not ours: the browser handles it. */
  | "bypass"
  | "logout"
  /** Hashed build file: from the cache, else the network. */
  | "asset"
  /** The icons and the web manifest. */
  | "static"
  /** Opening /notes, with any query: one shell stands in for all of them. */
  | "app"
  /** The stored brief, which the app can show from its own copy. */
  | "brief"
  /** Another owner page under /notes: a short "you are offline" page. */
  | "owner-page"

export function routeRequest(request: {
  method: string
  mode: string
  url: URL
  origin: string
}): RequestRoute {
  const { method, mode, url, origin } = request
  if (url.origin !== origin) return "bypass"
  const path = url.pathname.replace(/(.)\/$/, "$1")
  if (method !== "GET") {
    return method === "POST" && path === "/auth/logout" ? "logout" : "bypass"
  }
  if (path.startsWith("/_astro/")) return "asset"
  if ((STATIC_FILES as readonly string[]).includes(path)) return "static"
  if (mode !== "navigate") return "bypass"
  if (path === NOTES_SHELL_PATH) return "app"
  if (path === "/notes/brief") return "brief"
  if (path === "/notes/settings" || path === "/notes/capture") return "owner-page"
  return "bypass"
}

/**
 * Caches to delete once `build` is active. While another /notes window is still
 * open it may run the previous build and load one of its views later, so the
 * older asset caches stay until the last such window is gone.
 */
export function obsoleteCaches(
  names: readonly string[],
  build: BuildManifest,
  options: { keepOlderAssets: boolean },
): string[] {
  const keep = new Set([shellCacheName(build), assetCacheName(build)])
  return names.filter((name) => {
    if (keep.has(name) || !name.startsWith("notes-")) return false
    // "notes-assets-v1" comes from before builds had an id and has no owner to wait for.
    const olderAssets = name.startsWith(ASSET_CACHE_PREFIX) && name !== "notes-assets-v1"
    return !(olderAssets && options.keepOlderAssets)
  })
}

/** Every build file a page refers to. */
export function assetsInHtml(html: string): string[] {
  return [...new Set(html.match(/\/_astro\/[\w.~$@-]+\.(?:js|css|woff2?)/g) ?? [])]
}

/**
 * A shell may only be stored next to the assets it needs: right after a deploy
 * the running worker is still the old build, and a new page with old assets
 * would open to nothing offline.
 */
export function shellMatchesBuild(html: string, build: BuildManifest): boolean {
  const known = new Set(build.assets)
  const scripts = assetsInHtml(html).filter((path) => /\/NotesApp\./.test(path))
  return scripts.length > 0 && scripts.every((path) => known.has(path))
}
