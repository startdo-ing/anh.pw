/** Shared Cache-Control values for public GETs and private responses. */

export const CACHE_FEED = "public, max-age=30, s-maxage=60, stale-while-revalidate=300"
export const CACHE_HEATMAP = "public, max-age=60, s-maxage=300, stale-while-revalidate=3600"
export const CACHE_SHORT = "public, max-age=15, s-maxage=30, stale-while-revalidate=120"
export const CACHE_NO_STORE = "private, no-store"

/** Paths whose GET/HEAD responses may be cached at the edge (no Set-Cookie). */
export function isPublicCacheableApi(pathname: string, method: string): boolean {
  const upper = method.toUpperCase()
  if (upper !== "GET" && upper !== "HEAD") return false
  if (
    pathname === "/llms.txt" ||
    pathname === "/api/feed.json" ||
    pathname === "/api/heatmap.json" ||
    pathname === "/api/search.json" ||
    pathname === "/api/public-notes.json"
  ) {
    return true
  }
  if (pathname.startsWith("/api/comments/") || pathname.startsWith("/api/post/")) return true
  return pathname.startsWith("/media/")
}
