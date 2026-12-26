import type { APIRoute } from "astro"
import {
  checkInboundSender,
  EMAIL_MAX_BODY_BYTES,
  EMAIL_SECRET_HEADER,
  readInboundEmail,
  verifyInboundSecret,
} from "../../../../lib/capture/email"
import { getClientIp, safeClientAddress } from "../../../../lib/http/clientIp"
import { createRateLimiter, retryAfterSeconds } from "../../../../lib/http/rateLimit"
import { captureToInbox } from "../../../../lib/inbox/service"
import { getNotesSettingsOrDefaults } from "../../../../lib/notes/settings"
import { notify } from "../../../../lib/notify"

/**
 * Email-in webhook for a Cloudflare Email Worker (or a Mailgun-style route).
 *
 * - Authenticated by `INBOUND_EMAIL_SECRET` in the `X-Inbound-Secret` header,
 *   compared in constant time. No cookie is read; the path is exempt from the
 *   origin check for that reason.
 * - Accepts mail only from the sender allow-list in settings.
 * - Body capped at 512 KB; attachments are never decoded.
 * - The only thing it can do is add one private note to the Inbox.
 */

// Wrong secrets: 10 per 10 minutes per client. Mail from allowed senders: 30 per 10 minutes in total.
const failureLimiter = createRateLimiter({ max: 10, windowMs: 10 * 60_000, maxBuckets: 2_000 })
const acceptLimiter = createRateLimiter({ max: 30, windowMs: 10 * 60_000, maxBuckets: 4 })

function answer(status: number, message: string, headers?: Record<string, string>): Response {
  return Response.json(
    { ok: status < 300, message },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  )
}

export const POST: APIRoute = async (context) => {
  const { request } = context
  const ip = getClientIp(
    request,
    safeClientAddress(() => context.clientAddress),
  )

  const blocked = failureLimiter.peek(ip)
  if (!blocked.allowed) {
    return answer(429, "Too many requests.", { "Retry-After": retryAfterSeconds(blocked) })
  }
  if (
    !verifyInboundSecret(request.headers.get(EMAIL_SECRET_HEADER), process.env.INBOUND_EMAIL_SECRET)
  ) {
    failureLimiter.hit(ip)
    return answer(401, "Unauthorized")
  }

  const declared = Number(request.headers.get("content-length") ?? "0")
  if (Number.isFinite(declared) && declared > EMAIL_MAX_BODY_BYTES) {
    return answer(413, "The message is too large.")
  }
  let raw: string
  try {
    raw = await request.text()
  } catch {
    return answer(400, "The request body could not be read.")
  }
  if (Buffer.byteLength(raw, "utf8") > EMAIL_MAX_BODY_BYTES) {
    return answer(413, "The message is too large.")
  }
  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return answer(400, "The request body is not valid JSON.")
  }

  const settings = await getNotesSettingsOrDefaults()
  const allowedSenders = settings.capture.emailAllowedSenders
  const sender = checkInboundSender(payload, allowedSenders)
  if (!sender.ok) return answer(sender.status, sender.error)

  // Counted before the message is parsed, so parsing is limited too; and after the
  // sender check, so strangers' mail cannot use up the owner's allowance.
  const limit = acceptLimiter.hit("all")
  if (!limit.allowed) {
    return answer(429, "Too many messages. Try again later.", {
      "Retry-After": retryAfterSeconds(limit),
    })
  }

  const mail = readInboundEmail(payload, allowedSenders)
  if (!mail.ok) return answer(mail.status, mail.error)

  const result = await captureToInbox({
    kind: "email",
    content: mail.content,
    title: mail.subject,
    from: mail.from,
  })
  if (!result.ok) return answer(422, "The message could not be saved.")

  // Tell the owner something arrived. Fixed title; the subject is shown as plain text only.
  void notify({
    kind: "inbox",
    title: "New mail in the Inbox",
    body: mail.subject || undefined,
    url: "/notes?view=inbox&m_source=email",
    dedupeKey: `inbox-email-${result.memo.id}`,
  })
  return answer(200, "Saved to the Inbox.")
}
