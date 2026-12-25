import { signValue, verifySignature } from "./secret"

const PREVIEW_PURPOSE = "preview/v1"
const PREVIEW_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

/** Create a signed, expiring preview token for a draft content item. */
export function createPreviewToken(contentId: string): string {
  const expires = Date.now() + PREVIEW_TTL_MS
  const payload = `${contentId}.${expires}`
  return `${Buffer.from(payload).toString("base64url")}.${signValue(PREVIEW_PURPOSE, payload)}`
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

  if (!verifySignature(PREVIEW_PURPOSE, payload, signature)) return false

  const [tokenContentId, expiresRaw] = payload.split(".")
  const expires = Number(expiresRaw)
  if (tokenContentId !== contentId || !Number.isFinite(expires)) return false

  return Date.now() < expires
}
