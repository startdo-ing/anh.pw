import {
  ADMIN_OIDC_CODE_VERIFIER_KEY,
  ADMIN_OIDC_RETURN_TO_KEY,
  ADMIN_OIDC_STATE_KEY,
  ADMIN_SESSION_ABSOLUTE_MAX_AGE,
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
import { signValue, verifySignature } from "./secret"

const SESSION_PURPOSE = "session/v2"

function nowSeconds(now: number): number {
  return Math.floor(now / 1000)
}

/** Admin auth entry stamped with the login time (drives the absolute lifetime cap). */
export function createAdminAuth(
  userId: string,
  now = Date.now(),
): NonNullable<SessionState[typeof SESSION_AUTH_KEY]> {
  return { userId, at: nowSeconds(now) }
}

/**
 * Encode session state as a signed base64url cookie value.
 * The signing time (`_iat`) is embedded so the server can expire the cookie itself.
 */
export function encodeSession(state: SessionState, now = Date.now()): string {
  const json = JSON.stringify({ ...state, _iat: nowSeconds(now) })
  const b64 = Buffer.from(json).toString("base64url")
  return `${b64}.${signValue(SESSION_PURPOSE, b64)}`
}

/**
 * Decode and verify a signed session cookie.
 *
 * Returns empty state when the value is missing, tampered with, unsigned-time
 * (legacy cookies), or idle for longer than SESSION_MAX_AGE. Cookie `Max-Age`
 * alone is only a hint to the browser: without this check a copied cookie would
 * stay valid forever. The admin login additionally expires after
 * ADMIN_SESSION_ABSOLUTE_MAX_AGE no matter how active the session is.
 */
export function decodeSession(value: string, now = Date.now()): SessionState {
  try {
    const dot = value.lastIndexOf(".")
    if (dot === -1) return {}
    const b64 = value.slice(0, dot)
    const sig = value.slice(dot + 1)
    if (!verifySignature(SESSION_PURPOSE, b64, sig)) return {}

    const parsed: unknown = JSON.parse(Buffer.from(b64, "base64url").toString("utf-8"))
    if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    const state = parsed as SessionState

    const current = nowSeconds(now)
    const issuedAt = state._iat
    if (typeof issuedAt !== "number" || !Number.isFinite(issuedAt)) return {}
    // Small allowance for clock skew between app instances.
    if (issuedAt > current + 300) return {}
    if (current - issuedAt > SESSION_MAX_AGE) return {}

    const auth = state[SESSION_AUTH_KEY]
    if (auth) {
      const loginAt = auth.at
      const valid =
        typeof auth.userId === "string" &&
        typeof loginAt === "number" &&
        Number.isFinite(loginAt) &&
        current - loginAt <= ADMIN_SESSION_ABSOLUTE_MAX_AGE
      if (!valid) {
        delete state[SESSION_AUTH_KEY]
        delete state[KEYCLOAK_SESSION_KEY]
      }
    }

    return state
  } catch {
    return {}
  }
}

/** Parse one cookie out of a Cookie header. Malformed pairs are skipped, never thrown. */
function readCookie(header: string, name: string): string | null {
  for (const part of header.split(";")) {
    const eq = part.indexOf("=")
    if (eq === -1) continue
    if (part.slice(0, eq).trim() !== name) continue
    try {
      return decodeURIComponent(part.slice(eq + 1).trim())
    } catch {
      return null
    }
  }
  return null
}

/** Read the session from the incoming request cookie (middleware entry point only). */
export function readSession(request: Request): SessionState {
  const raw = readCookie(request.headers.get("cookie") ?? "", SESSION_COOKIE_NAME)
  if (!raw) return {}
  return decodeSession(raw)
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
