import { describe, expect, it } from "bun:test"
import sharp from "sharp"
import { buildOgSvg, escapeXml, generateOgImage, wrapText } from "./generateOgImage"

describe("generateOgImage", () => {
  describe("escapeXml", () => {
    it("escapes special XML characters", () => {
      expect(escapeXml(`Hello <World> & "Friends" 'Test'`)).toBe(
        "Hello &lt;World&gt; &amp; &quot;Friends&quot; &apos;Test&apos;",
      )
    })
  })

  describe("wrapText", () => {
    it("wraps words within character limits", () => {
      const text = "The quick brown fox jumps over the lazy dog"
      const lines = wrapText(text, 20, 3)
      expect(lines.length).toBeGreaterThan(1)
      expect(lines.length).toBeLessThanOrEqual(3)
      for (const line of lines) {
        expect(line.length).toBeLessThanOrEqual(25)
      }
    })

    it("truncates with ellipsis when text exceeds max lines", () => {
      const text =
        "This is a very long sentence that will definitely exceed multiple lines when wrapped with small character limits."
      const lines = wrapText(text, 20, 2)
      expect(lines.length).toBe(2)
      expect(lines[1].endsWith("…")).toBe(true)
    })
  })

  describe("buildOgSvg", () => {
    it("builds valid SVG containing title and type badge", () => {
      const svg = buildOgSvg({
        title: "Greatest Terminal Setup",
        description: "A fast, modern terminal experience with tmux and fish.",
        type: "post",
        tags: ["terminal", "macos", "cli"],
      })

      expect(svg).toContain('<svg width="1200" height="630"')
      expect(svg).toContain("Greatest Terminal Setup")
      expect(svg).toContain("A fast, modern terminal experience")
      expect(svg).toContain("POST")
      expect(svg).toContain("#terminal")
    })

    it("handles Vietnamese diacritics and special characters", () => {
      const svg = buildOgSvg({
        title: "Nhật ký cá nhân & suy nghĩ về công nghệ",
        description: "Những trải nghiệm và bài học thú vị.",
        type: "article",
      })

      expect(svg).toContain("Nhật ký cá nhân &amp; suy nghĩ")
      expect(svg).toContain("công nghệ")
      expect(svg).toContain("ARTICLE")
    })
  })

  describe("generateOgImage", () => {
    it("generates a valid 1200x630 PNG buffer", async () => {
      const buffer = await generateOgImage({
        title: "Greatest Terminal",
        description: "Optimizing terminal productivity for developers.",
        type: "post",
      })

      expect(buffer).toBeInstanceOf(Buffer)
      expect(buffer.length).toBeGreaterThan(1000)

      const metadata = await sharp(buffer).metadata()
      expect(metadata.width).toBe(1200)
      expect(metadata.height).toBe(630)
      expect(metadata.format).toBe("png")
    })
  })
})
