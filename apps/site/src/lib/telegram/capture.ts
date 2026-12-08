import { saveUpload } from "../media/storage"
import { createContent } from "../models/content"
import { createMemo } from "../models/memos"
import { checkSlugAvailability } from "../models/slug"
import { slugify } from "../slug"
import { unfurlUrl } from "../unfurl"
import {
  downloadTelegramFile,
  escapeHtmlForTelegram,
  sendTelegramMessage,
  transcribeAudioBuffer,
} from "./bot"
import { buildTelegramHelpText, parseTelegramCaptureText } from "./commands"

export interface TelegramPhotoSize {
  file_id: string
  width?: number
  height?: number
  file_size?: number
}

export interface TelegramVoice {
  file_id: string
  duration?: number
  mime_type?: string
  file_size?: number
}

export interface TelegramAudio {
  file_id: string
  duration?: number
  file_name?: string
  mime_type?: string
  file_size?: number
}

export interface TelegramDocument {
  file_id: string
  file_name?: string
  mime_type?: string
  file_size?: number
}

export interface TelegramIncomingMessage {
  message_id: number
  chat: { id: number }
  from?: { id: number; first_name?: string }
  text?: string
  caption?: string
  photo?: TelegramPhotoSize[]
  voice?: TelegramVoice
  audio?: TelegramAudio
  document?: TelegramDocument
}

function getSiteOrigin(): string {
  return (process.env.APP_URL?.trim() || "https://anh.pw").replace(/\/$/, "")
}

async function generateUniqueSlug(baseText: string, prefix: string): Promise<string> {
  const raw = slugify(baseText).slice(0, 56) || `${prefix}-${Date.now().toString(36)}`
  const check = await checkSlugAvailability(raw)
  if (check.ok) return check.slug
  const suffix = crypto.randomUUID().slice(0, 6)
  return `${raw.slice(0, 48)}-${suffix}`
}

function getTodaySaigonDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}

async function handlePhotoCapture(msg: TelegramIncomingMessage): Promise<void> {
  const origin = getSiteOrigin()
  const largestPhoto = msg.photo?.[msg.photo.length - 1]
  const docImage = msg.document?.mime_type?.startsWith("image/") ? msg.document : null
  const fileId = largestPhoto?.file_id ?? docImage?.file_id
  if (!fileId) return

  const downloaded = await downloadTelegramFile(fileId, {
    fallbackFilename: docImage?.file_name || `telegram-${msg.message_id}.jpg`,
    fallbackMime: docImage?.mime_type || "image/jpeg",
  })

  const file = new File([downloaded.buffer], downloaded.filename, { type: downloaded.mime })
  const asset = await saveUpload(file)
  if (!asset) {
    throw new Error("Failed to save uploaded image asset.")
  }

  const captionParsed = msg.caption ? parseTelegramCaptureText(msg.caption) : null
  const captionText =
    captionParsed && (captionParsed.kind === "note" || captionParsed.kind === "daily")
      ? captionParsed.content
      : (msg.caption?.trim() ?? "")
  const visibility =
    captionParsed && (captionParsed.kind === "note" || captionParsed.kind === "daily")
      ? captionParsed.visibility
      : "private"
  const maturity = captionParsed?.kind === "note" ? captionParsed.maturity : "seedling"
  const space = captionParsed?.kind === "note" ? captionParsed.space : null

  const alt = captionText.slice(0, 80).replace(/[[\]\r\n]/g, " ") || "Photo"
  const markdownParts = [captionText, `![${alt}](${asset.cdnUrl})`].filter(Boolean)

  const memo = await createMemo({
    content: markdownParts.join("\n\n"),
    visibility,
    maturity,
    space,
  })

  await sendTelegramMessage(
    msg.chat.id,
    `📸 <b>Photo note saved</b> (${visibility})\n<a href="${origin}/notes/${memo.id}">Open note</a>`,
    { replyToMessageId: msg.message_id, parseMode: "HTML" },
  )
}

async function handleVoiceCapture(msg: TelegramIncomingMessage): Promise<void> {
  const origin = getSiteOrigin()
  const voice = msg.voice ?? msg.audio
  if (!voice?.file_id) return

  const fallbackFilename = msg.audio?.file_name || `telegram-voice-${msg.message_id}.ogg`
  const downloaded = await downloadTelegramFile(voice.file_id, {
    fallbackFilename,
    fallbackMime: voice.mime_type || "audio/ogg",
  })

  // Upload audio to R2 (best-effort) + transcribe in parallel
  const audioFile = new File([downloaded.buffer], downloaded.filename, { type: downloaded.mime })
  const [uploadedAsset, transcript] = await Promise.all([
    saveUpload(audioFile).catch((err) => {
      console.warn("[Telegram] Voice R2 upload skipped/failed:", err)
      return null
    }),
    transcribeAudioBuffer(downloaded.buffer, downloaded.filename, downloaded.mime),
  ])

  const caption = msg.caption?.trim() || ""
  const lines: string[] = []
  if (transcript) {
    lines.push(transcript)
  } else {
    lines.push("🎙️ Voice memo (transcription unavailable)")
  }
  if (caption) lines.push(caption)
  if (uploadedAsset) {
    lines.push(`[🎙️ Audio recording](${uploadedAsset.cdnUrl})`)
  }
  lines.push("#voice")

  const memo = await createMemo({
    content: lines.join("\n\n"),
    visibility: "private",
    maturity: "seedling",
  })

  const snippet = transcript
    ? `\n<i>${escapeHtmlForTelegram(transcript.slice(0, 180))}${transcript.length > 180 ? "…" : ""}</i>`
    : "\n<i>(Saved without transcript — configure AI_API_KEY / AI_TRANSCRIPTION_MODEL to enable auto-transcription)</i>"

  await sendTelegramMessage(
    msg.chat.id,
    `🎙️ <b>Voice note saved</b>${snippet}\n<a href="${origin}/notes/${memo.id}">Open note</a>`,
    { replyToMessageId: msg.message_id, parseMode: "HTML" },
  )
}

async function handleTextCapture(msg: TelegramIncomingMessage): Promise<void> {
  const origin = getSiteOrigin()
  const parsed = parseTelegramCaptureText(msg.text ?? "")
  if (!parsed) return

  if (parsed.kind === "help") {
    await sendTelegramMessage(msg.chat.id, buildTelegramHelpText(), {
      replyToMessageId: msg.message_id,
      parseMode: "HTML",
    })
    return
  }

  if (parsed.kind === "note") {
    const memo = await createMemo({
      content: parsed.content,
      visibility: parsed.visibility,
      maturity: parsed.maturity,
      space: parsed.space,
    })
    await sendTelegramMessage(
      msg.chat.id,
      `📝 <b>Note saved</b> (${parsed.visibility} · ${parsed.maturity})\n<a href="${origin}/notes/${memo.id}">Open note</a>`,
      { replyToMessageId: msg.message_id, parseMode: "HTML" },
    )
    return
  }

  if (parsed.kind === "daily") {
    const today = getTodaySaigonDate()
    const contentWithTag = parsed.content.includes("#daily")
      ? parsed.content
      : `${parsed.content}\n\n#daily`
    const memo = await createMemo({
      content: contentWithTag,
      visibility: parsed.visibility,
      maturity: "seedling",
    })
    await sendTelegramMessage(
      msg.chat.id,
      `📅 <b>Daily entry saved</b> (${today})\n<a href="${origin}/notes/${memo.id}">Open note</a>`,
      { replyToMessageId: msg.message_id, parseMode: "HTML" },
    )
    return
  }

  if (parsed.kind === "link") {
    let title = parsed.url
    let description = ""
    try {
      const meta = await unfurlUrl(parsed.url)
      if (meta.title?.trim()) title = meta.title.trim()
      if (meta.description?.trim()) description = meta.description.trim()
    } catch (err) {
      console.warn("[Telegram] URL unfurl failed, saving with raw URL:", err)
    }

    const slug = await generateUniqueSlug(title, "link")
    const summary = parsed.commentary || description || undefined
    const body = parsed.commentary
      ? `${parsed.commentary}\n\nSource: ${parsed.url}`
      : description
        ? `${description}\n\nSource: ${parsed.url}`
        : ""

    const created = await createContent({
      type: "link",
      slug,
      title: title.slice(0, 180),
      summary: summary?.slice(0, 300),
      body,
      externalUrl: parsed.url,
      status: "draft",
    })

    await sendTelegramMessage(
      msg.chat.id,
      `🔗 <b>Draft link saved</b>\n${escapeHtmlForTelegram(created.title)}\n<a href="${origin}/dash/posts/${created.id}/edit">Edit in Dash</a>`,
      { replyToMessageId: msg.message_id, parseMode: "HTML" },
    )
    return
  }

  if (parsed.kind === "quote") {
    const quoteTitle = parsed.author
      ? `${parsed.quote.slice(0, 64)}${parsed.quote.length > 64 ? "…" : ""} — ${parsed.author}`
      : parsed.quote.slice(0, 80)
    const slug = await generateUniqueSlug(quoteTitle, "quote")
    const blockquote = parsed.quote
      .split(/\r?\n/)
      .map((line) => `> ${line}`)
      .join("\n")
    const body = parsed.author ? `${blockquote}\n\n— ${parsed.author}` : blockquote

    const created = await createContent({
      type: "quote",
      slug,
      title: quoteTitle.slice(0, 180),
      summary: parsed.author ? `— ${parsed.author}` : undefined,
      body,
      status: "draft",
    })

    await sendTelegramMessage(
      msg.chat.id,
      `🗨️ <b>Draft quote saved</b>\n<a href="${origin}/dash/posts/${created.id}/edit">Edit in Dash</a>`,
      { replyToMessageId: msg.message_id, parseMode: "HTML" },
    )
  }
}

/** Main entry point for owner-only Telegram quick-capture messages. */
export async function handleTelegramCaptureMessage(msg: TelegramIncomingMessage): Promise<void> {
  try {
    if (msg.photo?.length || msg.document?.mime_type?.startsWith("image/")) {
      await handlePhotoCapture(msg)
      return
    }

    if (msg.voice || msg.audio) {
      await handleVoiceCapture(msg)
      return
    }

    if (msg.text?.trim()) {
      await handleTextCapture(msg)
      return
    }
  } catch (err) {
    console.error("[Telegram Capture] Failed:", err)
    const errMsg = err instanceof Error ? err.message : "Unknown error"
    await sendTelegramMessage(
      msg.chat.id,
      `⚠️ Capture failed: ${escapeHtmlForTelegram(errMsg.slice(0, 200))}`,
      { replyToMessageId: msg.message_id, parseMode: "HTML" },
    )
  }
}
