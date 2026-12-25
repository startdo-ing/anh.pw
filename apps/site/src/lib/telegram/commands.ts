import { type GoalHorizon, type GoalPillar, isGoalPillar } from "../goals/goalHelpers"
import { findDatePhrase } from "../inbox/dates"
import type { MemoMaturity } from "../knowledge/refs"
import { parseIsoDateParts } from "../lunar/vietnameseLunar"
import type { TaskPriority } from "../notes/metadata"

export type TelegramCaptureCommand =
  | { kind: "help" }
  | {
      kind: "note"
      content: string
      visibility: "private" | "public"
      maturity: MemoMaturity
      space: string | null
    }
  | {
      kind: "daily"
      content: string
      visibility: "private" | "public"
    }
  | {
      kind: "task"
      content: string
      space: string | null
      /** YYYY-MM-DD, read from the text ("mai", "thứ sáu", "next Friday", "2026-12-31"). */
      dueDate: string | null
      /** HH:MM, when a time was written too. */
      dueTime: string | null
      priority: TaskPriority | null
    }
  | {
      kind: "link"
      url: string
      commentary: string
    }
  | {
      kind: "quote"
      quote: string
      author: string | null
    }
  | {
      kind: "person"
      name: string
      memoryCue: string
      tags: string[]
    }
  | {
      kind: "mr"
      dateStr: string | null
      startTime: string | null
      title: string
      mentions: string[]
    }
  | {
      kind: "event"
      solarDateStr: string | null
      lunarDay: number | null
      lunarMonth: number | null
      recurring: boolean
      title: string
      mentions: string[]
    }
  | {
      kind: "diary"
      content: string
      headline: string | null
      mood: number | null
    }
  | {
      kind: "goal"
      horizon: GoalHorizon
      periodKey: string | null
      pillar: GoalPillar
      title: string
    }

const URL_REGEX = /https?:\/\/[^\s<>()]+/i

function extractNoteDirectives(raw: string): {
  content: string
  visibility: "private" | "public"
  maturity: MemoMaturity
  space: string | null
} {
  let visibility: "private" | "public" = "private"
  let maturity: MemoMaturity = "seedling"
  let space: string | null = null

  let text = raw.trim()

  // Visibility flag: #public (preserve line breaks)
  if (/(?:^|\s)#public(?=\s|$)/i.test(text)) {
    visibility = "public"
    text = text.replace(/(^|[ \t])#public(?=[ \t]|$|\r?\n)/gim, "$1")
  }

  // Maturity hints: #seedling | #budding | #evergreen
  if (/(?:^|\s)#evergreen(?=\s|$)/i.test(text)) {
    maturity = "evergreen"
    text = text.replace(/(^|[ \t])#evergreen(?=[ \t]|$|\r?\n)/gim, "$1")
  } else if (/(?:^|\s)#budding(?=\s|$)/i.test(text)) {
    maturity = "budding"
    text = text.replace(/(^|[ \t])#budding(?=[ \t]|$|\r?\n)/gim, "$1")
  } else if (/(?:^|\s)#seedling(?=\s|$)/i.test(text)) {
    maturity = "seedling"
    text = text.replace(/(^|[ \t])#seedling(?=[ \t]|$|\r?\n)/gim, "$1")
  }

  // Optional space directive: space:work
  const spaceMatch = text.match(/(^|[ \t])space:([a-zA-Z0-9_-]+)(?=[ \t]|$|\r?\n)/im)
  if (spaceMatch?.[2]) {
    space = spaceMatch[2].trim()
    text = text.replace(spaceMatch[0], spaceMatch[1] ?? "")
  }

  const cleaned = text
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  return { content: cleaned, visibility, maturity, space }
}

/**
 * Parse `/quote "text" — Author`, `/quote "text" - Author`, or `/quote text\n— Author`.
 */
export function parseQuotePayload(raw: string): { quote: string; author: string | null } {
  const trimmed = raw.trim()
  if (!trimmed) return { quote: "", author: null }

  // Pattern 1: "Quoted text" — Author  (supports straight or curly quotes)
  const quotedMatch = trimmed.match(/^[""“]([\s\S]+?)[""”]\s*(?:(?:—|--|-|~)\s*(.+))?$/)
  if (quotedMatch?.[1]) {
    return {
      quote: quotedMatch[1].trim(),
      author: quotedMatch[2]?.trim() || null,
    }
  }

  // Pattern 2: text — Author  or multiline with — Author on last line
  const dashSplit = trimmed.match(/^([\s\S]+?)\s+(?:—|--)\s+([^\n]+)$/)
  if (dashSplit?.[1] && dashSplit?.[2]) {
    return {
      quote: dashSplit[1].trim().replace(/^[""“]|[""”]$/g, ""),
      author: dashSplit[2].trim(),
    }
  }

  const lines = trimmed.split(/\r?\n/)
  const lastLine = lines[lines.length - 1]?.trim() ?? ""
  if (lines.length > 1 && /^(?:—|--|-|~)\s*\S+/.test(lastLine)) {
    return {
      quote: lines
        .slice(0, -1)
        .join("\n")
        .trim()
        .replace(/^[""“]|[""”]$/g, ""),
      author: lastLine.replace(/^(?:—|--|-|~)\s*/, "").trim(),
    }
  }

  return { quote: trimmed, author: null }
}

/**
 * Parse `/link <url> [commentary]`.
 */
export function parseLinkPayload(raw: string): { url: string | null; commentary: string } {
  const trimmed = raw.trim()
  const match = trimmed.match(URL_REGEX)
  if (!match) return { url: null, commentary: trimmed }
  const url = match[0].replace(/[),.;]+$/, "")
  const commentary = trimmed
    .replace(match[0], "")
    .replace(/\s{2,}/g, " ")
    .trim()
  return { url, commentary }
}

function extractMentions(text: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const match of text.matchAll(/(?:^|\s)@([\p{L}\p{N}_.-]+)/gu)) {
    const token = match[1]?.trim()
    if (!token) continue
    const lower = token.toLowerCase()
    if (seen.has(lower)) continue
    seen.add(lower)
    out.push(token)
  }
  return out
}

export function parsePersonPayload(raw: string): {
  name: string
  memoryCue: string
  tags: string[]
} | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const [rawName, ...restParts] = trimmed.split("|")
  const name = (rawName ?? "").trim()
  if (!name) return null

  const restRaw = restParts.join("|").trim()
  const tags: string[] = []
  const seenTags = new Set<string>()
  const cueWithoutTags = restRaw
    .replace(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu, (_m, tag: string) => {
      const clean = tag.toLowerCase()
      if (clean && !seenTags.has(clean)) {
        seenTags.add(clean)
        tags.push(clean)
      }
      return ""
    })
    .replace(/\s{2,}/g, " ")
    .trim()

  return { name, memoryCue: cueWithoutTags, tags }
}

export function parseMrPayload(raw: string): {
  dateStr: string | null
  startTime: string | null
  title: string
  mentions: string[]
} | null {
  let rest = raw.trim()
  if (!rest) return null

  let dateStr: string | null = null
  let startTime: string | null = null

  const dateMatch = rest.match(/^(\d{4}-\d{2}-\d{2})(?:\s+|$)/)
  if (dateMatch?.[1]) {
    if (!parseIsoDateParts(dateMatch[1])) return null
    dateStr = dateMatch[1]
    rest = rest.slice(dateMatch[0].length).trim()
  }

  const timeMatch = rest.match(/^([01]?\d|2[0-3]):([0-5]\d)(?:\s+|$)/)
  if (timeMatch?.[1] && timeMatch[2]) {
    startTime = `${timeMatch[1].padStart(2, "0")}:${timeMatch[2]}`
    rest = rest.slice(timeMatch[0].length).trim()
  }

  const title = rest.trim()
  if (!title) return null

  return {
    dateStr,
    startTime,
    title,
    mentions: extractMentions(title),
  }
}

export function parseEventPayload(raw: string): {
  solarDateStr: string | null
  lunarDay: number | null
  lunarMonth: number | null
  recurring: boolean
  title: string
  mentions: string[]
} | null {
  let rest = raw.trim()
  if (!rest) return null

  let recurring = false
  if (/(?:^|\s)#(?:yearly|annual|repeat)(?=\s|$)/i.test(rest)) {
    recurring = true
    rest = rest.replace(/(?:^|\s)#(?:yearly|annual|repeat)(?=\s|$)/gi, " ").trim()
  }

  let solarDateStr: string | null = null
  let lunarDay: number | null = null
  let lunarMonth: number | null = null

  const lunarMatch = rest.match(
    /^(\d{1,2})\/(\d{1,2})\s*(?:âl|al|âm(?:\s+lịch)?|am(?:\s+lich)?|lunar)(?:\s+|$)/i,
  )
  if (lunarMatch?.[1] && lunarMatch[2]) {
    const d = Number.parseInt(lunarMatch[1], 10)
    const m = Number.parseInt(lunarMatch[2], 10)
    if (d >= 1 && d <= 30 && m >= 1 && m <= 12) {
      lunarDay = d
      lunarMonth = m
      rest = rest.slice(lunarMatch[0].length).trim()
    }
  } else {
    const solarMatch = rest.match(/^(\d{4}-\d{2}-\d{2})(?:\s+|$)/)
    if (solarMatch?.[1]) {
      if (!parseIsoDateParts(solarMatch[1])) return null
      solarDateStr = solarMatch[1]
      rest = rest.slice(solarMatch[0].length).trim()
    }
  }

  const title = rest.replace(/\s{2,}/g, " ").trim()
  if (!title || (!solarDateStr && (!lunarDay || !lunarMonth))) return null

  return {
    solarDateStr,
    lunarDay,
    lunarMonth,
    recurring,
    title,
    mentions: extractMentions(title),
  }
}

export function parseDiaryPayload(raw: string): {
  content: string
  headline: string | null
  mood: number | null
} | null {
  let rest = raw.trim()
  if (!rest) return null

  let mood: number | null = null
  const moodMatch = rest.match(/(?:^|\s)mood:([1-5])(?=\s|$)/i)
  if (moodMatch?.[1]) {
    mood = Number.parseInt(moodMatch[1], 10)
    rest = rest.replace(moodMatch[0], " ").trim()
  }

  let headline: string | null = null
  const hlMatch = rest.match(/^hl:\s*([^|\r\n]+)(?:\|\s*([\s\S]*))?$/i)
  if (hlMatch?.[1]) {
    headline = hlMatch[1].trim()
    rest = (hlMatch[2] ?? "").trim()
  }

  const content = rest.replace(/[ \t]{2,}/g, " ").trim()
  if (!content && !headline) return null

  return {
    content: content || headline || "",
    headline,
    mood,
  }
}

export function parseGoalPayload(raw: string): {
  horizon: GoalHorizon
  periodKey: string | null
  pillar: GoalPillar
  title: string
} | null {
  let rest = raw.trim()
  if (!rest) return null

  let horizon: GoalHorizon = "quarter"
  let periodKey: string | null = null

  const quarterMatch = rest.match(/^((?:19|20)\d{2}-Q[1-4])(?:\s+|$)/i)
  const monthMatch = !quarterMatch
    ? rest.match(/^((?:19|20)\d{2}-(?:0[1-9]|1[0-2]))(?:\s+|$)/)
    : null
  const yearMatch = !quarterMatch && !monthMatch ? rest.match(/^(20[2-9]\d)(?:\s+|$)/) : null

  if (quarterMatch?.[1]) {
    horizon = "quarter"
    periodKey = quarterMatch[1].toUpperCase()
    rest = rest.slice(quarterMatch[0].length).trim()
  } else if (monthMatch?.[1]) {
    horizon = "month"
    periodKey = monthMatch[1]
    rest = rest.slice(monthMatch[0].length).trim()
  } else if (yearMatch?.[1]) {
    horizon = "year"
    periodKey = yearMatch[1]
    rest = rest.slice(yearMatch[0].length).trim()
  }

  let pillar: GoalPillar = "craft"
  rest = rest
    .replace(
      /(?:^|\s)#(health|craft|relationships|finance|mind|play)(?=\s|$)/gi,
      (_m, tag: string) => {
        const lower = tag.toLowerCase()
        if (isGoalPillar(lower)) pillar = lower
        return " "
      },
    )
    .replace(/\s{2,}/g, " ")
    .trim()

  if (!rest) return null
  return { horizon, periodKey, pillar, title: rest }
}

function todayKeyInSaigon(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
}

/**
 * Parse `/task Text [date words] [!high] [space:name]`.
 * The due date is read from the text in Vietnamese or English and left in it:
 * "Nộp báo cáo thứ sáu", "Call the bank tomorrow at 3pm", "Gia hạn tên miền 2026-12-31".
 */
export function parseTaskPayload(
  raw: string,
  todayKey: string = todayKeyInSaigon(),
): {
  content: string
  space: string | null
  dueDate: string | null
  dueTime: string | null
  priority: TaskPriority | null
} | null {
  let priority: TaskPriority | null = null
  const withoutPriority = raw.replace(
    /(^|[ \t])!(urgent|high|medium|low)(?=[ \t]|$|\r?\n)/gi,
    (_match, lead: string, level: string) => {
      priority = level.toLowerCase() as TaskPriority
      return lead
    },
  )
  const note = extractNoteDirectives(withoutPriority)
  if (!note.content) return null
  const date = findDatePhrase(note.content, todayKey)
  return {
    content: note.content,
    space: note.space,
    dueDate: date?.date ?? null,
    dueTime: date?.time ?? null,
    priority,
  }
}

/**
 * Parse an incoming Telegram text message into a structured capture command.
 * `options.todayKey` (YYYY-MM-DD in the notes time zone) anchors relative dates; it defaults to today.
 */
export function parseTelegramCaptureText(
  rawText: string,
  options: { todayKey?: string } = {},
): TelegramCaptureCommand | null {
  const text = rawText.trim()
  if (!text) return null

  // Match optional /command(@botname)?
  const cmdMatch = text.match(/^\/([a-zA-Z0-9_]+)(?:@[a-zA-Z0-9_]+)?(?:\s+([\s\S]*))?$/)
  if (!cmdMatch) {
    const note = extractNoteDirectives(text)
    if (!note.content) return null
    return { kind: "note", ...note }
  }

  const cmd = (cmdMatch[1] ?? "").toLowerCase()
  const arg = (cmdMatch[2] ?? "").trim()

  if (cmd === "help" || cmd === "start") {
    return { kind: "help" }
  }

  if (cmd === "note" || cmd === "memo") {
    const note = extractNoteDirectives(arg)
    if (!note.content) return null
    return { kind: "note", ...note }
  }

  if (cmd === "daily") {
    const note = extractNoteDirectives(arg)
    if (!note.content) return null
    return { kind: "daily", content: note.content, visibility: note.visibility }
  }

  if (cmd === "task" || cmd === "todo") {
    const parsed = parseTaskPayload(arg, options.todayKey)
    if (!parsed) return null
    return { kind: "task", ...parsed }
  }

  if (cmd === "link") {
    const parsed = parseLinkPayload(arg)
    if (!parsed.url) return null
    return { kind: "link", url: parsed.url, commentary: parsed.commentary }
  }

  if (cmd === "quote") {
    const parsed = parseQuotePayload(arg)
    if (!parsed.quote) return null
    return { kind: "quote", quote: parsed.quote, author: parsed.author }
  }

  if (cmd === "person" || cmd === "contact") {
    const parsed = parsePersonPayload(arg)
    if (!parsed) return null
    return { kind: "person", ...parsed }
  }

  if (cmd === "mr" || cmd === "meet" || cmd === "appt") {
    const parsed = parseMrPayload(arg)
    if (!parsed) return null
    return { kind: "mr", ...parsed }
  }

  if (cmd === "event" || cmd === "ev") {
    const parsed = parseEventPayload(arg)
    if (!parsed) return null
    return { kind: "event", ...parsed }
  }

  if (cmd === "diary" || cmd === "journal") {
    const parsed = parseDiaryPayload(arg)
    if (!parsed) return null
    return { kind: "diary", ...parsed }
  }

  if (cmd === "goal") {
    const parsed = parseGoalPayload(arg)
    if (!parsed) return null
    return { kind: "goal", ...parsed }
  }

  // Unknown command: treat whole text as a note if non-empty
  const fallback = extractNoteDirectives(text)
  return fallback.content ? { kind: "note", ...fallback } : null
}

/** `toInbox`: plain captures go to the Inbox (the owner's setting), not straight to the timeline. */
export function buildTelegramHelpText(options: { toInbox?: boolean } = {}): string {
  const plain = options.toInbox
    ? [
        "• <b>Plain text</b> → goes to your Inbox to sort later (add <code>space:name</code> or <code>#public</code> to file it straight away; <code>#budding</code>, <code>#evergreen</code> set maturity)",
        "• <b>Photo / Image</b> → uploads to R2 and saves to the Inbox with its caption",
        "• <b>Voice memo</b> → transcribes audio and saves to the Inbox",
      ]
    : [
        "• <b>Plain text</b> → saves a private note (add <code>#public</code>, <code>#budding</code>, <code>#evergreen</code>, or <code>space:name</code>)",
        "• <b>Photo / Image</b> → uploads to R2 and saves as a note with caption",
        "• <b>Voice memo</b> → transcribes audio and saves as a draft note",
      ]
  return [
    "<b>anh.pw Quick-Capture Bot</b>",
    "",
    ...plain,
    "• <code>/note &lt;text&gt;</code> → save a note",
    "• <code>/task &lt;text&gt; [!high] [space:name]</code> → add a task; a date in the text (<i>mai</i>, <i>thứ sáu</i>, <i>tomorrow</i>, <i>2026-12-31</i>) becomes its due date",
    "• <code>/daily &lt;text&gt;</code> → save a daily log entry",
    "• <code>/link &lt;url&gt; [note]</code> → unfurl URL and save as a draft link",
    '• <code>/quote "text" — Author</code> → save a draft quote',
    "• <code>/person Name | memory cue #tag</code> → add a contact",
    "• <code>/mr [YYYY-MM-DD] [HH:MM] Title @Name</code> → create an appointment (MR)",
    "• <code>/event YYYY-MM-DD|DD/MM ÂL Title [#yearly]</code> → add a Solar or Lunar event",
    "• <code>/diary [hl: Highlight |] text [mood:1-5]</code> → append to today's Daily Diary",
    "• <code>/goal [YYYY-Qq|YYYY] Title [#pillar]</code> → add a personal goal",
    "• <code>/help</code> → show this message",
  ].join("\n")
}
