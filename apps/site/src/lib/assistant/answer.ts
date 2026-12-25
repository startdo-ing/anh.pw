/**
 * Turns the assistant's answer (a small subset of Markdown plus citations like
 * `[note:<id>]`) into blocks the UI renders as elements. Nothing here produces
 * HTML, so an answer can never inject markup. Pure and browser-safe.
 */
import type { SourceRef } from "./types"

export type InlinePart =
  | { type: "text"; text: string }
  | { type: "bold"; text: string }
  | { type: "code"; text: string }
  /** `index` is the position in the answer's source list, starting at 0. */
  | { type: "cite"; index: number; source: SourceRef }

export type AnswerBlock =
  | { type: "paragraph"; parts: InlinePart[] }
  | { type: "list"; ordered: boolean; items: InlinePart[][] }

const INLINE_RE =
  /\*\*([^*\n]+)\*\*|`([^`\n]+)`|\[(note|event|person|goal|journal):([0-9a-f-]{8,36})\]|\[([^\]\n]+)\]\((?:[^)\s]+)\)/gi

export function parseInline(text: string, sources: readonly SourceRef[]): InlinePart[] {
  const parts: InlinePart[] = []
  const push = (value: string) => {
    if (!value) return
    const last = parts[parts.length - 1]
    if (last?.type === "text") last.text += value
    else parts.push({ type: "text", text: value })
  }
  let cursor = 0
  for (const match of text.matchAll(INLINE_RE)) {
    const at = match.index ?? 0
    push(text.slice(cursor, at))
    cursor = at + match[0].length
    if (match[1] !== undefined) parts.push({ type: "bold", text: match[1] })
    else if (match[2] !== undefined) parts.push({ type: "code", text: match[2] })
    else if (match[3] !== undefined) {
      const type = match[3].toLowerCase()
      const id = match[4].toLowerCase()
      const index = sources.findIndex((source) => source.type === type && source.id === id)
      // A citation of something that is not in the source list is dropped.
      if (index !== -1) parts.push({ type: "cite", index, source: sources[index] })
    } else if (match[5] !== undefined) {
      // A Markdown link: keep its text, never the address the model wrote.
      push(match[5])
    }
  }
  push(text.slice(cursor))
  return parts
}

const BULLET_RE = /^\s*[-*•]\s+(.*)$/
const ORDERED_RE = /^\s*\d{1,3}[.)]\s+(.*)$/
const HEADING_RE = /^\s*#{1,6}\s+(.*)$/

export function parseAnswer(text: string, sources: readonly SourceRef[] = []): AnswerBlock[] {
  const blocks: AnswerBlock[] = []
  let paragraph: string[] = []
  const flush = () => {
    if (paragraph.length === 0) return
    blocks.push({ type: "paragraph", parts: parseInline(paragraph.join(" "), sources) })
    paragraph = []
  }

  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd()
    if (!line.trim()) {
      flush()
      continue
    }
    const bullet = BULLET_RE.exec(line)
    const ordered = bullet ? null : ORDERED_RE.exec(line)
    if (bullet || ordered) {
      flush()
      const isOrdered = Boolean(ordered)
      const item = parseInline((bullet ?? ordered)?.[1] ?? "", sources)
      const last = blocks[blocks.length - 1]
      if (last?.type === "list" && last.ordered === isOrdered) last.items.push(item)
      else blocks.push({ type: "list", ordered: isOrdered, items: [item] })
      continue
    }
    const heading = HEADING_RE.exec(line)
    if (heading) {
      flush()
      const title = heading[1].replace(/\*\*/g, "")
      blocks.push({ type: "paragraph", parts: [{ type: "bold", text: title }] })
      continue
    }
    paragraph.push(line.trim())
  }
  flush()
  return blocks
}

/** Where a source opens inside the app. Always a same-origin `/notes` address. */
export function sourceHref(source: SourceRef): string {
  const params = new URLSearchParams()
  if (source.type === "note") {
    params.set("note", source.id)
  } else if (source.type === "event") {
    params.set("view", "calendar")
    if (source.date && /^\d{4}-\d{2}-\d{2}$/.test(source.date)) {
      params.set("month", source.date.slice(0, 7))
      params.set("day", source.date)
    }
  } else if (source.type === "person") {
    params.set("view", "people")
    params.set("person", source.id)
  } else if (source.type === "goal") {
    params.set("view", "goals")
    params.set("goal", source.id)
  } else {
    params.set("view", "journal")
    if (source.hint && /^(day|week|month|quarter|year)$/.test(source.hint)) {
      params.set("horizon", source.hint)
      if (source.date) params.set("period", source.date)
    }
  }
  return `/notes?${params.toString()}`
}
