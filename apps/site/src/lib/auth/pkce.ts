import { createHash, randomBytes } from "node:crypto"

/** Generate a cryptographically random PKCE code_verifier (43–128 chars, base64url) */
export function generateCodeVerifier(): string {
  return randomBytes(48).toString("base64url")
}

/** Derive the S256 code_challenge from a code_verifier */
export function generateCodeChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url")
}

/** Generate a random opaque state string for CSRF protection */
export function generateState(): string {
  return randomBytes(24).toString("base64url")
}
