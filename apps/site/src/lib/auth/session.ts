import { createHmac, timingSafeEqual as cryptoTimingSafeEqual } from "node:crypto"
import {
  ADMIN_OIDC_CODE_VERIFIER_KEY,
  ADMIN_OIDC_RETURN_TO_KEY,
  ADMIN_OIDC_STATE_KEY,
  FLASH_ERROR_KEY,
  FLASH_NOTICE_KEY,
  FLASH_SLUG_CONFLICT_KEY,
  KEYCLOAK_SESSION_KEY,
  READER_AUTH_KEY,
  READER_OIDC_CODE_VERIFIER_KEY,
  READER_OIDC_RETURN_TO_KEY,
  READER_OIDC_STATE_KEY,
  SESSION_AUTH_KEY,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE,
  type SessionState,
} from "./constants"

const SESSION_SECRET = process.env.SESSION_SECRET ?? "dev-secret-at-least-32-chars-long!!"

/** Encode session state as signed base64 cookie value */
export function encodeSession(state: SessionState): string {
  const json = JSON.stringify(state)
  const b64 = Buffer.from(json).toString("base64url")
  const sig = simpleHmac(b64, SESSION_SECRET)
  return `${b64}.${sig}`
}

/** Decode and verify signed session cookie. Returns empty state on tampering/missing. */
export function decodeSession(value: string): SessionState {
  try {
    const dot = value.lastIndexOf(".")
    if (dot === -1) return {}
    const b64 = value.slice(0, dot)
    const sig = value.slice(dot + 1)
    const expected = simpleHmac(b64, SESSION_SECRET)
    if (!timingSafeEqual(sig, expected)) return {}
    const json = Buffer.from(b64, "base64url").toString("utf-8")
    return JSON.parse(json) as SessionState
  } catch {
    return {}
  }
}

/** Read the session from the incoming request cookie (middleware entry point only). */
export function readSession(request: Request): SessionState {
  const cookieHeader = request.headers.get("cookie") ?? ""
  const cookies = Object.fromEntries(
    cookieHeader.split(";").map((c) => {
      const eq = c.indexOf("=")
      return [c.slice(0, eq).trim(), c.slice(eq + 1).trim()]
    }),
  )
  const raw = cookies[SESSION_COOKIE_NAME]
  if (!raw) return {}
  return decodeSession(decodeURIComponent(raw))
}

/** Build a Set-Cookie header string for the session. */
export function buildSetCookie(state: SessionState): string {
  const encoded = encodeURIComponent(encodeSession(state))
  const parts = [
    `${SESSION_COOKIE_NAME}=${encoded}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_MAX_AGE}`,
  ]
  if (process.env.NODE_ENV === "production") parts.push("Secure")
  return parts.join("; ")
}

/**
 * Persist session state on a response. Only middleware should call this —
 * handlers mutate `locals.session` and return redirects/responses without cookies.
 */
export function commitSession(response: Response, state: SessionState): Response {
  const headers = new Headers(response.headers)
  headers.append("Set-Cookie", buildSetCookie(state))
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

/** Redirect without writing the session cookie (middleware commits session). */
export function redirectTo(location: string, status: 302 | 303 = 302): Response {
  return new Response(null, {
    status,
    headers: { Location: location },
  })
}

/** Remove admin auth from the request session. Reader identity is preserved. */
export function clearAdminSession(session: SessionState): void {
  delete session[SESSION_AUTH_KEY]
  delete session[KEYCLOAK_SESSION_KEY]
  delete session[ADMIN_OIDC_STATE_KEY]
  delete session[ADMIN_OIDC_CODE_VERIFIER_KEY]
  delete session[ADMIN_OIDC_RETURN_TO_KEY]
  delete session.pendingBootstrap
  delete session[FLASH_ERROR_KEY]
  delete session[FLASH_NOTICE_KEY]
  delete session[FLASH_SLUG_CONFLICT_KEY]
}

/** Remove reader auth from the request session. */
export function clearReaderSession(session: SessionState): void {
  delete session[READER_AUTH_KEY]
  delete session[READER_OIDC_STATE_KEY]
  delete session[READER_OIDC_CODE_VERIFIER_KEY]
  delete session[READER_OIDC_RETURN_TO_KEY]
}

/** Set a flash message in the session. */
export function flash(
  state: SessionState,
  key: typeof FLASH_ERROR_KEY | typeof FLASH_NOTICE_KEY,
  message: string,
) {
  state[key] = message
}

/** Read and clear a flash message from the session. */
export function popFlash(
  state: SessionState,
  key: typeof FLASH_ERROR_KEY | typeof FLASH_NOTICE_KEY,
): string | undefined {
  const value = state[key]
  state[key] = undefined
  return value
}

/** Read and clear a slug conflict flash from the session. */
export function popSlugConflict(state: SessionState): SessionState[typeof FLASH_SLUG_CONFLICT_KEY] {
  const value = state[FLASH_SLUG_CONFLICT_KEY]
  state[FLASH_SLUG_CONFLICT_KEY] = undefined
  return value
}

function simpleHmac(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url")
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  return cryptoTimingSafeEqual(Buffer.from(a), Buffer.from(b))
}
