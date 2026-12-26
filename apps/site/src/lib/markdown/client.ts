import { createFetchAdapter, type EditorNotice } from "@startdoing/markdown-editor"
import { finishHtml, prepareMarkdown } from "@startdoing/markdown-editor/render"
import { Marked } from "marked"
import { resolveKnowledgeRefsClient } from "../knowledge/clientCache"
import { extractKnowledgeRefMatches } from "../knowledge/refs"
import {
  buildKnowledgeRefHtml,
  restoreKnowledgeRefPlaceholders,
  substituteKnowledgeRefPlaceholders,
} from "../knowledge/renderRef"
import {
  enrichUnlinkedPersonMentionsHtml,
  restorePersonMentionPlaceholders,
  substitutePersonMentionPlaceholders,
} from "../relationships/mentions"
import { toast } from "../toast"
import {
  createEditorSanitizer,
  FULL_EDITOR_FEATURES,
  mapLegacyEmbedTags,
  SITE_EMBED_PROVIDERS,
} from "./config"
import { isMermaidLang, renderMermaidBlock } from "./mermaid"

export const editorAttachmentAdapter = createFetchAdapter("/api/md-attachments")

export const notifyEditorNotice: EditorNotice = (kind, message) => {
  toast[kind](message)
}

export const fullEditorSanitizer = createEditorSanitizer(FULL_EDITOR_FEATURES)

const previewMarked = new Marked({
  gfm: true,
  breaks: false,
})

previewMarked.use({
  renderer: {
    code({ text, lang }) {
      if (isMermaidLang(lang)) return renderMermaidBlock(text)
      return false
    },
  },
})

/**
 * Create an async Markdown preview renderer for `MarkdownEditor`'s `render` prop
 * that matches published rendering: legacy embed mapping, embeds, image sizing,
 * link-details previews, and resolved `[[article:...]]` / `[[note:...]]` chips.
 */
export function createSitePreviewRenderer(options?: {
  locale?: string | (() => string | undefined)
  personMentions?: boolean
}): (markdown: string) => Promise<string> {
  return async (markdown: string): Promise<string> => {
    if (!markdown.trim()) return ""
    const normalized = mapLegacyEmbedTags(markdown)
    const prepared = prepareMarkdown(normalized, {
      features: FULL_EDITOR_FEATURES,
      embedProviders: SITE_EMBED_PROVIDERS,
    })
    if (!prepared.markdown.trim()) return ""

    const locale = typeof options?.locale === "function" ? options.locale() : options?.locale
    const refMatches = extractKnowledgeRefMatches(prepared.markdown)
    let markdownToParse = prepared.markdown
    let knowledgeTokens = new Map<string, string>()

    if (refMatches.length > 0) {
      const resolvedMap = await resolveKnowledgeRefsClient(
        refMatches.map((m) => ({ targetType: m.targetType, targetId: m.targetId })),
        locale,
      )
      const substituted = substituteKnowledgeRefPlaceholders(markdownToParse, (ref) => {
        const key = `${ref.targetType}:${ref.targetId}`
        const resolved = resolvedMap.get(key) ?? {
          targetType: ref.targetType,
          targetId: ref.targetId,
          status: "removed" as const,
          title: ref.targetType === "memo" ? "Removed note" : "Removed article",
          description: "",
          href: null,
          contentType: null,
          maturity: null,
        }
        return buildKnowledgeRefHtml(resolved, ref.label)
      })
      markdownToParse = substituted.markdown
      knowledgeTokens = substituted.tokens
    }

    const personSub = options?.personMentions
      ? substitutePersonMentionPlaceholders(markdownToParse)
      : null
    if (personSub) {
      markdownToParse = personSub.markdown
    }

    const parsed = previewMarked.parse(markdownToParse) as string
    const restored = restoreKnowledgeRefPlaceholders(parsed, knowledgeTokens)
    const finished = finishHtml(restored, prepared)
    const withMentions = personSub
      ? enrichUnlinkedPersonMentionsHtml(
          restorePersonMentionPlaceholders(finished, personSub.tokens),
        )
      : finished
    // Always last: rewriting HTML after it was sanitized can bring an escaped tag back to life.
    return fullEditorSanitizer(withMentions)
  }
}
