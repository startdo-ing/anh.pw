import { createHash, timingSafeEqual } from "node:crypto"
import type { APIRoute } from "astro"
import { answerCallbackQuery, isOwnerTelegramChat } from "../../../lib/telegram/bot"
import {
  handleTelegramCaptureMessage,
  type TelegramIncomingMessage,
} from "../../../lib/telegram/capture"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Bounded in-memory deduplication for Telegram webhook retries (by update_id)
const MAX_SEEN_UPDATES = 500
const seenUpdateIds = new Set<number>()

function markUpdateSeen(updateId: unknown): boolean {
  if (typeof updateId !== "number" || !Number.isFinite(updateId)) return false
  if (seenUpdateIds.has(updateId)) return true
  if (seenUpdateIds.size >= MAX_SEEN_UPDATES) {
    const oldest = seenUpdateIds.values().next().value
    if (oldest !== undefined) seenUpdateIds.delete(oldest)
  }
  seenUpdateIds.add(updateId)
  return false
}

function verifyWebhookSecret(provided: string | null): boolean {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? ""
  if (!expected || !provided) return false
  const a = createHash("sha256").update(provided).digest()
  const b = createHash("sha256").update(expected).digest()
  return timingSafeEqual(a, b)
}

export const POST: APIRoute = async ({ request }) => {
  // Fail closed: TELEGRAM_WEBHOOK_SECRET must be configured and match in constant time
  const token = request.headers.get("X-Telegram-Bot-Api-Secret-Token")
  if (!verifyWebhookSecret(token)) {
    return new Response("Unauthorized", { status: 401 })
  }

  let body: TelegramUpdate
  try {
    body = (await request.json()) as TelegramUpdate
  } catch {
    return new Response("Bad Request", { status: 400 })
  }

  if (markUpdateSeen(body.update_id)) {
    return new Response("ok")
  }

  // 1. Comment moderation inline button callbacks (strict owner verification)
  if (body.callback_query) {
    const { id: cbId, data, message, from } = body.callback_query
    const ownerCandidate = message?.chat?.id ?? from?.id
    if (!isOwnerTelegramChat(ownerCandidate)) {
      await answerCallbackQuery(cbId, "Unauthorized.")
      return new Response("ok")
    }
    if (!data) {
      await answerCallbackQuery(cbId)
      return new Response("ok")
    }

    const [action, commentId] = data.split(":") as [string, string | undefined]
    if (!commentId || !UUID_RE.test(commentId)) {
      await answerCallbackQuery(cbId, "Invalid comment reference.")
      return new Response("ok")
    }

    try {
      if (action === "approve") {
        const { approveComment } = await import("../../../lib/models/comments")
        await approveComment(commentId)
        await answerCallbackQuery(cbId, "✅ Comment approved!")
      } else if (action === "reject") {
        const { rejectComment } = await import("../../../lib/models/comments")
        await rejectComment(commentId, false)
        await answerCallbackQuery(cbId, "❌ Comment rejected.")
      } else if (action === "spam") {
        const { rejectComment } = await import("../../../lib/models/comments")
        await rejectComment(commentId, true)
        await answerCallbackQuery(cbId, "🚫 Marked as spam.")
      }
    } catch (err) {
      console.error("[Telegram Webhook] Error:", err)
      await answerCallbackQuery(cbId, "Error processing action.")
    }

    return new Response("ok")
  }

  // 2. Owner-only Quick-Capture messages (text, photo, voice, slash commands)
  if (body.message?.chat?.id !== undefined) {
    if (!isOwnerTelegramChat(body.message.chat.id)) {
      return new Response("ok")
    }
    await handleTelegramCaptureMessage(body.message)
  }

  return new Response("ok")
}

interface TelegramUpdate {
  update_id?: number
  callback_query?: {
    id: string
    data?: string
    from?: { id: number; first_name?: string }
    message?: { message_id: number; chat?: { id: number } }
  }
  message?: TelegramIncomingMessage
}
