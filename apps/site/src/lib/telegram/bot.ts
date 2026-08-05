const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID
const APP_URL = process.env.APP_URL ?? ""

export interface CommentNotification {
  commentId: string
  contentItemId: string
  contentTitle: string
  authorName: string
  body: string
}

/** Send a Telegram message with approve/reject/block buttons */
export async function notifyNewComment(data: CommentNotification): Promise<void> {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
    console.warn("[Telegram] Bot not configured — skipping notification.")
    return
  }

  const text = [
    `💬 *New comment on "${escapeMarkdown(data.contentTitle)}"*`,
    "",
    `👤 ${escapeMarkdown(data.authorName)}`,
    `💭 ${escapeMarkdown(data.body.slice(0, 300))}${data.body.length > 300 ? "…" : ""}`,
  ].join("\n")

  const keyboard = {
    inline_keyboard: [
      [
        { text: "✅ Approve", callback_data: `approve:${data.commentId}` },
        { text: "❌ Reject", callback_data: `reject:${data.commentId}` },
        { text: "🚫 Block Spam", callback_data: `spam:${data.commentId}` },
      ],
    ],
  }

  await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: TELEGRAM_CHAT_ID,
      text,
      parse_mode: "MarkdownV2",
      reply_markup: keyboard,
    }),
  })
}

/** Answer a Telegram callback query (to dismiss the loading state on button) */
export async function answerCallbackQuery(callbackQueryId: string, text?: string): Promise<void> {
  if (!TELEGRAM_BOT_TOKEN) return
  await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/answerCallbackQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackQueryId, text }),
  })
}

function escapeMarkdown(text: string): string {
  return text.replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, "\\$&")
}
