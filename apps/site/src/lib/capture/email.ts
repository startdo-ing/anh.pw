/**
 * Email-in: turns the JSON an Email Worker (or a Mailgun-style route) posts
 * into an Inbox capture. Pure parsing and checks; the route does the I/O.
 *
 * Accepted body, all strings:
 *   { from, subject?, text?, html?, raw?, to?, messageId? }
 * `raw` is the whole message base64-encoded; when present, subject and body are
 * read from it. Attachments are ignored. A mail is only ever data: nothing in
 * it can do more than become the text of one private Inbox note.
 */
import { createHash, timingSafeEqual } from "node:crypto"
import { cleanText, INBOX_MAX_TITLE, oneLine } from "../inbox/model"
import { normalizeEmailAddress } from "../notes/settings/capture"
import { htmlToPlainText } from "./htmlText"
import { decodeMimeWords, extractAddress, parseRawMail } from "./mime"

/** Whole request body. A mail with a large attachment is refused, not truncated. */
export const EMAIL_MAX_BODY_BYTES = 512 * 1024
export const EMAIL_MAX_TEXT = 12_000
export const EMAIL_SECRET_HEADER = "x-inbound-secret"
export const EMAIL_MIN_SECRET_LENGTH = 24

/** Constant-time comparison of the shared secret. Fails closed when it is unset or short. */
export function verifyInboundSecret(
  provided: string | null,
  expected: string | undefined,
): boolean {
  const secret = expected?.trim() ?? ""
  if (secret.length < EMAIL_MIN_SECRET_LENGTH || !provided) return false
  const a = createHash("sha256").update(provided).digest()
  const b = createHash("sha256").update(secret).digest()
  return timingSafeEqual(a, b)
}

export type InboundEmailRefusal = { ok: false; status: 400 | 403 | 422; error: string }

export type InboundEmailResult =
  | {
      ok: true
      from: string
      subject: string
      /** The note text. */
      content: string
    }
  | InboundEmailRefusal

function decodeRaw(raw: string): string | null {
  try {
    return atob(raw.replace(/\s+/g, ""))
  } catch {
    return null
  }
}

/** Cuts the quoted thread and the signature off a plain-text mail. */
export function trimMailText(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n")
  const out: string[] = []
  for (const line of lines) {
    if (/^-- ?$/.test(line)) break
    if (
      /^(?:On .{4,120} wrote:|Vào .{4,120} đã viết:|-{2,}\s*(?:Original Message|Forwarded message)\s*-{2,})\s*$/i.test(
        line.trim(),
      )
    ) {
      // A forwarded mail is the point of the capture: keep what follows a forward marker.
      if (/forwarded message/i.test(line)) {
        out.push(line)
        continue
      }
      break
    }
    out.push(line)
  }
  // Drop a trailing block of "> quoted" lines.
  while (out.length > 0 && (/^\s*>/.test(out[out.length - 1]) || !out[out.length - 1].trim())) {
    out.pop()
  }
  return out.join("\n")
}

/**
 * The cheap half of the checks: is this a mail from somebody on the allow-list?
 * The route runs it before it counts the mail and before it parses the body.
 */
export function checkInboundSender(
  payload: unknown,
  allowedSenders: readonly string[],
): { ok: true; from: string; data: Record<string, unknown> } | InboundEmailRefusal {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, status: 400, error: "Expected a JSON object." }
  }
  const data = payload as Record<string, unknown>
  const from = normalizeEmailAddress(typeof data.from === "string" ? extractAddress(data.from) : "")
  if (!from) return { ok: false, status: 400, error: "A sender address is required." }
  if (!allowedSenders.some((address) => address.toLowerCase() === from)) {
    return { ok: false, status: 403, error: "This sender is not on the allow-list." }
  }
  return { ok: true, from, data }
}

/**
 * Validates one inbound mail against the allow-list and builds the note text.
 * `allowedSenders` are lower-case addresses from settings.
 */
export function readInboundEmail(
  payload: unknown,
  allowedSenders: readonly string[],
): InboundEmailResult {
  const sender = checkInboundSender(payload, allowedSenders)
  if (!sender.ok) return sender
  const { from, data } = sender
  const allowed = new Set(allowedSenders.map((address) => address.toLowerCase()))

  let subject = typeof data.subject === "string" ? data.subject : ""
  let text = typeof data.text === "string" ? data.text : ""
  let html = typeof data.html === "string" ? data.html : ""

  if (typeof data.raw === "string" && data.raw.trim()) {
    const raw = decodeRaw(data.raw)
    if (raw === null) return { ok: false, status: 400, error: "The raw message is not base64." }
    const parsed = parseRawMail(raw)
    // The visible sender must be allowed too, not just the envelope sender.
    if (parsed.hasFrom && !allowed.has(parsed.from)) {
      return { ok: false, status: 403, error: "This sender is not on the allow-list." }
    }
    // The message's own subject wins: a header copied by the worker may still be MIME-encoded.
    subject = parsed.subject || subject
    text = text || parsed.text
    html = html || parsed.html
  }

  // One line, no control characters: a subject cannot add lines or headers anywhere.
  const cleanSubject = oneLine(decodeMimeWords(subject), INBOX_MAX_TITLE)
  const body = cleanText(
    text.trim() ? trimMailText(text) : htmlToPlainText(html, EMAIL_MAX_TEXT),
    EMAIL_MAX_TEXT,
  )
  if (!cleanSubject && !body) {
    return { ok: false, status: 422, error: "The mail has no subject and no readable text." }
  }

  const heading = cleanSubject ? `**${cleanSubject.replace(/\*/g, "")}**` : ""
  const content = [heading, body].filter(Boolean).join("\n\n")
  return { ok: true, from, subject: cleanSubject, content }
}
