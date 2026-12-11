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
    expect(html).toContain('class="md-embed md-embed--vietcotuong"')
    expect(html).toContain(
      'src="https://share.vietcotuong.com/game/f7a7c4b8-dc9a-4f74-a577-09a750d7f170"',
    )
  })

  it("maps legacy @[vietcotuong](url) embed tag into responsive iframe", async () => {
    const md =
      "@[vietcotuong](https://share.vietcotuong.com/game/f7a7c4b8-dc9a-4f74-a577-09a750d7f170)"
    const html = await renderMarkdown(md)
    expect(html).toContain('class="md-embed md-embed--vietcotuong"')
    expect(html).toContain(
      'src="https://share.vietcotuong.com/game/f7a7c4b8-dc9a-4f74-a577-09a750d7f170"',
    )
  })

  it("hides :::link-details blocks from rendered output and enriches matching links", async () => {
    const md = [
      "Read [Example](https://example.com) later.",
      ":::link-details[https://example.com]",
      "title: Example Domain",
      "description: Summary description here.",
      "image: https://cdn.anh.pw/media/og.webp",
      ":::",
    ].join("\n")

    const html = await renderMarkdown(md)
    expect(html).not.toContain(":::link-details")
    expect(html).not.toContain("Summary description here.</p>")
    expect(html).toContain('data-link-details="true"')
    expect(html).toContain('data-link-title="Example Domain"')
    expect(html).toContain('data-link-description="Summary description here."')
    expect(html).toContain('data-link-image="https://cdn.anh.pw/media/og.webp"')
  })

  it("renders sized images inside GFM tables without splitting cells on |", async () => {
    const md = [
      "| Col A | Col B |",
      "| --- | --- |",
      "| ![cat|small](u.png) | ![|300](v.png) |",
    ].join("\n")

    const html = await renderMarkdown(md)
    expect(html).toContain("<table>")
    expect(html).toContain('<img width="240" src="u.png" alt="cat">')
    expect(html).toContain('<img width="300" src="v.png" alt="">')
  })

  it("turns mermaid fences into source-preserving diagram placeholders", async () => {
    const md = ["```mermaid", "graph TD;", "  A-->B;", "```"].join("\n")

    const html = await renderMarkdown(md)
    expect(html).toContain('class="mermaid-diagram"')
    expect(html).toContain('data-mermaid-state="pending"')
    expect(html).toContain('<pre class="mermaid-source"><code>graph TD;\n  A--&gt;B;</code></pre>')
    expect(html).not.toContain("shiki")
  })
})
