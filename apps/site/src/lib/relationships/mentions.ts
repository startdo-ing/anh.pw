import { extractPersonMentionRefs, type ParsedPersonMentionRef } from "../knowledge/refs"
import { normalizeSearchFold } from "./peopleHelpers"

export const PERSON_MENTION_SANITIZE_ATTRS = [
  "data-person-mention",
  "data-person-id",
  "data-person-name",
  "data-mention-name",
] as const

export interface ActiveMentionMatch {
  start: number
  end: number
  query: string
}

/**
 * Detect an active `@<query>` mention immediately before `caretPos`.
 * Ignores emails (`a@b.com`) and, when `markdownMode` is true, fenced/inline code.
 */
export function detectActiveMention(
  value: string,
  caretPos: number,
  options: { markdownMode?: boolean } = {},
): ActiveMentionMatch | null {
  if (!value || caretPos <= 0 || caretPos > value.length) return null
  const before = value.slice(0, caretPos)

  if (options.markdownMode) {
    // Skip if inside a fenced code block
    const fenceMatches = before.match(/(^|\n)[ \t]*(?:```|~~~)/g)
    if (fenceMatches && fenceMatches.length % 2 === 1) return null
    // Skip if inside an inline code span on the current line
    const currentLineStart = before.lastIndexOf("\n") + 1
    const lineBefore = before.slice(currentLineStart)
    const backticks = lineBefore.match(/`/g)
    if (backticks && backticks.length % 2 === 1) return null
  }

  // Look back from caret on the current line for '@'
  const lineStart = before.lastIndexOf("\n") + 1
  const linePrefix = before.slice(lineStart)
  const atRelIdx = linePrefix.lastIndexOf("@")
  if (atRelIdx === -1) return null

  const atAbsIdx = lineStart + atRelIdx
  if (atAbsIdx > 0) {
    const prevChar = value[atAbsIdx - 1] ?? ""
    // Reject email-like prefixes (word char, dot, +, -)
    if (/[\p{L}\p{N}._+-]/u.test(prevChar)) return null
  }

  const query = before.slice(atAbsIdx + 1)
  // Allow up to 40 chars and at most 2 spaces (multi-word names like "Minh Ng")
  if (query.length > 40) return null
  if (/[\n\r@[\]<>]/.test(query)) return null
  const spaceCount = (query.match(/\s/g) ?? []).length
  if (spaceCount > 2) return null

  return {
    start: atAbsIdx,
    end: caretPos,
    query,
  }
}

export function applyMentionReplacement(
  value: string,
  range: { start: number; end: number },
  replacement: string,
): { nextValue: string; nextCaret: number } {
  const after = value.slice(range.end)
  const needsTrailingSpace = after.length === 0 || !/^\s/.test(after)
  const insert = needsTrailingSpace ? `${replacement} ` : replacement
  const nextValue = value.slice(0, range.start) + insert + after
  return {
    nextValue,
    nextCaret: range.start + insert.length,
  }
}

export function filterPeopleForMention<
  T extends { id: string; name: string; nickname?: string | null; isArchived?: boolean },
>(people: readonly T[], query: string, limit = 8): T[] {
  const active = people.filter((p) => !p.isArchived)
  const needle = normalizeSearchFold(query.trim())
  if (!needle) return active.slice(0, limit)

  const scored: Array<{ person: T; score: number }> = []
  for (const person of active) {
    const nameFold = normalizeSearchFold(person.name)
    const nickFold = normalizeSearchFold(person.nickname ?? "")
    let score = 0
    if (nameFold.startsWith(needle)) score = 100
    else if (nickFold?.startsWith(needle)) score = 90
    else if (nameFold.includes(needle)) score = 60
    else if (nickFold?.includes(needle)) score = 50
    if (score > 0) scored.push({ person, score })
  }

  scored.sort((a, b) => b.score - a.score || a.person.name.localeCompare(b.person.name))
  return scored.slice(0, limit).map((s) => s.person)
}

/**
 * Compute viewport coordinates `{ top, bottom, left }` for the caret inside an
 * `<input>` or `<textarea>` using an offscreen mirror div.
 */
export function computeCaretPopoverRect(
  el: HTMLInputElement | HTMLTextAreaElement,
  caretPos: number,
): { top: number; bottom: number; left: number } {
  const rect = el.getBoundingClientRect()
  if (typeof document === "undefined") {
    return { top: rect.top, bottom: rect.bottom, left: rect.left }
  }

  const style = getComputedStyle(el)
  const mirror = document.createElement("div")
  const propsToCopy = [
    "boxSizing",
    "width",
    "paddingTop",
    "paddingRight",
    "paddingBottom",
    "paddingLeft",
    "borderTopWidth",
    "borderRightWidth",
    "borderBottomWidth",
    "borderLeftWidth",
    "fontFamily",
    "fontSize",
    "fontWeight",
    "fontStyle",
    "letterSpacing",
    "lineHeight",
    "textTransform",
    "wordSpacing",
    "tabSize",
  ] as const

  mirror.style.position = "fixed"
  mirror.style.visibility = "hidden"
  mirror.style.pointerEvents = "none"
  mirror.style.top = `${rect.top}px`
  mirror.style.left = `${rect.left}px`
  mirror.style.whiteSpace = el.tagName === "INPUT" ? "pre" : "pre-wrap"
  mirror.style.wordWrap = "break-word"
  mirror.style.overflow = "hidden"

  for (const prop of propsToCopy) {
    mirror.style[prop] = style[prop]
  }

  const textBefore = el.value.slice(0, caretPos)
  mirror.textContent = textBefore
  const marker = document.createElement("span")
  marker.textContent = "\u200b"
  mirror.appendChild(marker)
  document.body.appendChild(mirror)

  const markerRect = marker.getBoundingClientRect()
  const lineH =
    Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.35 || 20
  document.body.removeChild(mirror)

  const left = Math.max(rect.left, Math.min(rect.right - 20, markerRect.left - el.scrollLeft))
  const top = Math.max(rect.top, Math.min(rect.bottom, markerRect.top - el.scrollTop))
  return {
    top,
    bottom: top + lineH,
    left,
  }
}

/**
 * Highlight plain `@Name` mentions in already-rendered HTML (skipping tags, `<a>`, `<code>`, `<pre>`).
 * Linked `[[person:<uuid>]]` tokens are already turned into `<a data-person-mention="linked">` beforehand.
 */
export function enrichUnlinkedPersonMentionsHtml(html: string): string {
  if (!html?.includes("@")) return html

  // Split HTML into tags and text segments; track nesting inside <a>, <code>, <pre>
  const tokens = html.split(/(<[^>]+>)/g)
  let skipDepth = 0
  const out: string[] = []

  for (const tok of tokens) {
    if (!tok) continue
    if (tok.startsWith("<")) {
      const lower = tok.toLowerCase()
      if (/^<(a|code|pre|script|style)\b/.test(lower) && !/\/>$/.test(lower)) {
        skipDepth += 1
      } else if (/^<\/(a|code|pre|script|style)\s*>/.test(lower)) {
        skipDepth = Math.max(0, skipDepth - 1)
      }
      out.push(tok)
      continue
    }

    if (skipDepth > 0 || !tok.includes("@")) {
      out.push(tok)
      continue
    }

    // Match @Name (1-3 capitalized/word tokens) not preceded by word/email chars
    const replaced = tok.replace(
      /(^|[\s(>[\]"'“‘])@([\p{L}\p{N}_][\p{L}\p{N}._-]{1,35}(?:\s+[\p{L}\p{N}_][\p{L}\p{N}._-]{1,25}){0,2})/gu,
      (full, prefix: string, name: string) => {
        const cleanName = name.trim()
        if (!cleanName || /^\d+$/.test(cleanName)) return full
        const escaped = cleanName
          .replace(/&/g, "&amp;")
          .replace(/"/g, "&quot;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
        return `${prefix}<span class="person-mention person-mention-unlinked" role="button" tabindex="0" data-person-mention="unlinked" data-mention-name="${escaped}">@${escaped}</span>`
      },
    )
    out.push(replaced)
  }

  return out.join("")
}

function escapeHtmlAttr(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

export function buildPersonMentionHtml(personId: string, displayName: string): string {
  const safeId = escapeHtmlAttr(personId)
  const safeName = escapeHtmlAttr(displayName)
  return `<a href="#person-${safeId}" class="person-mention person-mention-linked" data-person-mention="linked" data-person-id="${safeId}" data-person-name="${safeName}">@${safeName}</a>`
}

export function substitutePersonMentionPlaceholders(
  markdown: string,
  resolveName?: (ref: ParsedPersonMentionRef) => string,
): { markdown: string; tokens: Array<{ token: string; html: string }> } {
  const refs = extractPersonMentionRefs(markdown)
  if (refs.length === 0) return { markdown, tokens: [] }

  const tokens: Array<{ token: string; html: string }> = []
  let out = ""
  let cursor = 0
  for (let i = 0; i < refs.length; i++) {
    const ref = refs[i]
    if (!ref) continue
    out += markdown.slice(cursor, ref.start)
    const token = `ANHPERSONMENTIONPLACEHOLDER${i}END`
    const name = resolveName ? resolveName(ref) : ref.displayName
    tokens.push({ token, html: buildPersonMentionHtml(ref.personId, name) })
    out += token
    cursor = ref.end
  }
  out += markdown.slice(cursor)
  return { markdown: out, tokens }
}

export function restorePersonMentionPlaceholders(
  html: string,
  tokens: ReadonlyArray<{ token: string; html: string }>,
): string {
  let out = html
  for (const { token, html: replacement } of tokens) {
    out = out.replaceAll(token, replacement)
  }
  return out
}
