import { defineMiddleware } from "astro:middleware"
import {
  FLASH_ERROR_KEY,
  FLASH_NOTICE_KEY,
  KEYCLOAK_SESSION_KEY,
  READER_AUTH_KEY,
  SESSION_AUTH_KEY,
  type SessionState,
} from "./lib/auth/constants"
import { hasPermission } from "./lib/auth/permissions"
import { adminLoginUrl } from "./lib/auth/returnTo"
import { commitSession, createAdminAuth, flash, readSession, redirectTo } from "./lib/auth/session"
import { isPublicCacheableApi } from "./lib/http/cacheControl"
import { getClientIp, safeClientAddress } from "./lib/http/clientIp"
import { isForbiddenCrossSiteRequest } from "./lib/http/originCheck"
import { createRateLimiter, retryAfterSeconds } from "./lib/http/rateLimit"
import {
  buildLocaleCookie,
  isLocale,
  LOCALE_COOKIE,
  type Locale,
  parseCookieValue,
  resolveLocale,
} from "./lib/i18n"
import { countLocalUsers, createFirstAdminFromKeycloak, findViewerById } from "./lib/models/user"
import { ensureJobRunner } from "./lib/scheduler/jobs"
import { ensureNoteLifecycleReminders } from "./lib/scheduler/noteLifecycleReminders"
import { ensureScheduledPostsPublished } from "./lib/scheduler/scheduledPosts"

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

/** Single exit point: persist locals.session once, then optional locale cookie. */
function finish(
  response: Response,
  session: SessionState,
  langParam: string | null,
  locale: Locale,
): Response {
  return withLocaleCookie(commitSession(response, session), langParam, locale)
}

/** Login entry points: 30 requests / minute / client. */
const authRateLimiter = createRateLimiter({ max: 30, windowMs: 60_000 })

function isAdminProtectedPath(pathname: string): boolean {
  if (pathname === "/notes" || pathname === "/notes/") {
    return true
  }
  // Owner-only pages under /notes. Everything else there (/notes/<id>) is a public note.
  if (pathname === "/notes/settings" || pathname === "/notes/settings/") {
    return true
  }
  return (
    pathname.startsWith("/dash") ||
    pathname.startsWith("/api/dash") ||
    pathname.startsWith("/api/notes")
  )
}

function isLogoutPath(pathname: string): boolean {
  return pathname === "/auth/logout" || pathname === "/auth/reader-logout"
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

  if (searchParams.has("code")) return false

  return true
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { request, url } = context
  const pathname = url.pathname

  // Refuse cross-site state-changing requests before any handler or DB work runs.
  if (
    isForbiddenCrossSiteRequest({
      method: request.method,
      pathname,
      origin: request.headers.get("origin"),
      secFetchSite: request.headers.get("sec-fetch-site"),
      host: request.headers.get("host"),
      forwardedHost: request.headers.get("x-forwarded-host"),
      appUrl: process.env.APP_URL,
    })
  ) {
    return new Response("Cross-site request blocked.", {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    })
  }

  if (
    pathname !== "/health" &&
    !pathname.startsWith("/_astro/") &&
    !pathname.startsWith("/media/") &&
    !pathname.startsWith("/images/")
  ) {
    // Scheduled posts must be live before the page renders, so this one is awaited.
    await ensureScheduledPostsPublished()
    // Reminders only send Telegram messages; never make a visitor wait on that.
    void ensureNoteLifecycleReminders()
    // Named jobs (briefs, nudges, sync…): starts the minute tick once, never blocks.
    ensureJobRunner()
  }

  const session = readSession(request)
  const langParam = url.searchParams.get("lang")
  const cookieLocale = parseCookieValue(request.headers.get("cookie"), LOCALE_COOKIE)
  const locale = resolveLocale(langParam, cookieLocale)

  context.locals.session = session
  context.locals.readerAuth = session[READER_AUTH_KEY] ?? null
  context.locals.locale = locale
  context.locals.isAdmin = false

  if (shouldRateLimitAuth(pathname, url.searchParams)) {
    const ip = getClientIp(
      request,
      safeClientAddress(() => context.clientAddress),
    )
    const limit = authRateLimiter.hit(ip)
    if (!limit.allowed) {
      return finish(
        new Response("Too Many Requests", {
          status: 429,
          headers: { "Retry-After": retryAfterSeconds(limit) },
        }),
        session,
        langParam,
        locale,
      )
    }
  }

  if (pathname === "/setup/first-admin") {
    if (request.method === "POST") {
      return finish(await handleFirstAdminClaim(session), session, langParam, locale)
    }
    if (request.method === "GET") {
      if ((await countLocalUsers()) > 0) {
        session.pendingBootstrap = undefined
        return finish(redirectTo("/dash"), session, langParam, locale)
      }
      if (session.pendingBootstrap == null) {
        flash(session, FLASH_ERROR_KEY, "Sign in before claiming admin.")
        return finish(redirectTo("/auth"), session, langParam, locale)
      }
    }
  }

  const authState = session[SESSION_AUTH_KEY]
  let viewer = null as Awaited<ReturnType<typeof findViewerById>> | null
  if (authState && !isLogoutPath(pathname)) {
    const candidate = await findViewerById(authState.userId)
    if (candidate?.isActive && hasPermission(candidate, "dash:view")) {
      viewer = candidate
      context.locals.viewer = candidate
      context.locals.isAdmin = true
    }
  }

  if (!isAdminProtectedPath(pathname)) {
    // Public cacheable APIs must not get Set-Cookie or shared caches will skip them.
    if (isPublicCacheableApi(pathname, request.method)) {
      return await next()
    }
    return finish(await next(), session, langParam, locale)
  }

  if (authState == null || viewer == null) {
    if (authState) {
      session[SESSION_AUTH_KEY] = undefined
      session[KEYCLOAK_SESSION_KEY] = undefined
    }
    const loginPath = adminLoginUrl(`${pathname}${url.search}`)
    return finish(redirectTo(loginPath), session, langParam, locale)
  }

  if (!hasPermission(viewer, "dash:view")) {
    flash(session, FLASH_ERROR_KEY, "Admin access required.")
    return finish(redirectTo(adminLoginUrl()), session, langParam, locale)
  }

  context.locals.viewer = viewer
  return finish(await next(), session, langParam, locale)
})

async function handleFirstAdminClaim(session: SessionState) {
  if ((await countLocalUsers()) > 0) {
    session.pendingBootstrap = undefined
    flash(session, FLASH_NOTICE_KEY, "First-admin setup already completed.")
    return redirectTo("/dash")
  }

  const pending = session.pendingBootstrap
  if (pending == null) {
    flash(session, FLASH_ERROR_KEY, "Sign in before claiming admin.")
    return redirectTo("/auth")
  }

  const viewer = await createFirstAdminFromKeycloak({
    subject: pending.subject,
    email: pending.email,
    displayName: pending.displayName,
  })

  if (viewer == null) {
    session.pendingBootstrap = undefined
    flash(session, FLASH_NOTICE_KEY, "First-admin setup already completed.")
    return redirectTo("/dash")
  }

  session[SESSION_AUTH_KEY] = createAdminAuth(viewer.id)
  session.pendingBootstrap = undefined
  flash(session, FLASH_NOTICE_KEY, `${viewer.email} is now the first admin.`)
  return redirectTo(pending.returnTo ?? "/dash")
}
