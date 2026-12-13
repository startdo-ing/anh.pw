export type KnowledgeEntityType = "content" | "memo"
export type MemoMaturity = "seedling" | "budding" | "evergreen"

export interface ParsedKnowledgeRef {
  raw: string
  targetType: KnowledgeEntityType
  targetId: string
  /** Editor-only reference title metadata (e.g. `[[article:<uuid> "Title"]]`). */
  metaTitle: string | null
  /** Explicit custom display alias (e.g. `[[article:<uuid>|Alias]]`). */
  label: string | null
  start: number
  end: number
}

export interface FormatKnowledgeRefOptions {
  /** Custom display alias (`|Alias`) that overrides the live resolved title on render. */
  label?: string | null
  /** Editor-only reference title (`"Title"`) shown in markdown for readability. */
  metaTitle?: string | null
}

export interface MemoMaturityInfo {
  value: MemoMaturity
  icon: string
  label: string
  description: string
}

export const MEMO_MATURITY_MAP: Record<MemoMaturity, MemoMaturityInfo> = {
  seedling: {
    value: "seedling",
    icon: "🌱",
    label: "Seedling",
    description: "Rough idea or early note still taking shape.",
  },
  budding: {
    value: "budding",
    icon: "🌿",
    label: "Budding",
    description: "Developing note with structure and connections.",
  },
  evergreen: {
    value: "evergreen",
    icon: "🌲",
    label: "Evergreen",
    description: "Refined, durable reference note.",
  },
}

export const MEMO_MATURITY_LIST: MemoMaturityInfo[] = [
  MEMO_MATURITY_MAP.seedling,
  MEMO_MATURITY_MAP.budding,
  MEMO_MATURITY_MAP.evergreen,
]

export function isMemoMaturity(value: unknown): value is MemoMaturity {
  return value === "seedling" || value === "budding" || value === "evergreen"
}

export function getMemoMaturityInfo(value: unknown): MemoMaturityInfo {
  if (isMemoMaturity(value)) return MEMO_MATURITY_MAP[value]
  return MEMO_MATURITY_MAP.seedling
}

const UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"

const KNOWLEDGE_REF_REGEX = new RegExp(
  `\\[\\[(note|memo|article|post|content):(${UUID_PATTERN})(?:[ \\t]+"([^"\\]\\r\\n]*)")?(?:\\|([^\\]\\r\\n]+))?\\]\\]`,
  "gi",
)

const PERSON_REF_REGEX = new RegExp(
  `\\[\\[person:(${UUID_PATTERN})(?:[ \\t]+"([^"\\]\\r\\n]*)")?(?:\\|([^\\]\\r\\n]+))?\\]\\]`,
  "gi",
)

export interface ParsedPersonMentionRef {
  raw: string
  personId: string
  displayName: string
  start: number
  end: number
}

/** Extract `[[person:<uuid> "Display Name"]]` tokens outside code blocks. */
export function extractPersonMentionRefs(markdown: string): ParsedPersonMentionRef[] {
  if (!markdown?.includes("[[person:")) return []
  const codeRanges = findCodeRanges(markdown)
  const out: ParsedPersonMentionRef[] = []
  PERSON_REF_REGEX.lastIndex = 0
  let match = PERSON_REF_REGEX.exec(markdown)
  while (match !== null) {
    const start = match.index
    const end = start + match[0].length
    if (!codeRanges.some((r) => start >= r.start && end <= r.end)) {
      const personId = match[1]?.toLowerCase() ?? ""
      if (personId) {
        const displayName = (match[3] || match[2] || "Contact").trim()
        out.push({
          raw: match[0],
          personId,
          displayName,
          start,
          end,
        })
      }
    }
    match = PERSON_REF_REGEX.exec(markdown)
  }
  return out
}

export function extractPersonMentionIds(markdown: string): string[] {
  const seen = new Set<string>()
  for (const ref of extractPersonMentionRefs(markdown)) {
    seen.add(ref.personId)
  }
  return Array.from(seen)
}

export function formatPersonMentionToken(personId: string, displayName: string): string {
  const safeName = displayName.replace(/["\]\r\n]/g, "").trim() || "Contact"
  return `[[person:${personId} "${safeName}"]]`
}

/**
 * Replace `[[person:<uuid> "Display Name"]]` tokens outside code blocks using a custom replacer function.
 */
export function replacePersonMentionRefs(
  markdown: string,
  replacer: (ref: ParsedPersonMentionRef) => string,
): string {
  const matches = extractPersonMentionRefs(markdown)
  if (matches.length === 0) return markdown

  let out = ""
  let cursor = 0
  for (const match of matches) {
    out += markdown.slice(cursor, match.start)
    out += replacer(match)
    cursor = match.end
  }
  out += markdown.slice(cursor)
  return out
}

function normalizeKind(kind: string): KnowledgeEntityType {
  const lower = kind.toLowerCase()
  return lower === "note" || lower === "memo" ? "memo" : "content"
}

interface CodeRange {
  start: number
  end: number
}

/**
 * Find fenced code blocks and inline code spans using a line-by-line state machine
 * (handling empty, indented/blockquoted, and unclosed fences) so we never treat
 * `[[note:...]]` inside code examples as live knowledge links.
 */
function findCodeRanges(markdown: string): CodeRange[] {
  const ranges: CodeRange[] = []
  const lines = markdown.split("\n")
  let offset = 0
  let inFence = false
  let fenceChar = ""
  let fenceLen = 0
  let fenceStart = 0

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ""
    const lineEnd = offset + line.length

    if (!inFence) {
      const openMatch = line.match(/^[ \t]*(?:>[ \t]*)*(`{3,}|~{3,})/)
      if (openMatch?.[1]) {
        inFence = true
        fenceChar = openMatch[1][0] ?? "`"
        fenceLen = openMatch[1].length
        fenceStart = offset
      }
    } else {
      const closeRe = new RegExp(`^[ \\t]*(?:>[ \\t]*)*${fenceChar}{${fenceLen},}[ \\t]*$`)
      if (closeRe.test(line)) {
        ranges.push({ start: fenceStart, end: lineEnd })
        inFence = false
      }
    }

    offset = lineEnd + 1
  }

  if (inFence) {
    ranges.push({ start: fenceStart, end: markdown.length })
  }

  const inlineRegex = /(`+)([^`\n]+?)\1/g
  for (const match of markdown.matchAll(inlineRegex)) {
    const start = match.index ?? 0
    const end = start + match[0].length
    const insideFenced = ranges.some((r) => start >= r.start && end <= r.end)
    if (!insideFenced) {
      ranges.push({ start, end })
    }
  }

  return ranges
}

function isInsideRanges(index: number, ranges: CodeRange[]): boolean {
  return ranges.some((r) => index >= r.start && index < r.end)
}

/**
 * Extract all `[[note:<uuid>]]` / `[[article:<uuid>]]` matches with positions,
 * skipping anything inside fenced or inline code.
 */
export function extractKnowledgeRefMatches(markdown: string): ParsedKnowledgeRef[] {
  if (!markdown?.includes("[[")) return []
  const codeRanges = findCodeRanges(markdown)
  const matches: ParsedKnowledgeRef[] = []

  KNOWLEDGE_REF_REGEX.lastIndex = 0
  for (const match of markdown.matchAll(KNOWLEDGE_REF_REGEX)) {
    const start = match.index ?? 0
    if (isInsideRanges(start, codeRanges)) continue
    const kind = match[1]
    const id = match[2]
    if (!kind || !id) continue
    const metaTitle = match[3]?.trim() || null
    const label = match[4]?.trim() || null
    matches.push({
      raw: match[0],
      targetType: normalizeKind(kind),
      targetId: id.toLowerCase(),
      metaTitle,
      label,
      start,
      end: start + match[0].length,
    })
  }

  return matches
}

/**
 * Return unique `(targetType, targetId)` pairs referenced in one or more markdown strings.
 */
export function parseUniqueKnowledgeRefs(
  ...markdownTexts: Array<string | null | undefined>
): Array<{ targetType: KnowledgeEntityType; targetId: string }> {
  const seen = new Set<string>()
  const unique: Array<{ targetType: KnowledgeEntityType; targetId: string }> = []

  for (const text of markdownTexts) {
    if (!text) continue
    for (const ref of extractKnowledgeRefMatches(text)) {
      const key = `${ref.targetType}:${ref.targetId}`
      if (seen.has(key)) continue
      seen.add(key)
      unique.push({ targetType: ref.targetType, targetId: ref.targetId })
    }
  }

  return unique
}

function sanitizeMetaTitle(metaTitle?: string | null): string {
  if (!metaTitle) return ""
  return metaTitle
    .replace(/[\r\n\t]+/g, " ")
    .replaceAll('"', "'")
    .replace(/[[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120)
}

/**
 * Format a canonical stable-ID reference token for insertion by editors.
 */
export function formatKnowledgeRefToken(
  type: KnowledgeEntityType,
  id: string,
  labelOrOptions?: string | null | FormatKnowledgeRefOptions,
): string {
  const prefix = type === "memo" ? "note" : "article"
  const cleanId = id.trim().toLowerCase()
  const rawLabel =
    typeof labelOrOptions === "string" || labelOrOptions == null
      ? labelOrOptions
      : labelOrOptions.label
  const rawMetaTitle =
    typeof labelOrOptions === "object" && labelOrOptions !== null ? labelOrOptions.metaTitle : null

  const cleanMetaTitle = sanitizeMetaTitle(rawMetaTitle)
  const cleanLabel = rawLabel?.replace(/[\]\r\n|]/g, " ").trim()

  const metaPart = cleanMetaTitle ? ` "${cleanMetaTitle}"` : ""
  const labelPart = cleanLabel ? `|${cleanLabel}` : ""
  return `[[${prefix}:${cleanId}${metaPart}${labelPart}]]`
}

/**
 * Replace `[[...]]` tokens outside code blocks using a custom replacer function.
 */
export function replaceKnowledgeRefs(
  markdown: string,
  replacer: (ref: ParsedKnowledgeRef) => string,
): string {
  const matches = extractKnowledgeRefMatches(markdown)
  if (matches.length === 0) return markdown

  let out = ""
  let cursor = 0
  for (const match of matches) {
    out += markdown.slice(cursor, match.start)
    out += replacer(match)
    cursor = match.end
  }
  out += markdown.slice(cursor)
  return out
}

/**
 * Replace a specific parsed knowledge ref token in `markdown` safely.
 * Verifies the exact raw token still exists at `[ref.start, ref.end]` (handling `\r\n` normalization),
 * returning `null` if the document changed and the token is no longer at that position.
 */
export function replaceKnowledgeRefAt(
  markdown: string,
  ref: Pick<ParsedKnowledgeRef, "raw" | "start" | "end">,
  replacement: string,
): string | null {
  if (markdown.slice(ref.start, ref.end) === ref.raw) {
    return `${markdown.slice(0, ref.start)}${replacement}${markdown.slice(ref.end)}`
  }
  const normalized = markdown.replace(/\r\n/g, "\n")
  if (normalized.slice(ref.start, ref.end) === ref.raw) {
    return `${normalized.slice(0, ref.start)}${replacement}${normalized.slice(ref.end)}`
  }
  return null
}

/**
 * Replace `[[note:...]]` / `[[article:...]]` / `[[person:...]]` tokens with human-readable plain text
 * (custom label, optional resolved title, or `@Display Name`) outside code blocks.
 */
export function replaceKnowledgeRefsForPlainText(
  markdown: string,
  resolvedTitles?: ReadonlyMap<string, string>,
): string {
  if (!markdown?.includes("[[")) return markdown
  const withKnowledge = replaceKnowledgeRefs(markdown, (ref) => {
    if (ref.label) return ref.label
    const key = `${ref.targetType}:${ref.targetId}`
    return resolvedTitles?.get(key)?.trim() || ref.metaTitle || ""
  })
  return replacePersonMentionRefs(withKnowledge, (ref) => `@${ref.displayName}`)
}

/**
 * Derive a clean title and short description from raw memo markdown content.
 */
export function deriveMemoTitleAndDescription(
  content: string,
  resolvedTitles?: ReadonlyMap<string, string>,
): {
  title: string
  description: string
} {
  const cleaned = replaceKnowledgeRefsForPlainText(content, resolvedTitles)
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")

  const lines = cleaned
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(/^#+\s*/, "")
        .replace(/^[-*+]\s+\[[ xX]\]\s+/, "")
        .replace(/^[-*+>]\s+/, "")
        .replace(/[*_`~]+/g, "")
        .trim(),
    )
    .filter((line) => line.length > 0)

  const title = (lines[0] ?? "Untitled note").slice(0, 100)
  const rest = lines.slice(1).join(" ").replace(/\s+/g, " ").trim()
  const description = rest.slice(0, 200)
  return { title, description }
}
