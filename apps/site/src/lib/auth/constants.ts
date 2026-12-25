// Session cookie
export const SESSION_COOKIE_NAME = "anh_session"
/** Idle timeout in seconds. Enforced by the browser (Max-Age) AND by the server (signed `_iat`). */
export const SESSION_MAX_AGE = 60 * 60 * 24 * 14 // 14 days
/** Hard cap on one admin login in seconds, however active the session stays. */
export const ADMIN_SESSION_ABSOLUTE_MAX_AGE = 60 * 60 * 24 * 60 // 60 days

// Session state keys
export const SESSION_AUTH_KEY = "auth"
export const KEYCLOAK_SESSION_KEY = "kcSession"
export const READER_AUTH_KEY = "readerAuth"

// OIDC flow keys (temporary — cleared after callback; separate per flow)
export const ADMIN_OIDC_STATE_KEY = "adminOidc.state"
export const ADMIN_OIDC_CODE_VERIFIER_KEY = "adminOidc.codeVerifier"
export const ADMIN_OIDC_RETURN_TO_KEY = "adminOidc.returnTo"

export const READER_OIDC_STATE_KEY = "readerOidc.state"
export const READER_OIDC_CODE_VERIFIER_KEY = "readerOidc.codeVerifier"
export const READER_OIDC_RETURN_TO_KEY = "readerOidc.returnTo"

// Misc
export const RETURN_TO_PARAM = "returnTo"
export const IDP_PARAM = "idp"
export const FLASH_ERROR_KEY = "flashError"
export const FLASH_NOTICE_KEY = "flashNotice"
export const FLASH_SLUG_CONFLICT_KEY = "flashSlugConflict"

// Trust level threshold for comment auto-approve
export const TRUST_THRESHOLD = 3

export interface SessionState {
  /** Unix seconds when this cookie was last signed. Set by `encodeSession`; never trust a client value. */
  _iat?: number
  /** `at` = unix seconds of the Keycloak login that created this admin session. */
  [SESSION_AUTH_KEY]?: { userId: string; at?: number }
  [KEYCLOAK_SESSION_KEY]?: { idToken?: string; accessToken?: string }
  [READER_AUTH_KEY]?: { sub: string; displayName: string; avatarUrl?: string }
  [ADMIN_OIDC_STATE_KEY]?: string
  [ADMIN_OIDC_CODE_VERIFIER_KEY]?: string
  [ADMIN_OIDC_RETURN_TO_KEY]?: string
  [READER_OIDC_STATE_KEY]?: string
  [READER_OIDC_CODE_VERIFIER_KEY]?: string
  [READER_OIDC_RETURN_TO_KEY]?: string
  [FLASH_ERROR_KEY]?: string
  [FLASH_NOTICE_KEY]?: string
  [FLASH_SLUG_CONFLICT_KEY]?: {
    slug: string
    reason: "invalid" | "reserved" | "duplicate"
    conflictId?: string
    conflictTitle?: string
    conflictSlug?: string
  }
  pendingBootstrap?: {
    subject: string
    email: string
    displayName: string | null
    returnTo?: string
  }
}
