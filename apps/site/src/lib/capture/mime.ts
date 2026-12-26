/**
 * A small reader for raw mail (RFC 5322 / MIME), enough to pull the subject,
 * the sender and the readable body out of what a Cloudflare Email Worker
 * forwards. Attachments are never decoded or kept. Bounded in depth, parts and size.
 */

export interface ParsedMail {
  subject: string
  /** Address from the `From:` header, lower case, or "" when it is missing or unreadable. */
  from: string
  /** Whether there is a `From:` header at all, readable or not. */
  hasFrom: boolean
  text: string
  html: string
  /** How many parts were skipped as attachments. */
  attachments: number
}

const MAX_DEPTH = 5
const MAX_PARTS = 40
const MAX_BODY_CHARS = 200_000
/** Real address headers are far shorter; the address search below is not linear. */
const MAX_ADDRESS_CHARS = 1_024

function splitHeaderAndBody(raw: string): { head: string; body: string } {
  const match = /\r?\n\r?\n/.exec(raw)
  if (!match) return { head: raw, body: "" }
  return { head: raw.slice(0, match.index), body: raw.slice(match.index + match[0].length) }
}

function parseHeaders(head: string): Map<string, string> {
  const headers = new Map<string, string>()
  // Unfold continuation lines first.
  const lines = head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)
  for (const line of lines) {
    const colon = line.indexOf(":")
    if (colon <= 0) continue
    const name = line.slice(0, colon).trim().toLowerCase()
    if (!headers.has(name)) headers.set(name, line.slice(colon + 1).trim())
  }
  return headers
}

function decodeBytes(bytes: Uint8Array, charset: string): string {
  try {
    return new TextDecoder(charset || "utf-8").decode(bytes)
  } catch {
    return new TextDecoder("utf-8").decode(bytes)
  }
}

function latin1Bytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff
  return bytes
}

function decodeBase64(text: string): Uint8Array {
  try {
    return latin1Bytes(atob(text.replace(/[^A-Za-z0-9+/=]/g, "")))
  } catch {
    return new Uint8Array()
  }
}

function decodeQuotedPrintable(text: string, headerMode = false): Uint8Array {
  const source = headerMode ? text.replace(/_/g, " ") : text.replace(/=\r?\n/g, "")
  const out: number[] = []
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (char === "=" && /^[0-9A-Fa-f]{2}$/.test(source.slice(i + 1, i + 3))) {
      out.push(Number.parseInt(source.slice(i + 1, i + 3), 16))
      i += 2
    } else {
      out.push(source.charCodeAt(i) & 0xff)
    }
  }
  return Uint8Array.from(out)
}

/** Decodes RFC 2047 words: `=?utf-8?B?…?=` and `=?utf-8?Q?…?=`. */
export function decodeMimeWords(value: string): string {
  return value
    .replace(/(\?=)\s+(=\?)/g, "$1$2")
    .replace(/=\?([^?\s]+)\?([bBqQ])\?([^?\s]*)\?=/g, (_all, charset: string, mode: string, data) =>
      decodeBytes(
        mode.toLowerCase() === "b" ? decodeBase64(data) : decodeQuotedPrintable(data, true),
        charset.toLowerCase(),
      ),
    )
}

function headerParam(value: string, name: string): string {
  const match = new RegExp(`(?:^|;)\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, "i").exec(value)
  return (match?.[1] ?? match?.[2] ?? "").trim()
}

/** The address inside `Name <a@b.co>` or a bare `a@b.co`, lower case. "" when the header is oversized. */
export function extractAddress(value: string): string {
  if (value.length > MAX_ADDRESS_CHARS) return ""
  const decoded = decodeMimeWords(value)
  const angle = /<([^<>\s]+@[^<>\s]+)>/.exec(decoded)
  const bare = /([^\s<>"',;:()]+@[^\s<>"',;:()]+)/.exec(decoded)
  return (angle?.[1] ?? bare?.[1] ?? "").trim().toLowerCase()
}

interface Collected {
  text: string[]
  html: string[]
  attachments: number
  parts: number
}

function collect(raw: string, depth: number, out: Collected): void {
  if (depth > MAX_DEPTH || out.parts >= MAX_PARTS) return
  out.parts += 1
  const { head, body } = splitHeaderAndBody(raw)
  const headers = parseHeaders(head)
  const contentType = headers.get("content-type") ?? "text/plain"
  const type = contentType.split(";")[0].trim().toLowerCase()
  const disposition = (headers.get("content-disposition") ?? "").toLowerCase()

  if (type.startsWith("multipart/")) {
    const boundary = headerParam(contentType, "boundary")
    if (!boundary) return
    const sections = body.split(`--${boundary}`)
    // First section is the preamble, the last one follows the closing "--boundary--".
    for (const section of sections.slice(1)) {
      if (section.startsWith("--")) break
      collect(section.replace(/^\r?\n/, "").replace(/\r?\n$/, ""), depth + 1, out)
    }
    return
  }

  if (disposition.startsWith("attachment") || (type !== "text/plain" && type !== "text/html")) {
    out.attachments += 1
    return
  }

  const encoding = (headers.get("content-transfer-encoding") ?? "").trim().toLowerCase()
  const charset = headerParam(contentType, "charset").toLowerCase() || "utf-8"
  const bytes =
    encoding === "base64"
      ? decodeBase64(body)
      : encoding === "quoted-printable"
        ? decodeQuotedPrintable(body)
        : latin1Bytes(body)
  const decoded = decodeBytes(bytes, charset).slice(0, MAX_BODY_CHARS)
  if (type === "text/html") out.html.push(decoded)
  else out.text.push(decoded)
}

/**
 * Parses raw mail given as a "binary string" (one character per byte), which
 * is what `new TextDecoder("latin1")` or `String.fromCharCode` on the bytes gives.
 */
export function parseRawMail(raw: string): ParsedMail {
  const { head } = splitHeaderAndBody(raw)
  const headers = parseHeaders(head)
  const out: Collected = { text: [], html: [], attachments: 0, parts: 0 }
  collect(raw, 0, out)
  // Header values arrive as bytes too: read them as UTF-8 before decoding words.
  const headerText = (name: string) =>
    decodeMimeWords(decodeBytes(latin1Bytes(headers.get(name) ?? ""), "utf-8"))
  return {
    subject: headerText("subject"),
    from: extractAddress(headerText("from")),
    hasFrom: headers.has("from"),
    text: out.text.join("\n\n").trim(),
    html: out.html.join("\n").trim(),
    attachments: out.attachments,
  }
}
