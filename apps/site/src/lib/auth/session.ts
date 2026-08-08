import {
  type FLASH_ERROR_KEY,
  type FLASH_NOTICE_KEY,
  FLASH_SLUG_CONFLICT_KEY,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE,
  type SessionState,
} from "./constants"
import { createHmac, timingSafeEqual as cryptoTimingSafeEqual } from "node:crypto"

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

/** Read the session from the incoming request cookie. */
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

/** True when a handler already wrote the session cookie (e.g. logout, OAuth callback). */
export function responseSetsSessionCookie(response: Response): boolean {
  if (
    response.headers
      .getSetCookie()
      .some((header) => header.startsWith(`${SESSION_COOKIE_NAME}=`))
  ) {
    return true
  }

  // Some adapters expose only a folded Set-Cookie header.
  const raw = response.headers.get("set-cookie") ?? ""
  return raw.includes(`${SESSION_COOKIE_NAME}=`)
}

/** Append session cookie to a rendered response (persists flash clears, etc.). */
export function withSessionCookie(response: Response, state: SessionState): Response {
  const headers = new Headers(response.headers)
  headers.append("Set-Cookie", buildSetCookie(state))
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

/** Redirect response that also writes the session cookie. */
export function redirectWithSession(
  location: string,
  state: SessionState,
  status: 302 | 303 = 302,
): Response {
  return new Response(null, {
    status,
    headers: {
      Location: location,
      "Set-Cookie": buildSetCookie(state),
    },
  })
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
