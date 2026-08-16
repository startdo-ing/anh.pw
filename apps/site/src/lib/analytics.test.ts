import { describe, expect, test } from "bun:test"
import { analyticsBodyHtml, analyticsHeadHtml, parseGoogleAnalyticsInput } from "./analytics"

describe("parseGoogleAnalyticsInput", () => {
  test("empty input disables tracking", () => {
    expect(parseGoogleAnalyticsInput("")).toEqual({ ok: true, tag: null })
    expect(parseGoogleAnalyticsInput("   \n")).toEqual({ ok: true, tag: null })
  })

  test("accepts a GA4 measurement ID", () => {
    expect(parseGoogleAnalyticsInput("G-ABC123XYZ")).toEqual({
      ok: true,
      tag: { kind: "gtag", id: "G-ABC123XYZ" },
    })
  })

  test("normalizes lowercase IDs", () => {
    expect(parseGoogleAnalyticsInput("g-abc123xyz")).toEqual({
      ok: true,
      tag: { kind: "gtag", id: "G-ABC123XYZ" },
    })
  })

  test("accepts Google tag, Universal Analytics, and GTM IDs", () => {
    expect(parseGoogleAnalyticsInput("GT-WXYZ9")).toEqual({
      ok: true,
      tag: { kind: "gtag", id: "GT-WXYZ9" },
    })
    expect(parseGoogleAnalyticsInput("UA-123456-1")).toEqual({
      ok: true,
      tag: { kind: "gtag", id: "UA-123456-1" },
    })
    expect(parseGoogleAnalyticsInput("GTM-N7K3X2")).toEqual({
      ok: true,
      tag: { kind: "gtm", id: "GTM-N7K3X2" },
    })
  })

  test("extracts the ID from a gtag snippet", () => {
    const snippet = `<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-9EXAMPLE0"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'G-9EXAMPLE0');
</script>`
    expect(parseGoogleAnalyticsInput(snippet)).toEqual({
      ok: true,
      tag: { kind: "gtag", id: "G-9EXAMPLE0" },
    })
  })

  test("extracts the ID from a GTM snippet", () => {
    const snippet = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});})(window,document,'script','dataLayer','GTM-ABC1234');`
    expect(parseGoogleAnalyticsInput(snippet)).toEqual({
      ok: true,
      tag: { kind: "gtm", id: "GTM-ABC1234" },
    })
  })

  test("rejects text without a tracking ID", () => {
    const result = parseGoogleAnalyticsInput("please track this site")
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toContain("Could not find a Google Analytics ID")
    }
  })

  test("rejects markup that is not a tracking ID", () => {
    const result = parseGoogleAnalyticsInput(`"><script>alert(1)</script>`)
    expect(result.ok).toBe(false)
  })
})

describe("analytics snippets", () => {
  test("gtag head includes the measurement ID and no extra markup", () => {
    const html = analyticsHeadHtml({ kind: "gtag", id: "G-ABC123XYZ" })
    expect(html).toContain("https://www.googletagmanager.com/gtag/js?id=G-ABC123XYZ")
    expect(html).toContain("gtag('config','G-ABC123XYZ')")
    expect(html.startsWith("<script")).toBe(true)
    expect(html).not.toMatch(/onerror|javascript:/i)
  })

  test("gtm body iframe uses the container ID", () => {
    const html = analyticsBodyHtml({ kind: "gtm", id: "GTM-ABC1234" })
    expect(html).toContain("id=GTM-ABC1234")
    expect(analyticsBodyHtml({ kind: "gtag", id: "G-ABC123XYZ" })).toBe("")
  })
})
