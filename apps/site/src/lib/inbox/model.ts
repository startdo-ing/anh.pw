/**
 * The Inbox model. A captured note is an ordinary private note that carries
 *
 *   metadata.inbox  = true
 *   metadata.source = { kind, at, url?, title?, from? }
 *
 * `listMemos` leaves such notes out of every list until they are filed; filing
 * clears the flag (`metadata.inbox = false`) and keeps `source` as provenance.
 *
 * Pure (no database imports): safe to import from Svelte components.
 */

export const INBOX_SOURCE_KINDS = [
  "share",
  "clipper",
  "email",
  "telegram",
  "voice",
  "photo",
  "api",
  // Typed straight into the Inbox composer.
  "manual",
] as const

export type InboxSourceKind = (typeof INBOX_SOURCE_KINDS)[number]

export interface InboxSource {
  kind: InboxSourceKind
  /** ISO timestamp of the capture. */
  at: string
  /** Page the capture came from (http/https only). */
  url?: string
  /** Page title or mail subject. One line. */
  title?: string
  /** Sender (mail address, chat name). One line. */
  from?: string
}

/**
 * Dispatched on `window` by the Inbox view whenever the number of waiting items
 * changes (detail: `{ count: number }`), for a badge on the Inbox tab.
 * `GET /api/notes/inbox/count` gives the same number when the view is not open.
 */
export const INBOX_COUNT_EVENT = "anh:inbox-count"

export const INBOX_MAX_TEXT = 20_000
export const INBOX_MAX_TITLE = 300
export const INBOX_MAX_URL = 2_000
export const INBOX_MAX_FROM = 200

const SOURCE_KIND_SET = new Set<string>(INBOX_SOURCE_KINDS)

export function isInboxSourceKind(value: unknown): value is InboxSourceKind {
  return typeof value === "string" && SOURCE_KIND_SET.has(value)
}

/** Collapses every run of whitespace and control characters into one space. */
export function oneLine(value: unknown, max: number): string {
  if (typeof value !== "string") return ""
  return (
    value
      // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point
      .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max)
      .trim()
  )
}

/** Multi-line text: normalised newlines, no control characters, capped. */
export function cleanText(value: unknown, max: number = INBOX_MAX_TEXT): string {
  if (typeof value !== "string") return ""
  return (
    value
      .replace(/\r\n?/g, "\n")
      // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
      // The lookbehind keeps a long run of spaces linear: only its first character can match.
      .replace(/(?<![ \t])[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, max)
      .trim()
  )
}

/** An absolute http(s) URL without credentials, or `null`. */
export function cleanHttpUrl(value: unknown, max: number = INBOX_MAX_URL): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > max || /\s/.test(trimmed)) return null
  try {
    const url = new URL(trimmed)
    if (url.protocol !== "http:" && url.protocol !== "https:") return null
    if (url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}

/** Reduces anything to a valid source, or `null` when it has no known kind. */
export function sanitizeInboxSource(raw: unknown): InboxSource | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  if (!isInboxSourceKind(record.kind)) return null
  const atMs = typeof record.at === "string" ? Date.parse(record.at) : Number.NaN
  const source: InboxSource = {
    kind: record.kind,
    at: Number.isFinite(atMs) ? new Date(atMs).toISOString() : new Date(0).toISOString(),
  }
  const url = cleanHttpUrl(record.url)
  if (url) source.url = url
  const title = oneLine(record.title, INBOX_MAX_TITLE)
  if (title) source.title = title
  const from = oneLine(record.from, INBOX_MAX_FROM)
  if (from) source.from = from
  return source
}

export function buildInboxSource(
  kind: InboxSourceKind,
  fields: { url?: unknown; title?: unknown; from?: unknown } = {},
  now: Date = new Date(),
): InboxSource {
  return sanitizeInboxSource({ ...fields, kind, at: now.toISOString() }) as InboxSource
}

/** The metadata a new capture starts with. */
export function inboxMetadata(source: InboxSource): { inbox: true; source: InboxSource } {
  return { inbox: true, source }
}

/** True while a note is still waiting in the Inbox. */
export function isInboxMemo(memo: { metadata?: unknown } | null | undefined): boolean {
  const metadata = memo?.metadata
  return (
    metadata !== null &&
    typeof metadata === "object" &&
    (metadata as Record<string, unknown>).inbox === true
  )
}

export function readInboxSource(metadata: unknown): InboxSource | null {
  if (metadata === null || typeof metadata !== "object") return null
  return sanitizeInboxSource((metadata as Record<string, unknown>).source)
}

/** Lower-case, accents removed, `đ` → `d`. One output character per input character. */
export function foldText(value: string): string {
  let out = ""
  for (const char of value.normalize("NFC")) {
    const lower = char.toLowerCase()
    if (lower === "đ") {
      out += "d"
      continue
    }
    const base = lower.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    // Keep positions aligned with the input: exactly as many UTF-16 units as `char`.
    out += base.length === char.length ? base : base.slice(0, char.length).padEnd(char.length, " ")
  }
  return out
}

const URL_IN_TEXT_RE = /https?:\/\/[^\s<>()[\]"'`]+/gi

/** Every http(s) URL in a text, in order, without trailing punctuation, de-duplicated. */
export function extractUrls(text: string, max = 8): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const match of text.matchAll(URL_IN_TEXT_RE)) {
    const clean = cleanHttpUrl(match[0].replace(/[),.;:!?…]+$/, ""))
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
    if (out.length >= max) break
  }
  return out
}

const MEDIA_PATH_RE =
  /\.(?:png|jpe?g|gif|webp|avif|svg|bmp|heic|mp3|m4a|aac|wav|ogg|oga|opus|webm|mp4|mov|pdf)$/i

/**
 * The pages a note links to: its URLs without embedded pictures (`![…](…)`)
 * and without direct links to pictures, recordings and files.
 */
export function extractLinkUrls(text: string, max = 8): string[] {
  const withoutImages = text.replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
  return extractUrls(withoutImages, max * 3)
    .filter((url) => {
      try {
        return !MEDIA_PATH_RE.test(new URL(url).pathname)
      } catch {
        return false
      }
    })
    .slice(0, max)
}

/** The text with every URL replaced by spaces of the same length (positions stay valid). */
export function blankUrls(text: string): string {
  return text.replace(URL_IN_TEXT_RE, (match) => " ".repeat(match.length))
}

export function hostOfUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return ""
  }
}
