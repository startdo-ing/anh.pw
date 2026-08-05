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
import { flash, readSession, redirectWithSession } from "./lib/auth/session"
import { countLocalUsers, createFirstAdminFromKeycloak, findViewerById } from "./lib/models/user"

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

export const onRequest = defineMiddleware(async (context, next) => {
  const { request, url } = context
  const session = readSession(request)
  const pathname = url.pathname

  // Store session + reader auth on context locals for use in pages
  context.locals.session = session
  context.locals.readerAuth = session[READER_AUTH_KEY] ?? null

  // Rate limit auth endpoints
  if (pathname.startsWith("/auth") || pathname === "/setup/first-admin") {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip") ??
      "unknown"
    if (!authRateLimiter.isAllowed(ip)) {
      return new Response("Too Many Requests", { status: 429 })
    }
  }

  // First-admin setup
  if (pathname === "/setup/first-admin") {
    if (request.method === "POST") {
      return handleFirstAdminClaim(session)
    }
    if (request.method === "GET") {
      if ((await countLocalUsers()) > 0) {
        session.pendingBootstrap = undefined
        return redirectWithSession("/dash", session)
      }
      if (session.pendingBootstrap == null) {
        flash(session, FLASH_ERROR_KEY, "Sign in with Keycloak before claiming admin.")
        return redirectWithSession("/auth", session)
      }
    }
  }

  // Public routes — pass through
  if (!isAdminProtectedPath(pathname)) {
    return next()
  }

  // Guard: /dash and /api/dash require admin
  const authState = session[SESSION_AUTH_KEY]
  if (authState == null) {
    const destination = new URL("/auth", url)
    destination.searchParams.set(RETURN_TO_PARAM, `${pathname}${url.search}`)
    return redirectWithSession(`${destination.pathname}${destination.search}`, session)
  }

  const viewer = await findViewerById(authState.userId)
  if (viewer == null || !viewer.isActive) {
    session[SESSION_AUTH_KEY] = undefined
    session[KEYCLOAK_SESSION_KEY] = undefined
    const destination = new URL("/auth", url)
    destination.searchParams.set(RETURN_TO_PARAM, `${pathname}${url.search}`)
    return redirectWithSession(`${destination.pathname}${destination.search}`, session)
  }

  if (!hasPermission(viewer, "dash:view")) {
    flash(session, FLASH_ERROR_KEY, "Admin access required.")
    return redirectWithSession("/auth", session)
  }

  context.locals.viewer = viewer
  return next()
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
