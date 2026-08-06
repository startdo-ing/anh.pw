import type { APIRoute } from "astro"
import { answerCallbackQuery } from "../../../lib/telegram/bot"

const WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET ?? ""

export const POST: APIRoute = async ({ request }) => {
  // Verify secret token header
  const token = request.headers.get("X-Telegram-Bot-Api-Secret-Token")
  if (WEBHOOK_SECRET && token !== WEBHOOK_SECRET) {
    return new Response("Unauthorized", { status: 401 })
  }

  const body = (await request.json()) as TelegramUpdate

  if (body.callback_query) {
    const { id: cbId, data } = body.callback_query
    if (!data) {
      await answerCallbackQuery(cbId)
      return new Response("ok")
    }

    const [action, commentId] = data.split(":") as [string, string]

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
  }

  return new Response("ok")
}

interface TelegramUpdate {
  callback_query?: {
    id: string
    data?: string
    from: { id: number; first_name: string }
    message?: { message_id: number; chat: { id: number } }
  }
}
