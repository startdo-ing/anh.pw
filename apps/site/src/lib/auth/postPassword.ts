import { timingSafeEqual } from "node:crypto"
import { legacyRootHmacHex, signValue, verifySignature } from "./secret"

const UNLOCK_PURPOSE = "unlock/v1"
const UNLOCK_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours

export async function hashPostPassword(password: string): Promise<string> {
  const trimmed = password.trim()
  if (!trimmed) throw new Error("Password cannot be empty")
  if (typeof Bun !== "undefined" && Bun.password) {
    // OWASP minimum for Argon2id: m = 19 MiB, t = 2, p = 1.
    return Bun.password.hash(trimmed, {
      algorithm: "argon2id",
      timeCost: 2,
      memoryCost: 19456,
    })
  }
  // Fallback if not running in Bun (rare)
  const salt = crypto.randomUUID()
  return `sha256$${salt}$${legacyRootHmacHex(`${salt}:${trimmed}`)}`
}

export async function verifyPostPassword(password: string, hash: string): Promise<boolean> {
  const trimmed = password.trim()
  if (!trimmed || !hash) return false
  if (hash.startsWith("$argon2id$") && typeof Bun !== "undefined" && Bun.password) {
    return Bun.password.verify(trimmed, hash)
  }
  if (hash.startsWith("sha256$")) {
    const [, salt, expected] = hash.split("$")
    if (!salt || !expected) return false
    const calculated = Buffer.from(legacyRootHmacHex(`${salt}:${trimmed}`))
    const expectedBuf = Buffer.from(expected)
    if (calculated.length !== expectedBuf.length) return false
    return timingSafeEqual(calculated, expectedBuf)
  }
  return false
}

export function getUnlockCookieName(contentId: string): string {
  return `pw_unlocked_${contentId.replace(/[^a-zA-Z0-9_-]/g, "")}`
}

export function createUnlockToken(contentId: string): string {
  const expires = Date.now() + UNLOCK_TTL_MS
  const payload = `${contentId}.${expires}`
  return `${Buffer.from(payload).toString("base64url")}.${signValue(UNLOCK_PURPOSE, payload)}`
}

export function verifyUnlockToken(contentId: string, token: string | undefined): boolean {
  if (!token) return false
  const dot = token.lastIndexOf(".")
  if (dot === -1) return false

  const encodedPayload = token.slice(0, dot)
  const signature = token.slice(dot + 1)

  let payload: string
  try {
    payload = Buffer.from(encodedPayload, "base64url").toString("utf-8")
  } catch {
    return false
  }

  if (!verifySignature(UNLOCK_PURPOSE, payload, signature)) return false

  const [idInToken, expiresRaw] = payload.split(".")
  const expires = Number(expiresRaw)
  if (idInToken !== contentId || !Number.isFinite(expires)) return false

  return Date.now() < expires
}
