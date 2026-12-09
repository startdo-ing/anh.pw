export type KnowledgeEntityType = "content" | "memo"
export type MemoMaturity = "seedling" | "budding" | "evergreen"

export interface ParsedKnowledgeRef {
  raw: string
  targetType: KnowledgeEntityType
  targetId: string
  label: string | null
  start: number
  end: number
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
  `\\[\\[(note|memo|article|post|content):(${UUID_PATTERN})(?:\\|([^\\]\\r\\n]+))?\\]\\]`,
  "gi",
)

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
    const label = match[3]?.trim() || null
    matches.push({
      raw: match[0],
      targetType: normalizeKind(kind),
      targetId: id.toLowerCase(),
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

/**
 * Format a canonical stable-ID reference token for insertion by editors.
 */
export function formatKnowledgeRefToken(
  type: KnowledgeEntityType,
  id: string,
  label?: string | null,
): string {
  const prefix = type === "memo" ? "note" : "article"
  const cleanId = id.trim().toLowerCase()
  const cleanLabel = label?.replace(/[\]\r\n|]/g, " ").trim()
  return cleanLabel ? `[[${prefix}:${cleanId}|${cleanLabel}]]` : `[[${prefix}:${cleanId}]]`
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
 * Replace `[[note:...]]` / `[[article:...]]` tokens with human-readable plain text
 * (custom label, optional resolved title, or empty string) outside code blocks.
 */
export function replaceKnowledgeRefsForPlainText(
  markdown: string,
  resolvedTitles?: ReadonlyMap<string, string>,
): string {
  if (!markdown?.includes("[[")) return markdown
  return replaceKnowledgeRefs(markdown, (ref) => {
    if (ref.label) return ref.label
    const key = `${ref.targetType}:${ref.targetId}`
    return resolvedTitles?.get(key)?.trim() ?? ""
  })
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
