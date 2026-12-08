import type { MemoMaturity } from "../knowledge/refs"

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
      kind: "link"
      url: string
      commentary: string
    }
  | {
      kind: "quote"
      quote: string
      author: string | null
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

/**
 * Parse an incoming Telegram text message into a structured capture command.
 */
export function parseTelegramCaptureText(rawText: string): TelegramCaptureCommand | null {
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

  // Unknown command: treat whole text as a note if non-empty
  const fallback = extractNoteDirectives(text)
  return fallback.content ? { kind: "note", ...fallback } : null
}

export function buildTelegramHelpText(): string {
  return [
    "<b>anh.pw Quick-Capture Bot</b>",
    "",
    "• <b>Plain text</b> → saves a private note (add <code>#public</code>, <code>#budding</code>, <code>#evergreen</code>, or <code>space:name</code>)",
    "• <b>Photo / Image</b> → uploads to R2 and saves as a note with caption",
    "• <b>Voice memo</b> → transcribes audio and saves as a draft note",
    "• <code>/note &lt;text&gt;</code> → save a note",
    "• <code>/daily &lt;text&gt;</code> → save a daily log entry",
    "• <code>/link &lt;url&gt; [note]</code> → unfurl URL and save as a draft link",
    '• <code>/quote "text" — Author</code> → save a draft quote',
    "• <code>/help</code> → show this message",
  ].join("\n")
}
