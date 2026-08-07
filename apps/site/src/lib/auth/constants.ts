// Session cookie
export const SESSION_COOKIE_NAME = "anh_session"
export const SESSION_MAX_AGE = 60 * 60 * 24 * 14 // 14 days

// Session state keys
export const SESSION_AUTH_KEY = "auth"
export const KEYCLOAK_SESSION_KEY = "kcSession"
export const READER_AUTH_KEY = "readerAuth"

// OIDC flow keys (temporary — cleared after callback)
export const OIDC_STATE_KEY = "oidc.state"
export const OIDC_CODE_VERIFIER_KEY = "oidc.codeVerifier"
export const OIDC_RETURN_TO_KEY = "oidc.returnTo"

// Misc
export const RETURN_TO_PARAM = "returnTo"
export const FLASH_ERROR_KEY = "flashError"
export const FLASH_NOTICE_KEY = "flashNotice"
export const FLASH_SLUG_CONFLICT_KEY = "flashSlugConflict"

// Trust level threshold for comment auto-approve
export const TRUST_THRESHOLD = 3

export interface SessionState {
  [SESSION_AUTH_KEY]?: { userId: string }
  [KEYCLOAK_SESSION_KEY]?: { idToken?: string; accessToken?: string }
  [READER_AUTH_KEY]?: { sub: string; displayName: string; avatarUrl?: string }
  [OIDC_STATE_KEY]?: string
  [OIDC_CODE_VERIFIER_KEY]?: string
  [OIDC_RETURN_TO_KEY]?: string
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
