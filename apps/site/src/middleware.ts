import { defineMiddleware } from "astro:middleware"
import {
  FLASH_ERROR_KEY,
  FLASH_NOTICE_KEY,
  KEYCLOAK_SESSION_KEY,
  READER_AUTH_KEY,
  RETURN_TO_PARAM,
  SESSION_AUTH_KEY,
  type SessionState,
} from "./lib/auth/constants"
import { hasPermission } from "./lib/auth/permissions"
import { adminLoginUrl } from "./lib/auth/returnTo"
import {
  flash,
  readSession,
  redirectWithSession,
  responseSetsSessionCookie,
  withSessionCookie,
} from "./lib/auth/session"
import {
  buildLocaleCookie,
  isLocale,
  LOCALE_COOKIE,
  type Locale,
  parseCookieValue,
  resolveLocale,
} from "./lib/i18n"
import { countLocalUsers, createFirstAdminFromKeycloak, findViewerById } from "./lib/models/user"

function withLocaleCookie(response: Response, langParam: string | null, locale: Locale): Response {
  if (!langParam || !isLocale(langParam)) return response

  const headers = new Headers(response.headers)
  headers.append("Set-Cookie", buildLocaleCookie(locale))
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

const authRateLimiter = (() => {
  const windows = new Map<string, number[]>()
  const maxRequests = 30
  const windowMs = 60_000
  return {
    isAllowed(ip: string): boolean {
      const now = Date.now()
      const cutoff = now - windowMs
      const timestamps = (windows.get(ip) ?? []).filter((t) => t > cutoff)
      if (timestamps.length >= maxRequests) return false
      timestamps.push(now)
      windows.set(ip, timestamps)
      return true
    },
  }
})()

function isAdminProtectedPath(pathname: string): boolean {
  return pathname.startsWith("/dash") || pathname.startsWith("/api/dash")
}

function isSessionMutationAuthPath(pathname: string): boolean {
  return pathname === "/auth/logout" || pathname === "/auth/reader-logout"
}

/** Routes whose handlers write the session cookie — middleware must not overwrite them. */
function isAuthSessionHandlerPath(pathname: string): boolean {
  return (
    isSessionMutationAuthPath(pathname) ||
    pathname === "/auth/callback" ||
    pathname === "/auth/login" ||
    pathname === "/auth/reader-login" ||
    pathname === "/auth/reader-callback"
  )
}

function finalizePublicResponse(
  response: Response,
  session: SessionState,
  pathname: string,
  langParam: string | null,
  locale: Locale,
): Response {
  const preserveHandlerSession =
    isAuthSessionHandlerPath(pathname) || responseSetsSessionCookie(response)
  const withCookie = preserveHandlerSession ? response : withSessionCookie(response, session)
  return withLocaleCookie(withCookie, langParam, locale)
}

/** Rate-limit login entry points only — never block OAuth callbacks or returns. */
function shouldRateLimitAuth(pathname: string, searchParams: URLSearchParams): boolean {
  if (pathname === "/setup/first-admin") return true
  if (!pathname.startsWith("/auth")) return false

  const exempt = new Set([
    "/auth/callback",
    "/auth/reader-callback",
    "/auth/logout",
    "/auth/reader-logout",
  ])
  if (exempt.has(pathname)) return false

  // OAuth redirect landing with code — must not be rate-limited
  if (searchParams.has("code")) return false

  return true
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { request, url } = context
  const session = readSession(request)
  const pathname = url.pathname
  const langParam = url.searchParams.get("lang")
  const cookieLocale = parseCookieValue(request.headers.get("cookie"), LOCALE_COOKIE)
  const locale = resolveLocale(langParam, cookieLocale)

  // Store session + reader auth on context locals for use in pages
  context.locals.session = session
  context.locals.readerAuth = session[READER_AUTH_KEY] ?? null
  context.locals.locale = locale
  context.locals.isAdmin = false

  // Rate limit auth entry points (not OAuth callbacks)
  if (shouldRateLimitAuth(pathname, url.searchParams)) {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip") ??
      "unknown"
    if (!authRateLimiter.isAllowed(ip)) {
      return withLocaleCookie(new Response("Too Many Requests", { status: 429 }), langParam, locale)
    }
  }

  // First-admin setup
  if (pathname === "/setup/first-admin") {
    if (request.method === "POST") {
      return withLocaleCookie(await handleFirstAdminClaim(session), langParam, locale)
    }
    if (request.method === "GET") {
      if ((await countLocalUsers()) > 0) {
        session.pendingBootstrap = undefined
        return withLocaleCookie(redirectWithSession("/dash", session), langParam, locale)
      }
      if (session.pendingBootstrap == null) {
        flash(session, FLASH_ERROR_KEY, "Sign in with Keycloak before claiming admin.")
        return withLocaleCookie(redirectWithSession("/auth", session), langParam, locale)
      }
    }
  }

  // Resolve admin viewer on routes that need it (skip logout — no dash access required)
  const authState = session[SESSION_AUTH_KEY]
  let viewer = null as Awaited<ReturnType<typeof findViewerById>> | null
  if (authState && !isSessionMutationAuthPath(pathname)) {
    const candidate = await findViewerById(authState.userId)
    if (candidate?.isActive && hasPermission(candidate, "dash:view")) {
      viewer = candidate
      context.locals.viewer = candidate
      context.locals.isAdmin = true
    }
  } else if (authState) {
    // Session cookie present but viewer not loaded — still show Dashboard link
    context.locals.isAdmin = true
  }

  // Public routes — pass through
  if (!isAdminProtectedPath(pathname)) {
    const response = await next()
    return finalizePublicResponse(response, session, pathname, langParam, locale)
  }

  // Guard: /dash and /api/dash require admin
  if (authState == null || viewer == null) {
    if (authState) {
      session[SESSION_AUTH_KEY] = undefined
      session[KEYCLOAK_SESSION_KEY] = undefined
    }
    const loginPath = adminLoginUrl(`${pathname}${url.search}`)
    return withLocaleCookie(redirectWithSession(loginPath, session), langParam, locale)
  }

  if (!hasPermission(viewer, "dash:view")) {
    flash(session, FLASH_ERROR_KEY, "Admin access required.")
    return withLocaleCookie(redirectWithSession(adminLoginUrl(), session), langParam, locale)
  }

  context.locals.viewer = viewer
  const response = await next()
  const withCookie = responseSetsSessionCookie(response) ? response : withSessionCookie(response, session)
  return withLocaleCookie(withCookie, langParam, locale)
})

async function handleFirstAdminClaim(session: SessionState) {
  if ((await countLocalUsers()) > 0) {
    session.pendingBootstrap = undefined
    flash(session, FLASH_NOTICE_KEY, "First-admin setup already completed.")
    return redirectWithSession("/dash", session)
  }

  const pending = session.pendingBootstrap
  if (pending == null) {
    flash(session, FLASH_ERROR_KEY, "Sign in with Keycloak before claiming admin.")
    return redirectWithSession("/auth", session)
  }

  const viewer = await createFirstAdminFromKeycloak({
    subject: pending.subject,
    email: pending.email,
    displayName: pending.displayName,
  })

  if (viewer == null) {
    session.pendingBootstrap = undefined
    flash(session, FLASH_NOTICE_KEY, "First-admin setup already completed.")
    return redirectWithSession("/dash", session)
  }

  session[SESSION_AUTH_KEY] = { userId: viewer.id }
  session.pendingBootstrap = undefined
  flash(session, FLASH_NOTICE_KEY, `${viewer.email} is now the first admin.`)
  return redirectWithSession(pending.returnTo ?? "/dash", session)
}
