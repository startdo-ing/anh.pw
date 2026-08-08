import { RETURN_TO_PARAM } from "./constants"

const AUTH_PATH_PREFIX = "/auth"

/** Safe in-app return path for post-login redirects. */
export function sanitizeReturnTo(value: string | null | undefined, fallback = "/"): string {
  if (!value) return fallback
  if (!value.startsWith("/") || value.startsWith("//")) return fallback

  const pathOnly = value.split("?")[0]?.split("#")[0] ?? value
  if (pathOnly === AUTH_PATH_PREFIX || pathOnly.startsWith(`${AUTH_PATH_PREFIX}/`)) {
    return fallback
  }

  return value
}

export function readerLoginUrl(returnTo?: string): string {
  const safe = sanitizeReturnTo(returnTo)
  return `/auth/reader-login?${RETURN_TO_PARAM}=${encodeURIComponent(safe)}`
}
