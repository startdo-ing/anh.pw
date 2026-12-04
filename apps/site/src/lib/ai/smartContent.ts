import { resolveMediaAssetsByUrls } from "../media/storage"
import { previewUrl } from "../media/thumbnails"
import type { ContentType } from "../models/content"
import type { MemoItem, MemoMetadata } from "../models/memos"
import { getAiPrompt } from "../models/prompts"
import { extractMemoAttachmentRefs } from "../notes/attachments"
import { parseAndStripLinkDetails } from "../notes/linkDetails"
import {
  extractResearchUrls,
  fetchPageContext,
  importRemoteImage,
  LINK_PREVIEW_MEDIA_TAG,
  type RichPageContext,
  type UnfurlImageAsset,
} from "../unfurl"
import { callAiChat, extractJsonFromResponse } from "./client"
import type {
  AiMediaAsset,
  ImprovedArticleResult,
  SmartArticleInput,
  SmartImproveFocus,
  SmartSourceSummary,
} from "./types"

const VIETNAMESE_DIACRITICS_RE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i
const HAN_CHAR_RE = /\p{Script=Han}/u

export function localeCodeToLanguageName(codeOrName?: string | null): string {
  const normalized = (codeOrName || "").trim().toLowerCase()
  if (normalized === "vi" || normalized === "vietnamese") return "Vietnamese"
  if (normalized === "en" || normalized === "english") return "English"
  if (normalized === "zh" || normalized === "chinese") return "Chinese"
  if (codeOrName?.trim()) return codeOrName.trim()
  return "Vietnamese"
}

/** Strip URLs, link-details blocks, code blocks, and Markdown syntax to measure real prose. */
export function stripUrlsAndFormatting(text: string): string {
  if (!text) return ""
  const { cleanedMarkdown } = parseAndStripLinkDetails(text)
  return cleanedMarkdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`\n]+`/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label: string) =>
      /^https?:\/\//i.test(label.trim()) ? " " : ` ${label} `,
    )
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[#>*_~`[\]()|-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/**
 * Determine output language:
 * - Explicit language (non-"auto") wins.
 * - Otherwise detect from non-URL prose (Vietnamese -> Chinese -> English).
 * - If the input is link-only or neutral, fall back to fallbackLanguage (default Vietnamese).
 */
export function resolveTargetLanguage(
  text: string,
  preferredLanguage?: string,
  fallbackLanguage?: string,
): string {
  const trimmedPref = preferredLanguage?.trim()
  if (trimmedPref && trimmedPref.toLowerCase() !== "auto") {
    return localeCodeToLanguageName(trimmedPref)
  }

  const prose = stripUrlsAndFormatting(text)
  if (prose.length >= 10) {
    if (VIETNAMESE_DIACRITICS_RE.test(prose)) return "Vietnamese"
    if (HAN_CHAR_RE.test(prose)) return "Chinese"
    const alphaWords = prose.match(/[A-Za-z]{2,}/g) ?? []
    if (alphaWords.length >= 4 && prose.length >= 20) {
      return "English"
    }
  }

  return localeCodeToLanguageName(fallbackLanguage || "vi")
}

export type ContentIntent = "link_showcase" | "sparse_expand" | "full_polish" | "seo_only"

export function analyzeContentIntent(params: {
  mode: "from_note" | "improve"
  title?: string
  body?: string
  hasUrls: boolean
  focus?: SmartImproveFocus
}): ContentIntent {
  if (params.focus === "seo_only") return "seo_only"

  const rawTitle = (params.title || "").trim()
  const titleIsUrl = /^https?:\/\/\S+$/i.test(rawTitle)
  const combinedProse = stripUrlsAndFormatting(
    `${titleIsUrl ? "" : rawTitle}\n${params.body || ""}`,
  )
  const proseWords = combinedProse ? combinedProse.split(/\s+/).filter(Boolean).length : 0

  if (params.focus === "polish") return "full_polish"
  if (params.focus === "expand") {
    return params.hasUrls && proseWords < 35 ? "link_showcase" : "sparse_expand"
  }

  if (params.hasUrls && proseWords < 35) {
    return "link_showcase"
  }

  const expandThreshold = params.mode === "from_note" ? 150 : 100
  if (proseWords < expandThreshold) {
    return "sparse_expand"
  }

  return "full_polish"
}

function buildPostTypeGuidance(postType: ContentType, intent: ContentIntent): string {
  switch (postType) {
    case "link":
      return "Target format: Link Bookmark Post. Keep `body` concise and insightful (1-3 crisp paragraphs + key takeaways/why it matters), plus a sharp `title` and `summary`."
    case "video":
      return "Target format: Video Post. Introduce the video clearly, summarize key topics/takeaways, and keep `body` engaging and scannable."
    case "post":
      return "Target format: Short-form Post. Keep `body` punchy, personal, and well-paced (2-4 concise paragraphs; embed media if relevant)."
    case "code":
      return "Target format: Technical Code Note. Preserve and format fenced code blocks cleanly, explain context/gotchas clearly, and keep headings crisp."
    case "quote":
      return "Target format: Quote Post. Keep the quoted text faithful inside Markdown blockquote (`> ...`) in `body`, put the author/source attribution in `title`, and keep `summary` concise."
    case "image":
      return "Target format: Photo/Gallery Post. Write an evocative, concise caption/story in `body` and compelling `title`/`summary`."
    default:
      return intent === "link_showcase" || intent === "sparse_expand"
        ? "Target format: Complete Long-Form Blog Article. Write a rich, well-structured Markdown article with an engaging opening, clear `##` sections, key highlights/features, practical takeaways, embedded verified media where helpful, and clean links."
        : "Target format: Polished Long-Form Blog Article. Elevate clarity, flow, structure, and metadata while respecting the author's voice."
  }
}

function normalizeTags(rawTags: unknown, existingTags: readonly string[] = []): string[] {
  const fromAi = Array.isArray(rawTags)
    ? rawTags.filter((t): t is string => typeof t === "string").map((t) => t.trim())
    : []
  const merged = [...existingTags.map((t) => t.trim()), ...fromAi].filter(Boolean)
  const seen = new Set<string>()
  const out: string[] = []
  for (const tag of merged) {
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(tag)
    if (out.length >= 6) break
  }
  return out
}

function isUrlLike(value: string): boolean {
  return /^https?:\/\/\S+$/i.test(value.trim())
}

async function resolveExistingImageAssets(
  urls: readonly string[],
): Promise<Map<string, UnfurlImageAsset>> {
  const out = new Map<string, UnfurlImageAsset>()
  if (urls.length === 0) return out
  try {
    const resolved = await resolveMediaAssetsByUrls([...urls])
    for (const [inputUrl, asset] of Object.entries(resolved)) {
      if (!asset.mime.startsWith("image/")) continue
      out.set(inputUrl, {
        id: asset.id,
        url: asset.url,
        thumbnailUrl: asset.thumbnailUrl,
        previewUrl: previewUrl({
          cdnUrl: asset.url,
          thumbnailUrl: asset.thumbnailUrl,
        }),
        filename: asset.filename,
        mime: asset.mime,
        width: asset.width,
        height: asset.height,
        size: asset.size,
      })
    }
  } catch {
    // Non-fatal if DB lookup is unavailable
  }
  return out
}

/**
 * Unified smart AI drafting & improvement pipeline:
 * 1. Parses note/editor content, strips `:::link-details` syntax, extracts existing attachments & external URLs.
 * 2. Fetches rich webpage context (title, description, readable content, images, and screenshot fallback).
 * 3. Adapts strategy automatically based on input richness (link-only showcase, sparse note expansion, full prose polish, or SEO-only).
 * 4. Returns polished title, summary, Markdown body with verified media, SEO fields, tags, editorial notes, and suggested cover image.
 */
export async function smartTransformArticle(
  input: SmartArticleInput,
): Promise<ImprovedArticleResult> {
  const rawBody = input.body || ""
  const rawTitle = (input.title || "").trim()
  const rawExternalUrl = (input.externalUrl || "").trim()
  const postType: ContentType = input.postType ?? "article"

  // Parse any :::link-details blocks embedded in body/note so raw internal syntax never leaks
  const parsedBody = parseAndStripLinkDetails(rawBody)
  const cleanedBody = parsedBody.cleanedMarkdown.trim()

  const combinedHints = [...(input.linkDetailsHints ?? []), ...parsedBody.detailsList]
  const hintByUrl = new Map(combinedHints.map((h) => [h.url.trim(), h]))

  const researchUrls = extractResearchUrls(cleanedBody, [
    rawExternalUrl,
    ...(isUrlLike(rawTitle) ? [rawTitle] : []),
  ])

  const shouldFetchLinks = input.fetchLinks !== false && researchUrls.length > 0
  const fetchedContexts: RichPageContext[] = []
  const sources: SmartSourceSummary[] = []
  const importedMedia: AiMediaAsset[] = []
  const seenMediaUrls = new Set<string>()
  let suggestedCover: UnfurlImageAsset | null = null

  if (shouldFetchLinks) {
    input.onStage?.("researching")
    const settled = await Promise.allSettled(
      researchUrls.map((url) =>
        fetchPageContext(url, {
          tagNames: [LINK_PREVIEW_MEDIA_TAG],
          captureScreenshot: input.captureScreenshot ?? "auto",
          maxImages: 3,
          signal: input.signal,
        }),
      ),
    )

    for (let i = 0; i < settled.length; i++) {
      const targetUrl = researchUrls[i] ?? ""
      const res = settled[i]
      if (res?.status === "fulfilled") {
        const ctx = res.value
        fetchedContexts.push(ctx)
        sources.push({
          url: ctx.finalUrl,
          title: ctx.title,
          siteName: ctx.siteName,
          description: ctx.description,
          fetched: true,
          imageCount: ctx.mediaAssets.length,
          screenshotUsed: ctx.screenshotUsed,
          warnings: ctx.warnings,
        })

        if (!suggestedCover && ctx.coverAsset) {
          suggestedCover = ctx.coverAsset
        }

        for (const media of ctx.mediaAssets) {
          if (seenMediaUrls.has(media.url)) continue
          seenMediaUrls.add(media.url)
          importedMedia.push(media)
        }
      } else {
        const reason =
          res?.status === "rejected"
            ? res.reason instanceof Error
              ? res.reason.message
              : String(res.reason)
            : "Fetch failed"
        const hint = hintByUrl.get(targetUrl)
        if (hint && (hint.title || hint.description || hint.image)) {
          fetchedContexts.push({
            finalUrl: targetUrl,
            siteName: (() => {
              try {
                return new URL(targetUrl).hostname.replace(/^www\./, "")
              } catch {
                return null
              }
            })(),
            title: hint.title ?? null,
            description: hint.description ?? null,
            author: null,
            publishedTime: null,
            textContent: "",
            coverAsset: null,
            mediaAssets: [],
            screenshotUsed: false,
            warnings: [`Live fetch failed (${reason}); used saved link preview metadata.`],
          })
        }
        sources.push({
          url: targetUrl,
          title: hint?.title ?? null,
          siteName: null,
          description: hint?.description ?? null,
          fetched: false,
          imageCount: 0,
          screenshotUsed: false,
          warnings: [reason],
        })
      }
    }
  }

  // Collect existing attachments / markdown images already inside the note/body
  const extractedRefs = extractMemoAttachmentRefs(cleanedBody, null)
  const existingAttachments = [...(input.existingAttachments ?? [])]
  for (const ref of extractedRefs) {
    if (!existingAttachments.some((a) => a.url === ref.url)) {
      existingAttachments.push({ url: ref.url, filename: ref.filename })
    }
  }

  // Resolve existing media URLs (or hint preview images) to MediaAsset records for Cover fallback
  const hintImageUrls = combinedHints
    .map((h) => h.image)
    .filter((u): u is string => typeof u === "string" && Boolean(u.trim()))
  const urlsToResolve = Array.from(
    new Set([...existingAttachments.map((a) => a.url), ...hintImageUrls]),
  )
  const resolvedExisting = await resolveExistingImageAssets(urlsToResolve)

  if (!suggestedCover) {
    for (const attachment of existingAttachments) {
      const matched = resolvedExisting.get(attachment.url)
      if (matched) {
        suggestedCover = matched
        break
      }
    }
  }

  if (!suggestedCover && !input.signal?.aborted) {
    for (const hintUrl of hintImageUrls) {
      if (input.signal?.aborted) break
      const matched = resolvedExisting.get(hintUrl)
      if (matched) {
        suggestedCover = matched
        break
      }
      if (/^https?:\/\//i.test(hintUrl)) {
        const imported = await importRemoteImage(hintUrl, {
          tagNames: [LINK_PREVIEW_MEDIA_TAG],
          signal: input.signal,
        }).catch(() => null)
        if (imported) {
          suggestedCover = imported
          importedMedia.push({ ...imported, alt: "Link preview image" })
          seenMediaUrls.add(imported.url)
          break
        }
      }
    }
  }

  // Resolve language & editorial intent
  const resolvedLanguage = resolveTargetLanguage(
    `${isUrlLike(rawTitle) ? "" : rawTitle}\n${cleanedBody}`,
    input.language,
    input.fallbackLanguage || "vi",
  )

  const intent = analyzeContentIntent({
    mode: input.mode,
    title: rawTitle,
    body: cleanedBody,
    hasUrls: researchUrls.length > 0 || fetchedContexts.length > 0,
    focus: input.focus,
  })

  // Build available media catalog for the AI (distinct from cover when extra images exist)
  const bodyMediaLines: string[] = []
  for (const att of existingAttachments) {
    bodyMediaLines.push(
      `- URL: ${att.url} | Source: Existing attachment (${att.alt || att.filename || "image"})`,
    )
  }
  for (const media of importedMedia) {
    const isSameAsCover = suggestedCover && media.url === suggestedCover.url
    if (isSameAsCover && !media.isScreenshot) {
      // Hero cover already renders above the article; avoid duplicating it at top of body unless needed
      continue
    }
    const kindLabel = media.isScreenshot ? "Webpage screenshot" : "Extracted page image"
    bodyMediaLines.push(
      `- URL: ${media.url} | Source: ${kindLabel}${media.alt ? ` | Alt: ${media.alt}` : ""}`,
    )
  }

  const promptKey = input.mode === "from_note" ? "article_writing" : "article_improve"
  const promptRecord = await getAiPrompt(promptKey).catch(() => null)
  const baseSystemPrompt =
    promptRecord?.prompt ||
    "You are Lily, an expert personal blog editor and tech writer. Transform rough notes, links, and drafts into complete, engaging, well-structured Markdown articles with accurate metadata. Return valid JSON."

  const systemPrompt = `${baseSystemPrompt}

Critical Rules:
- Always ground factual claims about linked pages in the provided Fetched Webpage Context and the author's input. Never fabricate specs, benchmarks, or details that are not in the sources or notes.
- NEVER invent or guess image URLs. You may ONLY embed image URLs explicitly listed under "Available Verified Media" (or already present in the author's draft).
- Note that a Hero Cover Image (${suggestedCover ? suggestedCover.url : "none yet"}) is rendered automatically at the top of the published post, so do not duplicate the cover image at line 1 of the body; embed additional screenshots or in-page images inside relevant sections instead.
- Never include raw \`:::link-details\` blocks in your output.
- Return ONLY a valid JSON object matching the exact schema requested.`

  const intentGuidance =
    intent === "link_showcase"
      ? `Editorial Task (LINK SHOWCASE):
The author provided link(s) with little or no prose, wanting a complete article introducing/reviewing the linked resource(s).
Using the fetched page context below:
1. Craft a clear, compelling article title (NEVER use a raw URL as the title).
2. Write a hooky 1-2 sentence summary.
3. Write a complete, well-structured Markdown article introducing what this link is, why it matters, its key highlights/features/takeaways, and how readers can use or explore it. Include clean Markdown links to the source URL(s) and embed relevant verified screenshots/images if listed.`
      : intent === "sparse_expand"
        ? `Editorial Task (EXPAND NOTE INTO COMPLETE ARTICLE):
The author provided rough notes, bullets, or a brief idea.
Turn this seed into a complete, cohesive, publish-ready piece while preserving 100% of the author's core ideas, voice, code blocks, attached media, and references. Add clear structure (headings, smooth transitions, takeaways) and fill all missing metadata.`
        : intent === "seo_only"
          ? `Editorial Task (METADATA & SEO FOCUS):
Keep the existing body prose intact (only fix glaring formatting issues if needed, or return it verbatim if solid). Focus on crafting/improving a strong title (if missing or URL-like), compelling 1-2 sentence summary, SEO title (<60 chars), SEO description (<160 chars), and 2-5 relevant tags.`
          : `Editorial Task (COMPLETE EDITORIAL POLISH):
Review and elevate the article's title, structure, clarity, flow, and grammar while preserving the author's voice, code blocks, links, and media. Generate or refine summary, SEO title (<60 chars), SEO description (<160 chars), and tags.`

  const fetchedContextSection =
    fetchedContexts.length > 0
      ? fetchedContexts
          .map((ctx, idx) => {
            const parts = [
              `### Source ${idx + 1}: ${ctx.finalUrl}`,
              ctx.siteName ? `Site: ${ctx.siteName}` : "",
              ctx.title ? `Page Title: ${ctx.title}` : "",
              ctx.author ? `Author: ${ctx.author}` : "",
              ctx.description ? `Meta Description: ${ctx.description}` : "",
              ctx.textContent
                ? `Extracted Page Content:\n${ctx.textContent}`
                : "(No body text extracted)",
            ]
            return parts.filter(Boolean).join("\n")
          })
          .join("\n\n")
      : "(No external URLs fetched)"

  const userPrompt = `
${intentGuidance}

${buildPostTypeGuidance(postType, intent)}

Output Language: ${resolvedLanguage}
${input.tone ? `Tone: ${input.tone}` : ""}
${input.instructions ? `Author Instructions: ${input.instructions}` : ""}

Current Title: ${rawTitle && !isUrlLike(rawTitle) ? rawTitle : "(None — please generate a compelling title)"}
Current External URL: ${rawExternalUrl || "(None)"}
Current Summary: ${input.summary?.trim() || "(None — please generate a compelling 1-2 sentence summary)"}
Current SEO Title: ${input.seoTitle?.trim() || "(None — please generate under 60 chars)"}
Current SEO Description: ${input.seoDescription?.trim() || "(None — please generate under 160 chars)"}
Current Tags: ${input.tags?.length ? input.tags.join(", ") : "(None — suggest 2-5 relevant tags)"}

Author's Note / Current Body:
${cleanedBody || "(Empty — build from the external URL and context below)"}

Available Verified Media (safe to embed in Markdown body using ![caption](url)):
${bodyMediaLines.length > 0 ? bodyMediaLines.join("\n") : "(None — do not invent image URLs)"}

Fetched Webpage Context:
${fetchedContextSection}

Return ONLY a valid JSON object matching this schema:
{
  "title": "Compelling title in ${resolvedLanguage}",
  "summary": "Concise 1-2 sentence summary/hook in ${resolvedLanguage}",
  "body": "Complete Markdown body in ${resolvedLanguage}",
  "seoTitle": "Search-optimized title under 60 chars",
  "seoDescription": "Engaging meta description under 160 chars",
  "tags": ["tag1", "tag2", "tag3"],
  "notes": ["Brief editorial note on what was researched/created/improved"]
}
`.trim()

  input.signal?.throwIfAborted?.()
  input.onStage?.("generating")

  const temperature = intent === "full_polish" || intent === "seo_only" ? 0.35 : 0.6
  const rawResponse = await callAiChat({
    systemPrompt,
    userPrompt,
    temperature,
    jsonMode: true,
    signal: input.signal,
  })

  const parsed = extractJsonFromResponse<{
    title?: unknown
    summary?: unknown
    body?: unknown
    seoTitle?: unknown
    seoDescription?: unknown
    tags?: unknown
    notes?: unknown
  }>(rawResponse)

  const fallbackTitle =
    (rawTitle && !isUrlLike(rawTitle) ? rawTitle : "") ||
    fetchedContexts[0]?.title ||
    fetchedContexts[0]?.siteName ||
    "Untitled Article"

  const finalTitle =
    typeof parsed.title === "string" && parsed.title.trim() ? parsed.title.trim() : fallbackTitle
  const finalSummary =
    typeof parsed.summary === "string" && parsed.summary.trim()
      ? parsed.summary.trim()
      : input.summary?.trim() || fetchedContexts[0]?.description || ""
  const finalBody =
    intent === "seo_only" && cleanedBody
      ? cleanedBody
      : typeof parsed.body === "string" && parsed.body.trim()
        ? parsed.body.trim()
        : cleanedBody

  const finalSeoTitle =
    typeof parsed.seoTitle === "string" && parsed.seoTitle.trim()
      ? parsed.seoTitle.trim()
      : input.seoTitle?.trim() || finalTitle.slice(0, 60)

  const finalSeoDescription =
    typeof parsed.seoDescription === "string" && parsed.seoDescription.trim()
      ? parsed.seoDescription.trim()
      : input.seoDescription?.trim() || finalSummary.slice(0, 160)

  const finalTags = normalizeTags(parsed.tags, input.tags ?? [])
  const finalNotes = Array.isArray(parsed.notes)
    ? parsed.notes.filter((n): n is string => typeof n === "string" && Boolean(n.trim()))
    : []

  return {
    title: finalTitle,
    summary: finalSummary,
    body: finalBody,
    seoTitle: finalSeoTitle,
    seoDescription: finalSeoDescription,
    tags: finalTags,
    notes: finalNotes,
    suggestedCover,
    importedMedia,
    sources,
    detectedIntent: intent,
    resolvedLanguage,
  }
}

/**
 * Draft a complete article/post directly from a saved note/memo, preserving attachments,
 * stripping internal link-details syntax, fetching linked URLs, and suggesting a cover image.
 */
export async function draftArticleFromMemo(
  memo: MemoItem,
  options?: {
    postType?: ContentType
    title?: string
    summary?: string
    body?: string
    tags?: string[]
    language?: string
    fallbackLanguage?: string
    tone?: string
    instructions?: string
    captureScreenshot?: "auto" | "always" | "never"
    signal?: AbortSignal
    onStage?: (stage: "researching" | "generating") => void
  },
): Promise<ImprovedArticleResult> {
  const meta = (memo.metadata ?? null) as MemoMetadata | null
  const memoTags = Array.isArray(meta?.tags)
    ? meta.tags.filter((t): t is string => typeof t === "string" && Boolean(t.trim()))
    : []

  const rawBody = options?.body !== undefined ? options.body : memo.content
  const parsed = parseAndStripLinkDetails(rawBody)
  const attachments = extractMemoAttachmentRefs(memo.content, meta)

  const metaLinkHints = Array.isArray(meta?.links)
    ? meta.links
        .filter((l) => l && typeof l.url === "string" && l.url.trim())
        .map((l) => ({
          url: l.url,
          title: l.title ?? null,
          description: l.description ?? null,
          image: l.image ?? null,
        }))
    : []

  return smartTransformArticle({
    mode: "from_note",
    postType: options?.postType ?? "article",
    title: options?.title,
    summary: options?.summary,
    body: parsed.cleanedMarkdown,
    tags: Array.from(new Set([...memoTags, ...(options?.tags ?? [])])),
    language: options?.language || "auto",
    fallbackLanguage: options?.fallbackLanguage || "vi",
    tone: options?.tone,
    instructions: options?.instructions,
    fetchLinks: true,
    captureScreenshot: options?.captureScreenshot ?? "auto",
    existingAttachments: attachments.map((a) => ({
      url: a.url,
      filename: a.filename,
    })),
    linkDetailsHints: [...parsed.detailsList, ...metaLinkHints],
    signal: options?.signal,
    onStage: options?.onStage,
  })
}
