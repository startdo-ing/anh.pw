import { describe, expect, it } from "bun:test"
import {
  convertIframeToMarkdown,
  extractIframeSrc,
  resolveEmbed,
  transformHtmlEmbeds,
  transformMarkdownEmbeds,
} from "./embeds"

describe("embeds", () => {
  it("resolves VietCoTuong game URL", () => {
    const embed = resolveEmbed(
      "https://share.vietcotuong.com/game/f7a7c4b8-dc9a-4f74-a577-09a750d7f170",
    )
    expect(embed).not.toBeNull()
    expect(embed?.provider).toBe("vietcotuong")
    expect(embed?.embedUrl).toBe(
      "https://share.vietcotuong.com/game/f7a7c4b8-dc9a-4f74-a577-09a750d7f170",
    )
    expect(embed?.aspectRatio).toBe("5/4")
  })

  it("resolves YouTube watch, short, and embed URLs", () => {
    const watch = resolveEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
    expect(watch?.provider).toBe("youtube")
    expect(watch?.embedUrl).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")

    const short = resolveEmbed("https://youtu.be/dQw4w9WgXcQ")
    expect(short?.provider).toBe("youtube")
    expect(short?.embedUrl).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")
  })

  it("extracts iframe src from raw pasted HTML", () => {
    const html =
      '<iframe src="https://share.vietcotuong.com/game/123" style="border:0" allowfullscreen></iframe>'
    expect(extractIframeSrc(html)).toBe("https://share.vietcotuong.com/game/123")
    expect(extractIframeSrc("regular text")).toBeNull()
  })

  it("converts raw iframe HTML to Markdown @[embed](url)", () => {
    const html =
      '<p>Here is game: <iframe src="https://share.vietcotuong.com/game/123" style="border:0"></iframe></p>'
    expect(convertIframeToMarkdown(html)).toBe(
      "<p>Here is game: @[embed](https://share.vietcotuong.com/game/123)</p>",
    )
  })

  it("transforms @[embed](url) in markdown to responsive iframe", () => {
    const md =
      "Intro\n\n@[embed](https://share.vietcotuong.com/game/f7a7c4b8-dc9a-4f74-a577-09a750d7f170)\n\nOutro"
    const out = transformMarkdownEmbeds(md)
    expect(out).toContain('<div class="embed-responsive embed--vietcotuong">')
    expect(out).toContain(
      'src="https://share.vietcotuong.com/game/f7a7c4b8-dc9a-4f74-a577-09a750d7f170"',
    )
  })

  it("preserves embeds inside code blocks", () => {
    const md = "```markdown\n@[embed](https://share.vietcotuong.com/game/123)\n```"
    const out = transformMarkdownEmbeds(md)
    expect(out).toBe(md)
  })

  it("transforms standalone recognized URLs in markdown", () => {
    const md =
      "Game:\n\nhttps://share.vietcotuong.com/game/f7a7c4b8-dc9a-4f74-a577-09a750d7f170\n\nDone"
    const out = transformMarkdownEmbeds(md)
    expect(out).toContain('<div class="embed-responsive embed--vietcotuong">')
  })

  it("transforms html embeds for editor preview", () => {
    const html = '<p>@<a href="https://share.vietcotuong.com/game/f7a7c4b8">embed</a></p>'
    const out = transformHtmlEmbeds(html)
    expect(out).toContain('<div class="embed-responsive embed--vietcotuong">')
  })
})
