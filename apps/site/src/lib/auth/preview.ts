import { createHmac, timingSafeEqual } from "node:crypto"

const PREVIEW_SECRET = process.env.SESSION_SECRET ?? "dev-secret-at-least-32-chars-long!!"
const PREVIEW_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

function sign(payload: string): string {
  return createHmac("sha256", PREVIEW_SECRET).update(payload).digest("base64url")
}

/** Create a signed, expiring preview token for a draft content item. */
export function createPreviewToken(contentId: string): string {
  const expires = Date.now() + PREVIEW_TTL_MS
  const payload = `${contentId}.${expires}`
  return `${Buffer.from(payload).toString("base64url")}.${sign(payload)}`
}

/** Verify a preview token belongs to the given content item and hasn't expired. */
export function verifyPreviewToken(contentId: string, token: string): boolean {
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

  const expectedSignature = sign(payload)
  const sigBuf = Buffer.from(signature)
  const expectedBuf = Buffer.from(expectedSignature)
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return false
  }

  const [tokenContentId, expiresRaw] = payload.split(".")
  const expires = Number(expiresRaw)
  if (tokenContentId !== contentId || !Number.isFinite(expires)) return false

  return Date.now() < expires
}
