import { isIP } from "node:net"

/**
 * Best-effort client IP for rate limiting.
 *
 * Only headers written by OUR reverse proxy may be trusted. Caddy overwrites
 * `X-Forwarded-For` with the peer address for untrusted clients (and appends it
 * when `trusted_proxies` is configured), so the RIGHTMOST entry is always the
 * address Caddy itself saw. The leftmost entry — and any other header such as
 * `CF-Connecting-IP` — is whatever the client chose to send unless a CDN in front
 * strips it, which made the previous rate limits bypassable with one header.
 *
 * If a CDN is added later, set TRUSTED_CLIENT_IP_HEADER (e.g. `cf-connecting-ip`)
 * AND make sure the origin only accepts traffic from that CDN.
 */
export function getClientIp(request: Request, clientAddress?: string | null): string {
  const trustedHeader = process.env.TRUSTED_CLIENT_IP_HEADER?.trim().toLowerCase()
  if (trustedHeader) {
    const value = normalizeIp(request.headers.get(trustedHeader))
    if (value) return value
  }

  const forwarded = request.headers.get("x-forwarded-for")
  if (forwarded) {
    const hops = forwarded.split(",")
    const nearest = normalizeIp(hops[hops.length - 1])
    if (nearest) return nearest
  }

  return normalizeIp(clientAddress) ?? "unknown"
}

function normalizeIp(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  if (!trimmed) return null
  return isIP(trimmed) ? trimmed.toLowerCase() : null
}

/** Astro throws when `clientAddress` is unavailable (prerender, some adapters). */
export function safeClientAddress(read: () => string): string | null {
  try {
    return read()
  } catch {
    return null
  }
}
