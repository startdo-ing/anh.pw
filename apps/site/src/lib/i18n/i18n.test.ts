import { describe, expect, it } from "bun:test"
import {
  buildLocaleCookie,
  createTranslator,
  DEFAULT_LOCALE,
  isLocale,
  LOCALE_COOKIE,
  LOCALES,
  localeFlag,
  localeLabel,
  localeToDateLocale,
  localeToHtmlLang,
  parseCookieValue,
  resolveContentLocalization,
  resolveLocale,
  withLangParam,
} from "./index"
import { MESSAGES, type MessageKey } from "./messages"

function extractPlaceholders(value: string): string[] {
  return Array.from(value.matchAll(/\{([a-zA-Z0-9_]+)\}/g), (m) => m[1] ?? "").sort()
}

describe("i18n locale helpers", () => {
  it("validates supported locales and resolves priority order", () => {
    expect(isLocale("en")).toBe(true)
    expect(isLocale("zh")).toBe(true)
    expect(isLocale("vi")).toBe(true)
    expect(isLocale("fr")).toBe(false)
    expect(isLocale(null)).toBe(false)
    expect(isLocale(undefined)).toBe(false)

    expect(resolveLocale("en", "zh")).toBe("en")
    expect(resolveLocale("invalid", "zh")).toBe("zh")
    expect(resolveLocale(null, "invalid")).toBe(DEFAULT_LOCALE)
    expect(resolveLocale(undefined, undefined)).toBe("vi")
  })

  it("maps html lang, date locale, label, and flag", () => {
    expect(localeToHtmlLang("en")).toBe("en")
    expect(localeToHtmlLang("vi")).toBe("vi")
    expect(localeToHtmlLang("zh")).toBe("zh-CN")

    expect(localeToDateLocale("en")).toBe("en-US")
    expect(localeToDateLocale("zh")).toBe("zh-CN")
    expect(localeToDateLocale("vi")).toBe("vi-VN")

    for (const loc of LOCALES) {
      expect(localeLabel(loc).length).toBeGreaterThan(0)
      expect(localeFlag(loc).length).toBeGreaterThan(0)
    }
  })

  it("parses and builds locale cookies cleanly", () => {
    const cookie = buildLocaleCookie("zh")
    expect(cookie).toContain(`${LOCALE_COOKIE}=zh`)
    expect(cookie).toContain("Path=/")
    expect(cookie).toContain("SameSite=Lax")

    expect(parseCookieValue("foo=bar; locale=en; theme=dark", LOCALE_COOKIE)).toBe("en")
    expect(parseCookieValue("foo=bar", LOCALE_COOKIE)).toBeUndefined()
    expect(parseCookieValue(null, LOCALE_COOKIE)).toBeUndefined()
  })

  it("updates lang query param while preserving existing query params", () => {
    expect(withLangParam("/", "", "en")).toBe("/?lang=en")
    expect(withLangParam("/", "?view=films&tag=ai", "zh")).toBe("/?view=films&tag=ai&lang=zh")
    expect(withLangParam("/posts/hello", "?lang=vi&preview=abc", "en")).toBe(
      "/posts/hello?lang=en&preview=abc",
    )
  })
})

describe("i18n message catalog parity", () => {
  const enKeys = Object.keys(MESSAGES.en) as MessageKey[]

  it("has identical, non-empty keys across all locales", () => {
    for (const loc of LOCALES) {
      const keys = Object.keys(MESSAGES[loc]) as MessageKey[]
      expect(keys.length).toBe(enKeys.length)
      for (const key of enKeys) {
        const value = MESSAGES[loc][key]
        expect(typeof value).toBe("string")
        expect(value.trim().length).toBeGreaterThan(0)
      }
    }
  })

  it("keeps interpolation placeholders consistent across en, zh, vi", () => {
    for (const key of enKeys) {
      const expectedVars = extractPlaceholders(MESSAGES.en[key])
      for (const loc of LOCALES) {
        expect(extractPlaceholders(MESSAGES[loc][key])).toEqual(expectedVars)
      }
    }
  })

  it("interpolates variables via createTranslator", () => {
    const tVi = createTranslator("vi")
    expect(tVi.t("daily.description", { date: "2026-11-30" })).toBe("Nội dung đăng ngày 2026-11-30")
    expect(tVi.t("heatmap.cellAria", { date: "2026-11-30", count: 3 })).toBe("2026-11-30: 3 bài")
    expect(tVi.t("post.previewMode", { status: "DRAFT" })).toBe("Chế độ xem trước (DRAFT)")
  })
})

describe("resolveContentLocalization", () => {
  const baseItem = {
    title: "Bài viết gốc",
    summary: "Tóm tắt gốc",
    body: "Nội dung gốc",
    seoTitle: "SEO gốc",
    seoDescription: "Mô tả SEO gốc",
    primaryLanguage: "vi",
    allowedLanguages: ["vi", "en", "zh"],
    languageFallbacks: { zh: "en" },
  }

  const translations = [
    {
      locale: "en",
      title: "Original Post",
      summary: "English summary",
      body: "English body",
      seoTitle: "English SEO",
      seoDescription: "English SEO desc",
    },
  ]

  it("selects exact native translation when available", () => {
    const res = resolveContentLocalization(baseItem, translations, "en")
    expect(res.activeLocale).toBe("en")
    expect(res.primaryLocale).toBe("vi")
    expect(res.availableLocales).toEqual(["vi", "en"])
    expect(res.activeContent.title).toBe("Original Post")
    expect(res.activeContent.summary).toBe("English summary")
  })

  it("uses configured per-language fallback when missing translation is allowed", () => {
    const res = resolveContentLocalization(baseItem, translations, "zh")
    expect(res.activeLocale).toBe("en")
    expect(res.activeContent.title).toBe("Original Post")
  })

  it("falls back to en when allowed and no custom fallback is set", () => {
    const res = resolveContentLocalization(
      { ...baseItem, languageFallbacks: {} },
      translations,
      "zh",
    )
    expect(res.activeLocale).toBe("en")
  })

  it("falls back to primaryLanguage when requested language is disallowed/hidden", () => {
    const res = resolveContentLocalization(
      { ...baseItem, allowedLanguages: ["vi", "en"] },
      translations,
      "zh",
    )
    expect(res.activeLocale).toBe("vi")
    expect(res.activeContent.title).toBe("Bài viết gốc")
  })

  it("ignores empty or duplicate primary-locale translations", () => {
    const res = resolveContentLocalization(
      baseItem,
      [
        { locale: "vi", title: "Should be ignored", body: "ignored" },
        { locale: "zh", title: "   ", body: "empty title" },
      ],
      "vi",
    )
    expect(res.availableLocales).toEqual(["vi"])
    expect(res.activeContent.title).toBe("Bài viết gốc")
  })
})
