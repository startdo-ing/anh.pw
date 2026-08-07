export const LOCALES = ["en", "zh", "vi"] as const

export type Locale = (typeof LOCALES)[number]

export const DEFAULT_LOCALE: Locale = "vi"

export const LOCALE_COOKIE = "locale"

export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

export function isLocale(value: string | null | undefined): value is Locale {
  return value != null && (LOCALES as readonly string[]).includes(value)
}

export function resolveLocale(
  searchParam: string | null | undefined,
  cookieValue: string | null | undefined,
): Locale {
  if (isLocale(searchParam)) return searchParam
  if (isLocale(cookieValue)) return cookieValue
  return DEFAULT_LOCALE
}

export function localeToHtmlLang(locale: Locale): string {
  return locale === "zh" ? "zh-CN" : locale
}

export function localeToDateLocale(locale: Locale): string {
  const map: Record<Locale, string> = {
    en: "en-US",
    zh: "zh-CN",
    vi: "vi-VN",
  }
  return map[locale]
}

export function localeLabel(locale: Locale): string {
  const map: Record<Locale, string> = {
    en: "EN",
    zh: "中文",
    vi: "VI",
  }
  return map[locale]
}

export function localeFlag(locale: Locale): string {
  const map: Record<Locale, string> = {
    en: "🇺🇸",
    zh: "🇨🇳",
    vi: "🇻🇳",
  }
  return map[locale]
}

export function parseCookieValue(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined

  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim()
    const eq = trimmed.indexOf("=")
    if (eq === -1) continue
    const key = trimmed.slice(0, eq)
    if (key !== name) continue
    return decodeURIComponent(trimmed.slice(eq + 1))
  }

  return undefined
}

export function buildLocaleCookie(locale: Locale): string {
  return `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax`
}

export function withLangParam(pathname: string, search: string, locale: Locale): string {
  const params = new URLSearchParams(search)
  params.set("lang", locale)
  const query = params.toString()
  return query ? `${pathname}?${query}` : pathname
}
