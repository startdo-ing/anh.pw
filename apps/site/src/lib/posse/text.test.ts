import { describe, expect, test } from "bun:test"
import { buildPostText } from "./text"
import { formatPosseResults } from "./types"

describe("buildPostText", () => {
  test("includes title, summary, and url path", () => {
    process.env.APP_URL = "https://anh.pw"
    const text = buildPostText({
      title: "Hello",
      summary: "World",
      slug: "hello",
    })
    expect(text).toContain("Hello")
    expect(text).toContain("World")
    expect(text).toContain("https://anh.pw/posts/hello")
  })

  test("respects maxLen for X-sized posts", () => {
    process.env.APP_URL = "https://anh.pw"
    const text = buildPostText(
      {
        title: "T".repeat(100),
        summary: "S".repeat(200),
        slug: "long",
      },
      280,
    )
    expect(text.length).toBeLessThanOrEqual(280)
    expect(text).toContain("https://anh.pw/posts/long")
  })
})

describe("formatPosseResults", () => {
  test("summarizes mixed outcomes", () => {
    const s = formatPosseResults([
      { channel: "x", ok: true, message: "Posted" },
      { channel: "facebook", ok: false, skipped: true, message: "Not configured" },
      { channel: "zalo", ok: false, message: "boom" },
    ])
    expect(s).toBe("POSSE: X (Twitter) ok, Facebook skipped, Zalo OA failed.")
  })
})
