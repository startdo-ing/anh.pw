import { afterEach, describe, expect, test } from "bun:test"
import { codeToHtml } from "shiki"
import {
  clearCodeHighlightCache,
  getCachedHighlightedCode,
  normalizeCodeLang,
  scheduleCodeHighlight,
  shouldHighlightLang,
} from "./codeHighlight"

describe("notes client codeHighlight helpers", () => {
  afterEach(() => {
    clearCodeHighlightCache()
  })

  test("normalizeCodeLang extracts lowercase language token and ignores metadata", () => {
    expect(normalizeCodeLang("ts")).toBe("ts")
    expect(normalizeCodeLang('  TS  title="demo.ts" ')).toBe("ts")
    expect(normalizeCodeLang(".json")).toBe("json")
    expect(normalizeCodeLang("   ")).toBe("")
    expect(normalizeCodeLang(undefined)).toBe("")
  })

  test("shouldHighlightLang skips empty and plain text languages", () => {
    expect(shouldHighlightLang("")).toBe(false)
    expect(shouldHighlightLang("text")).toBe(false)
    expect(shouldHighlightLang("plaintext")).toBe(false)
    expect(shouldHighlightLang("txt")).toBe(false)
    expect(shouldHighlightLang("typescript")).toBe(true)
    expect(shouldHighlightLang("bash")).toBe(true)
  })

  test("scheduleCodeHighlight caches Shiki HTML and notifies once per batch", async () => {
    let notifyCount = 0
    const snippet = "const answer: number = 42"

    expect(getCachedHighlightedCode(snippet, "ts")).toBeNull()

    await new Promise<void>((resolve) => {
      const onHighlighted = () => {
        notifyCount += 1
        resolve()
      }

      scheduleCodeHighlight(snippet, "TS", onHighlighted, {
        highlightFn: (code, lang) => codeToHtml(code, { lang, theme: "github-dark" }),
      })
      // Duplicate scheduling while pending is deduplicated
      scheduleCodeHighlight(snippet, "ts", onHighlighted, {
        highlightFn: (code, lang) => codeToHtml(code, { lang, theme: "github-dark" }),
      })
    })

    const cached = getCachedHighlightedCode(snippet, "ts")
    expect(cached).not.toBeNull()
    expect(cached).toContain('class="shiki github-dark"')
    expect(cached).toContain("color:#")
    expect(notifyCount).toBe(1)
  })

  test("scheduleCodeHighlight marks failed/unsupported languages as null without retrying", async () => {
    let calls = 0
    const onHighlighted = () => {}

    scheduleCodeHighlight("foo", "nonexistent_lang_xyz", onHighlighted, {
      highlightFn: async (code, lang) => {
        calls += 1
        return codeToHtml(code, { lang, theme: "github-dark" })
      },
    })

    await new Promise((r) => setTimeout(r, 30))
    expect(calls).toBe(1)
    expect(getCachedHighlightedCode("foo", "nonexistent_lang_xyz")).toBeNull()

    scheduleCodeHighlight("foo", "nonexistent_lang_xyz", onHighlighted, {
      highlightFn: async () => {
        calls += 1
        return ""
      },
    })
    await new Promise((r) => setTimeout(r, 10))
    expect(calls).toBe(1)
  })
})
