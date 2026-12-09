import {
  extractKnowledgeRefMatches,
  getMemoMaturityInfo,
  type KnowledgeEntityType,
  type ParsedKnowledgeRef,
  replaceKnowledgeRefs,
} from "./refs"

export interface ResolvedKnowledgeRefLike {
  targetType: KnowledgeEntityType
  targetId: string
  status: "active" | "removed" | "unavailable"
  title: string
  description: string
  href: string | null
  contentType: string | null
  maturity: string | null
}

export const KNOWLEDGE_REF_SANITIZE_ATTRS = [
  "data-knowledge-ref",
  "data-ref-type",
  "data-ref-id",
  "data-ref-status",
  "data-ref-title",
  "data-ref-desc",
  "data-ref-maturity",
  "data-ref-content-type",
] as const

const CONTENT_TYPE_ICONS: Record<string, string> = {
  post: "✏️",
  article: "📰",
  image: "📸",
  link: "🔗",
  code: "💻",
  video: "🎥",
  quote: "🗨️",
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

/** Build the inline chip HTML for a resolved knowledge reference. */
export function buildKnowledgeRefHtml(
  resolved: ResolvedKnowledgeRefLike,
  customLabel: string | null,
): string {
  const displayTitle = escapeHtml(customLabel || resolved.title)
  const safeDesc = escapeHtml(resolved.description)
  const safeId = escapeHtml(resolved.targetId)
  const safeType = escapeHtml(resolved.targetType)

  if (resolved.status === "removed") {
    const removedText = customLabel ? `${displayTitle} (removed)` : `Removed: ${displayTitle}`
    return `<span class="knowledge-ref knowledge-ref--removed" data-knowledge-ref="true" data-ref-type="${safeType}" data-ref-id="${safeId}" data-ref-status="removed" title="Referenced ${resolved.targetType === "memo" ? "note" : "article"} was removed"><span class="knowledge-ref__icon" aria-hidden="true">✕</span><span class="knowledge-ref__title">${removedText}</span></span>`
  }

  if (resolved.status === "unavailable" || !resolved.href) {
    return `<span class="knowledge-ref knowledge-ref--unavailable" data-knowledge-ref="true" data-ref-type="${safeType}" data-ref-id="${safeId}" data-ref-status="unavailable" title="Private or unpublished reference"><span class="knowledge-ref__icon" aria-hidden="true">🔒</span><span class="knowledge-ref__title">${displayTitle}</span></span>`
  }

  const icon =
    resolved.targetType === "memo"
      ? getMemoMaturityInfo(resolved.maturity).icon
      : (CONTENT_TYPE_ICONS[resolved.contentType ?? "article"] ?? "📰")
  const maturityAttr = resolved.maturity
    ? ` data-ref-maturity="${escapeHtml(resolved.maturity)}"`
    : ""
  const contentTypeAttr = resolved.contentType
    ? ` data-ref-content-type="${escapeHtml(resolved.contentType)}"`
    : ""

  return `<a href="${escapeHtml(resolved.href)}" class="knowledge-ref" data-knowledge-ref="true" data-ref-type="${safeType}" data-ref-id="${safeId}" data-ref-status="active" data-ref-title="${displayTitle}" data-ref-desc="${safeDesc}"${maturityAttr}${contentTypeAttr}><span class="knowledge-ref__icon" aria-hidden="true">${icon}</span><span class="knowledge-ref__title">${displayTitle}</span></a>`
}

/** Build a clean placeholder chip while a client-side reference is still loading. */
export function buildPendingKnowledgeRefHtml(ref: ParsedKnowledgeRef): string {
  const safeId = escapeHtml(ref.targetId)
  const safeType = escapeHtml(ref.targetType)
  const icon = ref.targetType === "memo" ? "📝" : "📰"
  const label = escapeHtml(
    ref.label ||
      ref.metaTitle ||
      (ref.targetType === "memo" ? "Loading note…" : "Loading article…"),
  )
  return `<span class="knowledge-ref knowledge-ref--unavailable" data-knowledge-ref="true" data-ref-type="${safeType}" data-ref-id="${safeId}" data-ref-status="unavailable"><span class="knowledge-ref__icon" aria-hidden="true">${icon}</span><span class="knowledge-ref__title">${label}</span></span>`
}

/**
 * Replace `[[...]]` tokens outside code blocks with safe alphanumeric placeholders
 * so Markdown parsing doesn't mangle HTML chips, then swap them back after parsing.
 */
export function substituteKnowledgeRefPlaceholders(
  markdown: string,
  renderRef: (ref: ParsedKnowledgeRef) => string,
): {
  markdown: string
  tokens: Map<string, string>
} {
  const tokens = new Map<string, string>()
  const matches = extractKnowledgeRefMatches(markdown)
  if (matches.length === 0) {
    return { markdown, tokens }
  }

  const nonce =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replaceAll("-", "")
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
  let tokenIdx = 0

  const replaced = replaceKnowledgeRefs(markdown, (ref) => {
    const placeholder = `KNOWLEDGEREF${nonce}X${tokenIdx++}END`
    tokens.set(placeholder, renderRef(ref))
    return placeholder
  })

  return { markdown: replaced, tokens }
}

export function restoreKnowledgeRefPlaceholders(html: string, tokens: Map<string, string>): string {
  if (tokens.size === 0) return html
  let out = html
  for (const [placeholder, replacement] of tokens) {
    out = out.replaceAll(placeholder, replacement)
  }
  return out
}
