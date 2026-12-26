import { isPrivateAiAllowed } from "../ai/guard"
import { buildInboxSource, type InboxSource } from "../inbox/model"
import { captureToInbox } from "../inbox/service"
import { periodKeyForDate } from "../journal/periods"
import { resolveNextLunarOccurrences } from "../lunar/vietnameseLunar"
import { saveUpload } from "../media/storage"
import { createContent } from "../models/content"
import { createGoal } from "../models/goals"
import { appendDailyDiarySnippet } from "../models/journal"
import { createMemo, type MemoItem, type MemoMetadata } from "../models/memos"
import { createPerson, createScheduleItem, findPeopleByMentions } from "../models/relationships"
import { checkSlugAvailability } from "../models/slug"
import { combineDateAndTimeInput } from "../notes/metadata"
import { getNotesSettingsOrDefaults } from "../notes/settings"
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

/** Where a note captured from Telegram came from. Stamped on every one of them. */
function telegramSource(msg: TelegramIncomingMessage): InboxSource {
  return buildInboxSource("telegram", { from: msg.from?.first_name })
}

/** True when plain Telegram captures go to the Inbox (both switches are on). */
async function telegramGoesToInbox(): Promise<boolean> {
  const settings = await getNotesSettingsOrDefaults()
  return settings.inbox.enabled && settings.capture.telegramToInbox
}

interface TelegramNoteInput {
  content: string
  visibility?: "private" | "public"
  maturity?: Parameters<typeof createMemo>[0]["maturity"]
  space?: string | null
  metadata?: MemoMetadata
}

/**
 * Saves a note captured from Telegram, stamped with `metadata.source`.
 * It goes to the Inbox when the owner switched that on, unless the message
 * already says where it belongs (a Space, `#public`, or a command such as
 * /daily or /task): those keep going where they always went.
 */
async function saveTelegramNote(
  msg: TelegramIncomingMessage,
  input: TelegramNoteInput,
  options: { namesDestination?: boolean } = {},
): Promise<{ memo: MemoItem; inInbox: boolean }> {
  const namesDestination =
    options.namesDestination ||
    Boolean(input.space) ||
    input.visibility === "public" ||
    // A maturity hint means the owner already classified it; the Inbox would drop the hint.
    (input.maturity !== undefined && input.maturity !== "seedling")
  if (!namesDestination && (await telegramGoesToInbox())) {
    const result = await captureToInbox({
      kind: "telegram",
      content: input.content,
      from: msg.from?.first_name,
      metadata: input.metadata,
    })
    if (!result.ok) throw new Error(result.error)
    return { memo: result.memo, inInbox: result.inInbox }
  }
  const memo = await createMemo({
    content: input.content,
    visibility: input.visibility ?? "private",
    maturity: input.maturity ?? "seedling",
    space: input.space ?? null,
    metadata: { ...(input.metadata ?? {}), source: telegramSource(msg) },
  })
  return { memo, inInbox: false }
}

/** The link a reply points at: the Inbox for an Inbox item, the note itself otherwise. */
function noteLink(origin: string, saved: { memo: MemoItem; inInbox: boolean }): string {
  return saved.inInbox
    ? `<a href="${origin}/notes?view=inbox&amp;m_item=${saved.memo.id}">Open Inbox</a>`
    : `<a href="${origin}/notes/${saved.memo.id}">Open note</a>`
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

  const saved = await saveTelegramNote(msg, {
    content: markdownParts.join("\n\n"),
    visibility,
    maturity,
    space,
  })

  await sendTelegramMessage(
    msg.chat.id,
    saved.inInbox
      ? `📸 <b>Photo saved to the Inbox</b>\n${noteLink(origin, saved)}`
      : `📸 <b>Photo note saved</b> (${visibility})\n${noteLink(origin, saved)}`,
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

  // A voice note is private: it goes to the AI provider only when the owner allowed that.
  const mayTranscribe = await isPrivateAiAllowed()

  // Upload audio to R2 (best-effort) + transcribe in parallel
  const audioFile = new File([downloaded.buffer], downloaded.filename, { type: downloaded.mime })
  const [uploadedAsset, transcript] = await Promise.all([
    saveUpload(audioFile).catch((err) => {
      console.warn("[Telegram] Voice R2 upload skipped/failed:", err)
      return null
    }),
    mayTranscribe
      ? transcribeAudioBuffer(downloaded.buffer, downloaded.filename, downloaded.mime)
      : null,
  ])

  const caption = msg.caption?.trim() || ""
  const lines: string[] = []
  if (transcript) {
    lines.push(transcript)
  } else {
    lines.push(
      mayTranscribe
        ? "🎙️ Voice memo (transcription unavailable)"
        : "🎙️ Voice memo (not transcribed: the AI may not read private notes)",
    )
  }
  if (caption) lines.push(caption)
  if (uploadedAsset) {
    lines.push(`[🎙️ Audio recording](${uploadedAsset.cdnUrl})`)
  }
  lines.push("#voice")

  const saved = await saveTelegramNote(msg, { content: lines.join("\n\n") })

  const snippet = transcript
    ? `\n<i>${escapeHtmlForTelegram(transcript.slice(0, 180))}${transcript.length > 180 ? "…" : ""}</i>`
    : mayTranscribe
      ? "\n<i>(Saved without transcript — configure AI_API_KEY / AI_TRANSCRIPTION_MODEL to enable auto-transcription)</i>"
      : `\n<i>Not transcribed: “Allow AI to read my private notes” is off.</i> <a href="${origin}/notes/settings?section=ai">Switch it on in settings</a>`
  const keptPart = uploadedAsset
    ? ""
    : "\n<i>The recording could not be stored here, so keep this Telegram message.</i>"

  await sendTelegramMessage(
    msg.chat.id,
    `🎙️ <b>Voice note saved${saved.inInbox ? " to the Inbox" : ""}</b>${snippet}${keptPart}\n${noteLink(origin, saved)}`,
    { replyToMessageId: msg.message_id, parseMode: "HTML" },
  )
}

async function handleTextCapture(msg: TelegramIncomingMessage): Promise<void> {
  const origin = getSiteOrigin()
  const parsed = parseTelegramCaptureText(msg.text ?? "")
  if (!parsed) return

  if (parsed.kind === "help") {
    const toInbox = await telegramGoesToInbox()
    await sendTelegramMessage(msg.chat.id, buildTelegramHelpText({ toInbox }), {
      replyToMessageId: msg.message_id,
      parseMode: "HTML",
    })
    return
  }

  if (parsed.kind === "note") {
    const saved = await saveTelegramNote(msg, {
      content: parsed.content,
      visibility: parsed.visibility,
      maturity: parsed.maturity,
      space: parsed.space,
    })
    await sendTelegramMessage(
      msg.chat.id,
      saved.inInbox
        ? `📥 <b>Saved to the Inbox</b>\n${noteLink(origin, saved)}`
        : `📝 <b>Note saved</b> (${parsed.visibility} · ${parsed.maturity})\n${noteLink(origin, saved)}`,
      { replyToMessageId: msg.message_id, parseMode: "HTML" },
    )
    return
  }

  if (parsed.kind === "task") {
    // /task names its destination (the task list): it never waits in the Inbox.
    const due = parsed.dueDate
      ? combineDateAndTimeInput(parsed.dueDate, parsed.dueTime ?? "", "+07:00")
      : null
    const saved = await saveTelegramNote(
      msg,
      {
        content: parsed.content,
        space: parsed.space,
        metadata: {
          task: {
            enabled: true,
            status: "todo",
            ...(due ? { dueAt: due.isoOrDate, dueHasTime: due.hasTime } : {}),
            ...(parsed.priority ? { priority: parsed.priority } : {}),
          },
        },
      },
      { namesDestination: true },
    )
    const duePart = parsed.dueDate
      ? `\n⏰ Due ${parsed.dueDate}${parsed.dueTime ? ` ${parsed.dueTime}` : ""}`
      : ""
    const priorityPart = parsed.priority ? ` · ${parsed.priority}` : ""
    await sendTelegramMessage(
      msg.chat.id,
      `✅ <b>Task saved</b>${priorityPart}${duePart}\n<a href="${origin}/notes?view=tasks">Open tasks</a> · ${noteLink(origin, saved)}`,
      { replyToMessageId: msg.message_id, parseMode: "HTML" },
    )
    return
  }

  if (parsed.kind === "daily") {
    const today = getTodaySaigonDate()
    const contentWithTag = parsed.content.includes("#daily")
      ? parsed.content
      : `${parsed.content}\n\n#daily`
    // /daily names its destination (the daily log): it never waits in the Inbox.
    const { memo } = await saveTelegramNote(
      msg,
      { content: contentWithTag, visibility: parsed.visibility },
      { namesDestination: true },
    )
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
    const slugSource = parsed.quote.slice(0, 64) || parsed.author || "quote"
    const slug = await generateUniqueSlug(slugSource, "quote")

    const created = await createContent({
      type: "quote",
      slug,
      title: parsed.author ? parsed.author.slice(0, 180) : "",
      body: parsed.quote,
      status: "draft",
    })

    await sendTelegramMessage(
      msg.chat.id,
      `🗨️ <b>Draft quote saved</b>\n<a href="${origin}/dash/posts/${created.id}/edit">Edit in Dash</a>`,
      { replyToMessageId: msg.message_id, parseMode: "HTML" },
    )
    return
  }

  if (parsed.kind === "person") {
    const person = await createPerson({
      name: parsed.name,
      memoryCue: parsed.memoryCue,
      tags: parsed.tags,
    })
    const cueLine = person.memoryCue
      ? `\n<i>${escapeHtmlForTelegram(person.memoryCue.slice(0, 140))}</i>`
      : ""
    await sendTelegramMessage(
      msg.chat.id,
      `👤 <b>Contact saved:</b> ${escapeHtmlForTelegram(person.name)}${cueLine}\n<a href="${origin}/notes?view=people&person=${person.id}">Open in People</a>`,
      { replyToMessageId: msg.message_id, parseMode: "HTML" },
    )
    return
  }

  if (parsed.kind === "mr") {
    const dateStr = parsed.dateStr ?? getTodaySaigonDate()
    const matchedPeople = await findPeopleByMentions(parsed.mentions)
    const item = await createScheduleItem({
      kind: "mr",
      title: parsed.title,
      mrStatus: "confirmed",
      dateStr,
      startTime: parsed.startTime,
      personIds: matchedPeople.map((p) => p.id),
    })
    const timePart = item.startTime ? ` ${item.startTime}` : ""
    const withPart =
      matchedPeople.length > 0
        ? `\n👥 ${escapeHtmlForTelegram(matchedPeople.map((p) => p.name).join(", "))}`
        : ""
    await sendTelegramMessage(
      msg.chat.id,
      `🤝 <b>Appointment (MR) saved</b>\n${escapeHtmlForTelegram(item.title)}\n📅 ${dateStr}${timePart}${withPart}\n<a href="${origin}/notes?view=calendar&day=${dateStr}">Open in Calendar</a>`,
      { replyToMessageId: msg.message_id, parseMode: "HTML" },
    )
    return
  }

  if (parsed.kind === "event") {
    const todayStr = getTodaySaigonDate()
    const todayYear = Number.parseInt(todayStr.slice(0, 4), 10) || new Date().getFullYear()
    const matchedPeople = await findPeopleByMentions(parsed.mentions)

    let dateStr = parsed.solarDateStr
    let recurrence: "none" | "yearly_solar" | "yearly_lunar" = parsed.recurring
      ? "yearly_solar"
      : "none"
    let lunarLabel = ""

    if (parsed.lunarDay && parsed.lunarMonth) {
      recurrence = parsed.recurring ? "yearly_lunar" : "none"
      const occurrences = resolveNextLunarOccurrences({
        lunarMonth: parsed.lunarMonth,
        lunarDay: parsed.lunarDay,
        fromSolarYear: todayYear,
        count: 2,
      })
      const nextOcc = occurrences.find((o) => o.solarDateStr >= todayStr) ?? occurrences[0]
      dateStr = nextOcc?.solarDateStr ?? todayStr
      lunarLabel = ` (${String(parsed.lunarDay).padStart(2, "0")}/${String(parsed.lunarMonth).padStart(2, "0")} ÂL)`
    }

    const finalDateStr = dateStr ?? todayStr
    const item = await createScheduleItem({
      kind: "event",
      title: parsed.title,
      dateStr: finalDateStr,
      recurrence,
      lunarMonth: parsed.lunarMonth,
      lunarDay: parsed.lunarDay,
      personIds: matchedPeople.map((p) => p.id),
    })

    const repeatPart = recurrence !== "none" ? " · recurring yearly" : ""
    await sendTelegramMessage(
      msg.chat.id,
      `📅 <b>Event saved</b>\n${escapeHtmlForTelegram(item.title)}\n🗓️ ${finalDateStr}${lunarLabel}${repeatPart}\n<a href="${origin}/notes?view=calendar&day=${finalDateStr}">Open in Calendar</a>`,
      { replyToMessageId: msg.message_id, parseMode: "HTML" },
    )
    return
  }

  if (parsed.kind === "diary") {
    const today = getTodaySaigonDate()
    const timeStr = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date())
    await appendDailyDiarySnippet(today, `**${timeStr}** — ${parsed.content}`, {
      headline: parsed.headline,
      mood: parsed.mood,
    })
    const moodPart = parsed.mood ? ` · mood ${parsed.mood}/5` : ""
    await sendTelegramMessage(
      msg.chat.id,
      `📔 <b>Daily Diary updated</b> (${today}${moodPart})\n<a href="${origin}/notes?view=journal&horizon=day&period=${today}">Open Diary</a>`,
      { replyToMessageId: msg.message_id, parseMode: "HTML" },
    )
    return
  }

  if (parsed.kind === "goal") {
    const today = getTodaySaigonDate()
    const periodKey =
      parsed.periodKey ?? periodKeyForDate(parsed.horizon, today) ?? today.slice(0, 4)
    const created = await createGoal({
      title: parsed.title,
      horizon: parsed.horizon,
      periodKey,
      pillar: parsed.pillar,
    })
    await sendTelegramMessage(
      msg.chat.id,
      `🎯 <b>Goal created</b> (${created.periodKey} · #${created.pillar})\n${escapeHtmlForTelegram(created.title)}\nToken: <code>^${escapeHtmlForTelegram(created.slugKey)}</code>\n<a href="${origin}/notes?view=goals&goal=${created.id}">Open Goal</a>`,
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
