import { createHmac, timingSafeEqual } from "node:crypto"

const SECRET = process.env.SESSION_SECRET ?? "dev-secret-at-least-32-chars-long!!"
const UNLOCK_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours

export async function hashPostPassword(password: string): Promise<string> {
  const trimmed = password.trim()
  if (!trimmed) throw new Error("Password cannot be empty")
  if (typeof Bun !== "undefined" && Bun.password) {
    return Bun.password.hash(trimmed, {
      algorithm: "argon2id",
      timeCost: 1,
      memoryCost: 19456,
    })
  }
  // Fallback if not running in Bun (rare)
  const salt = crypto.randomUUID()
  const hash = createHmac("sha256", SECRET).update(`${salt}:${trimmed}`).digest("hex")
  return `sha256$${salt}$${hash}`
}

export async function verifyPostPassword(password: string, hash: string): Promise<boolean> {
  const trimmed = password.trim()
  if (!trimmed || !hash) return false
  if (hash.startsWith("$argon2id$") && typeof Bun !== "undefined" && Bun.password) {
    return Bun.password.verify(trimmed, hash)
  }
  if (hash.startsWith("sha256$")) {
    const [, salt, expected] = hash.split("$")
    const calculated = createHmac("sha256", SECRET).update(`${salt}:${trimmed}`).digest("hex")
    return timingSafeEqual(Buffer.from(calculated), Buffer.from(expected))
  }
  return false
}

export function getUnlockCookieName(contentId: string): string {
  return `pw_unlocked_${contentId.replace(/[^a-zA-Z0-9_-]/g, "")}`
}

export function createUnlockToken(contentId: string): string {
  const expires = Date.now() + UNLOCK_TTL_MS
  const payload = `${contentId}.${expires}`
  const signature = createHmac("sha256", SECRET).update(payload).digest("base64url")
  return `${Buffer.from(payload).toString("base64url")}.${signature}`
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

  const expectedSignature = createHmac("sha256", SECRET).update(payload).digest("base64url")
  const sigBuf = Buffer.from(signature)
  const expBuf = Buffer.from(expectedSignature)
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return false
  }

  const [idInToken, expiresRaw] = payload.split(".")
  const expires = Number(expiresRaw)
  if (idInToken !== contentId || !Number.isFinite(expires)) return false

  return Date.now() < expires
}
