import { describe, expect, it } from "bun:test"
import { renderMarkdown } from "./renderMarkdown"

describe("renderMarkdown", () => {
  it("renders simple markdown elements", async () => {
    const html = await renderMarkdown("# Hello World\n\nThis is a paragraph.")
    expect(html).toContain("<h1>Hello World</h1>")
    expect(html).toContain("<p>This is a paragraph.</p>")
  })

  it("passes through embedded iframes intact", async () => {
    const embed =
      '<iframe src="https://share.vietcotuong.com/game/f7a7c4b8-dc9a-4f74-a577-09a750d7f170" style="width:100%;max-width:720px;aspect-ratio:5/4;border:0" loading="lazy" allowfullscreen></iframe>'
    const html = await renderMarkdown(embed)
    expect(html).toContain(embed)
  })

  it("renders @[embed](url) into responsive iframe", async () => {
    const md = "@[embed](https://share.vietcotuong.com/game/f7a7c4b8-dc9a-4f74-a577-09a750d7f170)"
    const html = await renderMarkdown(md)
    expect(html).toContain('class="embed-responsive embed--vietcotuong"')
    expect(html).toContain(
      'src="https://share.vietcotuong.com/game/f7a7c4b8-dc9a-4f74-a577-09a750d7f170"',
    )
  })

  it("renders standalone VietCoTuong URL into responsive iframe", async () => {
    const md =
      "Check this match:\n\nhttps://share.vietcotuong.com/game/f7a7c4b8-dc9a-4f74-a577-09a750d7f170\n\nNice game!"
    const html = await renderMarkdown(md)
    expect(html).toContain('class="embed-responsive embed--vietcotuong"')
    expect(html).toContain(
      'src="https://share.vietcotuong.com/game/f7a7c4b8-dc9a-4f74-a577-09a750d7f170"',
    )
  })
})
