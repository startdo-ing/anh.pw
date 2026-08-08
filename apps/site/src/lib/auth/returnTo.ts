import { IDP_PARAM, RETURN_TO_PARAM } from "./constants"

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

export function readerLoginUrl(returnTo?: string, idp?: string): string {
  const safe = sanitizeReturnTo(returnTo)
  const params = new URLSearchParams()
  params.set(RETURN_TO_PARAM, safe)
  if (idp) params.set(IDP_PARAM, idp)
  return `/auth/reader-login?${params}`
}

export function adminLoginUrl(returnTo = "/dash"): string {
  const safe = sanitizeReturnTo(returnTo, "/dash")
  const params = new URLSearchParams()
  if (safe !== "/dash") params.set(RETURN_TO_PARAM, safe)
  const query = params.toString()
  return query ? `/auth/login?${query}` : "/auth/login"
}

export function readerLogoutUrl(): string {
  return "/auth/reader-logout"
}

/** Safe return path for the current page (pathname + search, excluding auth routes). */
export function currentReturnTo(pathname: string, search = ""): string {
  const value = search ? `${pathname}${search}` : pathname
  return sanitizeReturnTo(value)
}
