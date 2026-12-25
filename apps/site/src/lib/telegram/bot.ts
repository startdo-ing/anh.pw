import { getAiConfig } from "../ai/config"

function getBotToken(): string {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() ?? ""
}

function getOwnerChatId(): string {
  return process.env.TELEGRAM_CHAT_ID?.trim() ?? ""
}

export interface CommentNotification {
  commentId: string
  contentItemId: string
  contentTitle: string
  authorName: string
  body: string
}

/** Verify that an incoming Telegram chat belongs strictly to the site owner. */
export function isOwnerTelegramChat(chatId: number | string | undefined | null): boolean {
  const ownerId = getOwnerChatId()
  if (!ownerId || chatId === undefined || chatId === null) return false
  return String(chatId).trim() === ownerId
}

/** Send a Telegram message with approve/reject/block buttons */
export async function notifyNewComment(data: CommentNotification): Promise<void> {
  const token = getBotToken()
  const chatId = getOwnerChatId()
  if (!token || !chatId) {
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

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: "MarkdownV2",
      reply_markup: keyboard,
    }),
    signal: AbortSignal.timeout(15_000),
  })
}

/** Send a plain or HTML-formatted reply message to a Telegram chat. */
export async function sendTelegramMessage(
  chatId: number | string,
  text: string,
  options: { replyToMessageId?: number; parseMode?: "HTML" | "MarkdownV2" } = {},
): Promise<void> {
  const token = getBotToken()
  if (!token) return

  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  }
  if (options.parseMode) payload.parse_mode = options.parseMode
  if (options.replyToMessageId) {
    payload.reply_parameters = { message_id: options.replyToMessageId }
  }

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) {
    const errText = await res.text().catch(() => "")
    console.error(`[Telegram] sendMessage failed (${res.status}):`, errText)
  }
}

export type TelegramSendResult =
  | { ok: true }
  | { ok: false; reason: "not_configured" | "http" | "network"; status: number | null }

/** True when both the bot token and the owner chat are configured. */
export function isTelegramConfigured(): boolean {
  return Boolean(getBotToken() && getOwnerChatId())
}

/** The owner's chat id, or "" when Telegram is not configured. */
export function getTelegramOwnerChatId(): string {
  return getOwnerChatId()
}

/**
 * Like `sendTelegramMessage`, but reports what happened and never throws, so a
 * caller can record a send only when it succeeded.
 */
export async function sendTelegramMessageResult(
  chatId: number | string,
  text: string,
  options: { replyToMessageId?: number; parseMode?: "HTML" | "MarkdownV2" } = {},
): Promise<TelegramSendResult> {
  const token = getBotToken()
  if (!token || chatId === "" || chatId === null || chatId === undefined) {
    return { ok: false, reason: "not_configured", status: null }
  }

  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  }
  if (options.parseMode) payload.parse_mode = options.parseMode
  if (options.replyToMessageId) {
    payload.reply_parameters = { message_id: options.replyToMessageId }
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) {
      const errText = await res.text().catch(() => "")
      console.error(`[Telegram] sendMessage failed (${res.status}):`, errText.slice(0, 300))
      return { ok: false, reason: "http", status: res.status }
    }
    return { ok: true }
  } catch (error) {
    console.error("[Telegram] sendMessage error:", error instanceof Error ? error.name : error)
    return { ok: false, reason: "network", status: null }
  }
}

/** Answer a Telegram callback query (to dismiss the loading state on button) */
export async function answerCallbackQuery(callbackQueryId: string, text?: string): Promise<void> {
  const token = getBotToken()
  if (!token) return
  await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackQueryId, text }),
    signal: AbortSignal.timeout(15_000),
  })
}

export interface DownloadedTelegramFile {
  buffer: ArrayBuffer
  filePath: string
  filename: string
  mime: string
}

function guessMimeFromPath(filePath: string, fallback: string): string {
  const lower = filePath.toLowerCase()
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg"
  if (lower.endsWith(".png")) return "image/png"
  if (lower.endsWith(".webp")) return "image/webp"
  if (lower.endsWith(".gif")) return "image/gif"
  if (lower.endsWith(".oga") || lower.endsWith(".ogg")) return "audio/ogg"
  if (lower.endsWith(".mp3")) return "audio/mpeg"
  if (lower.endsWith(".m4a")) return "audio/mp4"
  if (lower.endsWith(".wav")) return "audio/wav"
  if (lower.endsWith(".pdf")) return "application/pdf"
  return fallback
}

const MAX_TELEGRAM_FILE_BYTES = 10 * 1024 * 1024

/** Download a file from Telegram Bot API by file_id. */
export async function downloadTelegramFile(
  fileId: string,
  options: { fallbackFilename?: string; fallbackMime?: string } = {},
): Promise<DownloadedTelegramFile> {
  const token = getBotToken()
  if (!token) {
    throw new Error("TELEGRAM_BOT_TOKEN is not configured.")
  }

  const metaRes = await fetch(
    `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`,
    { signal: AbortSignal.timeout(15_000) },
  )
  if (!metaRes.ok) {
    throw new Error(`Telegram getFile failed (${metaRes.status})`)
  }
  const meta = (await metaRes.json()) as {
    ok?: boolean
    result?: { file_path?: string; file_size?: number }
  }
  if (meta.result?.file_size && meta.result.file_size > MAX_TELEGRAM_FILE_BYTES) {
    throw new Error("File exceeds 10 MB limit.")
  }
  const filePath = meta.result?.file_path
  if (!meta.ok || !filePath) {
    throw new Error("Telegram getFile returned no file_path.")
  }

  const fileRes = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`, {
    signal: AbortSignal.timeout(30_000),
  })
  if (!fileRes.ok) {
    throw new Error(`Telegram file download failed (${fileRes.status})`)
  }
  const contentLen = Number(fileRes.headers.get("content-length") ?? "0")
  if (Number.isFinite(contentLen) && contentLen > MAX_TELEGRAM_FILE_BYTES) {
    throw new Error("File exceeds 10 MB limit.")
  }

  const buffer = await fileRes.arrayBuffer()
  if (buffer.byteLength > MAX_TELEGRAM_FILE_BYTES) {
    throw new Error("File exceeds 10 MB limit.")
  }
  const rawName = filePath.split("/").pop() || options.fallbackFilename || "telegram-file"
  const mime = guessMimeFromPath(filePath, options.fallbackMime || "application/octet-stream")
  return { buffer, filePath, filename: rawName, mime }
}

/**
 * Transcribe a voice/audio buffer via OpenAI-compatible `/audio/transcriptions`.
 * Returns `null` if no API key is configured or the endpoint does not support transcription.
 */
export async function transcribeAudioBuffer(
  buffer: ArrayBuffer,
  filename: string,
  mime: string,
): Promise<string | null> {
  const ai = await getAiConfig()
  const endpointBase = (process.env.AI_TRANSCRIPTION_ENDPOINT?.trim() || ai.endpoint).replace(
    /\/$/,
    "",
  )
  const apiKey = process.env.AI_TRANSCRIPTION_API_KEY?.trim() || ai.apiKey
  const model = process.env.AI_TRANSCRIPTION_MODEL?.trim() || "whisper-1"

  if (!apiKey || !endpointBase) return null

  const form = new FormData()
  form.append("file", new File([buffer], filename, { type: mime }))
  form.append("model", model)

  try {
    const res = await fetch(`${endpointBase}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(60_000),
    })
    if (!res.ok) {
      const errText = await res.text().catch(() => "")
      console.warn(`[Telegram] Audio transcription failed (${res.status}):`, errText.slice(0, 200))
      return null
    }
    const data = (await res.json()) as { text?: string }
    return data.text?.trim() || null
  } catch (err) {
    console.warn("[Telegram] Audio transcription error:", err)
    return null
  }
}

export function escapeHtmlForTelegram(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
}

function escapeMarkdown(text: string): string {
  return text.replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, "\\$&")
}
