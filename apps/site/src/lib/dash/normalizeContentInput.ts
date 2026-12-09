import { getContentTypeMeta, parseContentType } from "../contentTypes"
import type { ContentStatus, ContentType } from "../models/content"

export type TranslationInput = {
  locale: string
  title: string
  summary?: string | null
  body: string
  seoTitle?: string | null
  seoDescription?: string | null
}

export type NormalizedDashContent = {
  type: ContentType
  title: string
  body: string
  summary: string | undefined
  seoTitle?: string | null
  seoDescription?: string | null
  externalUrl: string | null
  mediaIds: string[]
  /** Optional cover media asset id (all types). Empty string clears on update. */
  coverMediaId: string | null
  tagNames: string[]
  slugInput: string | undefined
  action: string
  status: ContentStatus
  password?: string
  scheduledAt: Date | null
  primaryLanguage: string
  allowedLanguages: string[]
  languageFallbacks: Record<string, string>
  translations: TranslationInput[]
}

export type NormalizeError = { field?: string; message: string }

function looksLikeHttpUrl(value: string): boolean {
  try {
    const u = new URL(value)
    return u.protocol === "http:" || u.protocol === "https:"
  } catch {
    return false
  }
}

function hostnameTitle(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return url
  }
}

function parseMediaIds(form: FormData): string[] {
  const repeated = form.getAll("media_ids").flatMap((v) =>
    String(v)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  )
  const csv = form.get("media_ids")?.toString()
  if (csv && repeated.length === 0) {
    return csv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  }
  return [...new Set(repeated)]
}

/** Normalize + validate dash create/update form fields. */
export function normalizeDashContentInput(form: FormData):
  | {
      ok: true
      data: NormalizedDashContent
    }
  | {
      ok: false
      error: NormalizeError
    } {
  const typeRaw = form.get("type")?.toString() ?? "post"
  const type = parseContentType(typeRaw)
  if (!type) {
    return { ok: false, error: { field: "type", message: "Invalid content type." } }
  }

  const meta = getContentTypeMeta(type)
  let title = form.get("title")?.toString().trim() ?? ""
  const body = form.get("body")?.toString() ?? ""
  const summary = form.get("summary")?.toString().trim() || undefined
  const seoTitle = form.get("seo_title")?.toString().trim() || null
  const seoDescription = form.get("seo_description")?.toString().trim() || null
  const slugInput = form.get("slug")?.toString().trim() || undefined
  const action = form.get("action")?.toString() ?? "draft"
  let statusRaw = form.get("status")?.toString()?.trim() as ContentStatus | undefined
  if (
    !statusRaw ||
    !["draft", "scheduled", "public", "unlisted", "protected", "published"].includes(statusRaw)
  ) {
    statusRaw = action === "publish" ? "public" : "draft"
  }
  const status: ContentStatus = statusRaw === "published" ? "public" : statusRaw
  const password = form.get("password")?.toString()?.trim() || undefined

  let scheduledAt: Date | null = null
  if (status === "scheduled") {
    const scheduledRaw = form.get("scheduled_at")?.toString()?.trim() ?? ""
    if (!scheduledRaw) {
      return {
        ok: false,
        error: { field: "scheduled_at", message: "Please select a publish date and time." },
      }
    }
    const parsed = new Date(scheduledRaw)
    if (Number.isNaN(parsed.getTime())) {
      return {
        ok: false,
        error: { field: "scheduled_at", message: "Enter a valid publish date and time." },
      }
    }
    if (parsed.getTime() <= Date.now()) {
      return {
        ok: false,
        error: { field: "scheduled_at", message: "Scheduled publish time must be in the future." },
      }
    }
    scheduledAt = parsed
  }

  const tagNames = (form.get("tags")?.toString() ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)

  let externalUrl: string | null = form.get("external_url")?.toString().trim() || null
  const mediaIds = meta.usesGallery ? parseMediaIds(form) : []
  const coverRaw = form.get("cover_media_id")?.toString().trim() || ""
  const coverMediaId = coverRaw || null

  if (!meta.usesExternalUrl) {
    externalUrl = null
  }

  if (meta.usesExternalUrl) {
    if (!externalUrl) {
      return {
        ok: false,
        error: {
          field: "external_url",
          message: type === "video" ? "Video URL is required." : "URL is required for links.",
        },
      }
    }
    if (!looksLikeHttpUrl(externalUrl)) {
      return {
        ok: false,
        error: { field: "external_url", message: "Enter a valid http(s) URL." },
      }
    }
  }

  if (meta.usesGallery && mediaIds.length === 0) {
    return {
      ok: false,
      error: { field: "media_ids", message: "Add at least one image to the gallery." },
    }
  }

  if (meta.requiresBody && !body.trim()) {
    return {
      ok: false,
      error: {
        field: "body",
        message:
          type === "quote"
            ? "Quote text is required."
            : type === "code"
              ? "Code / notes are required."
              : "Article body is required.",
      },
    }
  }

  if (meta.requiresSummary && !summary) {
    return {
      ok: false,
      error: { field: "summary", message: "Summary is required." },
    }
  }

  if (!title) {
    if (type === "link" && externalUrl) {
      title = hostnameTitle(externalUrl)
    } else if (type === "quote") {
      title = ""
    } else {
      return { ok: false, error: { field: "title", message: "Title is required." } }
    }
  }

  const primaryLanguage = form.get("primary_language")?.toString().trim() || "vi"
  let allowedLanguages: string[] = ["vi", "en", "zh"]
  const allowedLanguagesRaw = form.get("allowed_languages")?.toString()
  if (allowedLanguagesRaw) {
    try {
      const parsed = JSON.parse(allowedLanguagesRaw)
      if (Array.isArray(parsed) && parsed.length > 0) {
        allowedLanguages = parsed.map(String)
      }
    } catch {
      const parts = allowedLanguagesRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
      if (parts.length > 0) allowedLanguages = parts
    }
  }
  if (!allowedLanguages.includes(primaryLanguage)) {
    allowedLanguages.unshift(primaryLanguage)
  }

  const languageFallbacks: Record<string, string> = {}
  const languageFallbacksRaw = form.get("language_fallbacks")?.toString()
  if (languageFallbacksRaw) {
    try {
      const parsed = JSON.parse(languageFallbacksRaw)
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof k === "string" && typeof v === "string" && v) {
            languageFallbacks[k] = v
          }
        }
      }
    } catch {
      // ignore
    }
  }

  let translations: TranslationInput[] = []
  const translationsRaw = form.get("translations_json")?.toString()
  if (translationsRaw) {
    try {
      const parsed = JSON.parse(translationsRaw)
      if (Array.isArray(parsed)) {
        translations = parsed.filter(
          (t): t is TranslationInput =>
            typeof t === "object" &&
            t !== null &&
            typeof t.locale === "string" &&
            t.locale.trim() !== "" &&
            t.locale.trim() !== primaryLanguage &&
            typeof t.title === "string",
        )
      }
    } catch {
      // ignore
    }
  }

  // Any translation with title (or quote body) is inherently allowed
  for (const tr of translations) {
    const hasTranslationContent = Boolean(tr.title?.trim() || (type === "quote" && tr.body?.trim()))
    if (tr.locale && hasTranslationContent && !allowedLanguages.includes(tr.locale)) {
      allowedLanguages.push(tr.locale)
    }
  }

  return {
    ok: true,
    data: {
      type,
      title,
      body,
      summary,
      seoTitle,
      seoDescription,
      externalUrl,
      mediaIds,
      coverMediaId,
      tagNames,
      slugInput,
      action,
      status,
      password,
      scheduledAt,
      primaryLanguage,
      allowedLanguages,
      languageFallbacks,
      translations,
    },
  }
}
