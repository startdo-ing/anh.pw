import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"

/**
 * Root signing secret + per-purpose key derivation.
 *
 * Every signed artefact (session cookie, password-unlock cookie, draft preview
 * link) used to sign with `SESSION_SECRET ?? "<hardcoded string>"`. Two problems:
 *
 * 1. Fail-open: with the variable missing in production, anyone who has read this
 *    (public) repository could forge an admin session cookie.
 * 2. No domain separation: unlock tokens and preview tokens share one format, so a
 *    token minted for one purpose also verified for the other.
 *
 * Now the well-known fallback is only honoured in development/test. Anywhere else
 * a missing or short secret is replaced by a random per-process key: nothing can
 * be forged, sessions simply do not survive a restart, and the misconfiguration
 * is logged loudly (the /auth page also reports it via `getAuthDiagnostics`).
 */

export const MIN_SESSION_SECRET_LENGTH = 32

const LOCAL_FALLBACK_SECRET = "dev-secret-at-least-32-chars-long!!"

export type SigningPurpose = "session/v2" | "unlock/v1" | "preview/v1" | "space-unlock/v1"

let cachedRoot: string | null = null
const derivedKeys = new Map<SigningPurpose, Buffer>()

function isLocalRuntime(): boolean {
  const env = process.env.NODE_ENV
  return env === "development" || env === "test"
}

function resolveRootSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim() ?? ""
  if (configured.length >= MIN_SESSION_SECRET_LENGTH) return configured

  if (isLocalRuntime()) return configured || LOCAL_FALLBACK_SECRET

  console.error(
    `[auth] SESSION_SECRET is missing or shorter than ${MIN_SESSION_SECRET_LENGTH} characters. ` +
      "Using a random per-process key: sessions will not survive a restart. " +
      "Set SESSION_SECRET (openssl rand -hex 32) to fix this.",
  )
  return randomBytes(48).toString("base64url")
}

function rootSecret(): string {
  cachedRoot ??= resolveRootSecret()
  return cachedRoot
}

/** Derive an independent HMAC key for one purpose from the root secret. */
export function signingKey(purpose: SigningPurpose): Buffer {
  let key = derivedKeys.get(purpose)
  if (!key) {
    key = createHmac("sha256", rootSecret()).update(`anh.pw/${purpose}`).digest()
    derivedKeys.set(purpose, key)
  }
  return key
}

/** HMAC-SHA256 signature (base64url) of `data` under the key for `purpose`. */
export function signValue(purpose: SigningPurpose, data: string): string {
  return createHmac("sha256", signingKey(purpose)).update(data).digest("base64url")
}

/** Constant-time check of a base64url signature produced by `signValue`. */
export function verifySignature(purpose: SigningPurpose, data: string, signature: string): boolean {
  const expected = Buffer.from(signValue(purpose, data))
  const provided = Buffer.from(signature)
  if (expected.length !== provided.length) return false
  return timingSafeEqual(expected, provided)
}

/**
 * Legacy only: hex HMAC keyed directly by the root secret, kept so `sha256$…`
 * password hashes written before key derivation still verify. Do not use for
 * anything new.
 */
export function legacyRootHmacHex(data: string): string {
  return createHmac("sha256", rootSecret()).update(data).digest("hex")
}

/** Test hook: forget the cached secret so a test can change SESSION_SECRET / NODE_ENV. */
export function resetSigningSecretForTests(): void {
  cachedRoot = null
  derivedKeys.clear()
}
