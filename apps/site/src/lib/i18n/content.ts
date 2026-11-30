import { DEFAULT_LOCALE, LOCALES } from "./locale"

export interface ContentTranslationShape {
  locale: string
  title: string
  summary?: string | null
  body: string
  seoTitle?: string | null
  seoDescription?: string | null
}

export interface ContentLocalizationInput {
  title: string
  summary?: string | null
  body: string
  seoTitle?: string | null
  seoDescription?: string | null
  primaryLanguage?: string | null
  allowedLanguages?: string[] | null
  languageFallbacks?: Record<string, string> | null
}

export interface LocalizedContentFields {
  title: string
  summary: string | null
  body: string
  seoTitle: string | null
  seoDescription: string | null
}

export interface ContentLocalizationResult {
  primaryLocale: string
  activeLocale: string
  availableLocales: string[]
  allowedLocales: string[]
  translationByLocale: Record<string, LocalizedContentFields>
  activeContent: LocalizedContentFields
}

/**
 * Resolve available translations and the active display locale for a content item
 * based on requested locale, allowed languages, and per-language fallbacks.
 */
export function resolveContentLocalization(
  item: ContentLocalizationInput,
  translations: ContentTranslationShape[],
  requestedLocale?: string | null,
): ContentLocalizationResult {
  const primaryLocale = item.primaryLanguage?.trim() || DEFAULT_LOCALE
  const primaryEntry: LocalizedContentFields = {
    title: item.title,
    summary: item.summary ?? null,
    body: item.body ?? "",
    seoTitle: item.seoTitle ?? null,
    seoDescription: item.seoDescription ?? null,
  }
  const availableLocales = [primaryLocale]
  const translationByLocale: Record<string, LocalizedContentFields> = {
    [primaryLocale]: primaryEntry,
  }

  for (const tr of translations) {
    const loc = tr.locale?.trim()
    if (!loc || !tr.title?.trim() || loc === primaryLocale) continue
    if (!availableLocales.includes(loc)) {
      availableLocales.push(loc)
    }
    translationByLocale[loc] = {
      title: tr.title,
      summary: tr.summary ?? null,
      body: tr.body ?? "",
      seoTitle: tr.seoTitle ?? null,
      seoDescription: tr.seoDescription ?? null,
    }
  }

  const rawAllowed = item.allowedLanguages?.length ? item.allowedLanguages : [...LOCALES]
  const allowedLocales = Array.from(new Set([...availableLocales, ...rawAllowed]))
  const requested = requestedLocale?.trim() || primaryLocale

  let activeLocale = primaryLocale
  if (availableLocales.includes(requested)) {
    activeLocale = requested
  } else if (allowedLocales.includes(requested)) {
    const customFallback = item.languageFallbacks?.[requested]
    if (customFallback && availableLocales.includes(customFallback)) {
      activeLocale = customFallback
    } else if (availableLocales.includes("en") && requested !== "en") {
      activeLocale = "en"
    } else {
      activeLocale = primaryLocale
    }
  }

  const activeContent = translationByLocale[activeLocale] ?? primaryEntry

  return {
    primaryLocale,
    activeLocale,
    availableLocales,
    allowedLocales,
    translationByLocale,
    activeContent,
  }
}
