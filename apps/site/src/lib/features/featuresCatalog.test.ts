import { describe, expect, test } from "bun:test"
import { LOCALES } from "../i18n/locale"
import {
  buildPossePreview,
  CAPABILITIES,
  computeTaskProgress,
  FORMAT_DEMOS,
  filterCapabilities,
  GARDEN_REFS,
  INITIAL_GARDEN_TASKS,
  PILLARS,
  PROTOCOL_DEMOS,
  pickText,
  resolveFallbackDemo,
  resolveTrustState,
  STACK_NODES,
  VISIBILITY_DEMOS,
} from "./featuresCatalog"

describe("featuresCatalog locale completeness", () => {
  test("every pillar, format, visibility, protocol, stack node, and capability has non-empty en/vi/zh copy", () => {
    for (const locale of LOCALES) {
      for (const pillar of PILLARS) {
        expect(pickText(pillar.label, locale).trim().length).toBeGreaterThan(0)
        expect(pickText(pillar.headline, locale).trim().length).toBeGreaterThan(0)
        expect(pickText(pillar.narrative, locale).trim().length).toBeGreaterThan(0)
        expect(pickText(pillar.tryLabel, locale).trim().length).toBeGreaterThan(0)
        expect(pillar.highlights.length).toBeGreaterThanOrEqual(3)
        for (const highlight of pillar.highlights) {
          expect(pickText(highlight, locale).trim().length).toBeGreaterThan(0)
        }
      }

      for (const format of FORMAT_DEMOS) {
        expect(pickText(format.label, locale).trim().length).toBeGreaterThan(0)
        expect(pickText(format.tagline, locale).trim().length).toBeGreaterThan(0)
        expect(pickText(format.sampleTitle, locale).trim().length).toBeGreaterThan(0)
        expect(pickText(format.sampleBody, locale).trim().length).toBeGreaterThan(0)
      }

      for (const vis of VISIBILITY_DEMOS) {
        expect(pickText(vis.label, locale).trim().length).toBeGreaterThan(0)
        expect(pickText(vis.summary, locale).trim().length).toBeGreaterThan(0)
      }

      for (const ref of GARDEN_REFS) {
        expect(pickText(ref.title, locale).trim().length).toBeGreaterThan(0)
        expect(pickText(ref.excerpt, locale).trim().length).toBeGreaterThan(0)
      }

      for (const task of INITIAL_GARDEN_TASKS) {
        expect(pickText(task.label, locale).trim().length).toBeGreaterThan(0)
      }

      for (const proto of PROTOCOL_DEMOS) {
        expect(pickText(proto.label, locale).trim().length).toBeGreaterThan(0)
        expect(pickText(proto.summary, locale).trim().length).toBeGreaterThan(0)
        expect(proto.snippet.trim().length).toBeGreaterThan(0)
      }

      for (const node of STACK_NODES) {
        expect(pickText(node.role, locale).trim().length).toBeGreaterThan(0)
        expect(pickText(node.boundary, locale).trim().length).toBeGreaterThan(0)
      }

      for (const cap of CAPABILITIES) {
        expect(pickText(cap.title, locale).trim().length).toBeGreaterThan(0)
        expect(pickText(cap.summary, locale).trim().length).toBeGreaterThan(0)
      }
    }
  })

  test("contains all 7 content formats and >= 20 system capabilities", () => {
    expect(FORMAT_DEMOS.map((f) => f.id).sort()).toEqual([
      "article",
      "code",
      "image",
      "link",
      "post",
      "quote",
      "video",
    ])
    expect(CAPABILITIES.length).toBeGreaterThanOrEqual(20)
  })
})

describe("featuresCatalog interactive helpers", () => {
  test("computeTaskProgress calculates completed count and percentage accurately", () => {
    expect(computeTaskProgress([])).toEqual({ completed: 0, total: 0, percent: 0 })
    expect(computeTaskProgress([{ done: true }, { done: false }, { done: true }])).toEqual({
      completed: 2,
      total: 3,
      percent: 67,
    })
  })

  test("resolveTrustState unlocks trusted auto-approval at 3 approved comments", () => {
    expect(resolveTrustState(0)).toEqual({
      approvedCount: 0,
      threshold: 3,
      isTrusted: false,
      remaining: 3,
    })
    expect(resolveTrustState(2)).toEqual({
      approvedCount: 2,
      threshold: 3,
      isTrusted: false,
      remaining: 1,
    })
    expect(resolveTrustState(3)).toEqual({
      approvedCount: 3,
      threshold: 3,
      isTrusted: true,
      remaining: 0,
    })
    expect(resolveTrustState(-4).approvedCount).toBe(0)
  })

  test("buildPossePreview reflects active channels and canonical URL", () => {
    const active = buildPossePreview(
      { x: true, facebook: false, zalo: true, linkedin: false },
      "https://anh.pw/",
    )
    expect(active.activeChannels).toEqual(["x", "zalo"])
    expect(active.canonicalUrl).toBe("https://anh.pw/posts/digital-desk")
    expect(active.payloadText).toContain("https://anh.pw/posts/digital-desk")

    const none = buildPossePreview({ x: false, facebook: false, zalo: false, linkedin: false })
    expect(none.activeChannels).toEqual([])
    expect(none.payloadText).toContain("Canonical-only")
  })

  test("resolveFallbackDemo matches native, English fallback, and primary language", () => {
    expect(resolveFallbackDemo("en", ["vi", "en"], "vi")).toEqual({
      resolvedLocale: "en",
      strategy: "native",
    })
    expect(resolveFallbackDemo("zh", ["vi", "en"], "vi")).toEqual({
      resolvedLocale: "en",
      strategy: "fallback-en",
    })
    expect(resolveFallbackDemo("zh", ["vi"], "vi")).toEqual({
      resolvedLocale: "vi",
      strategy: "primary",
    })
  })

  test("filterCapabilities filters by category and query across title, summary, and spec", () => {
    const aiOnly = filterCapabilities(CAPABILITIES, "ai", "", "en")
    expect(aiOnly.length).toBeGreaterThan(0)
    expect(aiOnly.every((item) => item.category === "ai")).toBe(true)

    const argonMatches = filterCapabilities(CAPABILITIES, "all", "argon2id", "en")
    expect(argonMatches.some((item) => item.id === "visibility-gates")).toBe(true)

    const localizedMatches = filterCapabilities(CAPABILITIES, "garden", "pin", "vi")
    expect(localizedMatches.some((item) => item.id === "locked-spaces")).toBe(true)

    const none = filterCapabilities(CAPABILITIES, "publishing", "telegram", "en")
    expect(none).toEqual([])
  })
})
