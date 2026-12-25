/**
 * Cross-site request forgery guard for cookie-authenticated requests.
 *
 * Astro's built-in `security.checkOrigin` is disabled because behind the reverse
 * proxy the server sees `http://127.0.0.1` rather than the public origin. This
 * check compares against the public origin instead.
 *
 * `SameSite=Lax` already stops cross-SITE form posts, but it treats every
 * `*.anh.pw` host as the same site. A script running on a sibling subdomain
 * (user-uploaded media, another self-hosted app) could otherwise drive the admin
 * session. Requiring a matching `Origin` closes that gap.
 */

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"])

/** Endpoints authenticated by a header secret (never by cookies). */
const TOKEN_AUTHENTICATED_PREFIXES = ["/api/agent/", "/api/telegram/webhook"]

export interface OriginCheckInput {
  method: string
  pathname: string
  /** `Origin` request header. */
  origin: string | null
  /** `Sec-Fetch-Site` request header. */
  secFetchSite: string | null
  /** `Host` request header (as forwarded by the reverse proxy). */
  host: string | null
  /** `X-Forwarded-Host` request header, when the proxy sets one. */
  forwardedHost?: string | null
  /** Configured public URL (`APP_URL`). */
  appUrl?: string | null
}

export function isTokenAuthenticatedPath(pathname: string): boolean {
  return TOKEN_AUTHENTICATED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix),
  )
}

function hostOf(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    return new URL(value).host.toLowerCase()
  } catch {
    return null
  }
}

/** True when a state-changing request must be refused as cross-site. */
export function isForbiddenCrossSiteRequest(input: OriginCheckInput): boolean {
  if (SAFE_METHODS.has(input.method.toUpperCase())) return false
  if (isTokenAuthenticatedPath(input.pathname)) return false

  const allowedHosts = new Set<string>()
  const appHost = hostOf(input.appUrl)
  if (appHost) allowedHosts.add(appHost)
  if (input.host) allowedHosts.add(input.host.trim().toLowerCase())
  if (input.forwardedHost) {
    // The proxy may forward a list; the first entry is the host the browser asked for.
    const first = input.forwardedHost.split(",")[0]?.trim().toLowerCase()
    if (first) allowedHosts.add(first)
  }

  if (input.origin) {
    // `Origin: null` (sandboxed frames, some redirects) is never one of our pages.
    const originHost = hostOf(input.origin)
    return originHost == null || !allowedHosts.has(originHost)
  }

  // No Origin header: browsers still send Sec-Fetch-Site on every request.
  const site = input.secFetchSite?.trim().toLowerCase()
  if (site) return site !== "same-origin" && site !== "none"

  // Neither header: not a browser (curl, scripts). Cookie-based CSRF needs a browser.
  return false
}
