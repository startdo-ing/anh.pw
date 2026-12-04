import { describe, expect, it } from "bun:test"
import { extractCandidatePageImages, extractReadableHtmlText, extractResearchUrls } from "./unfurl"

describe("unfurl research helpers", () => {
  it("extracts readable main article text and strips nav/scripts/styles", () => {
    const html = `
      <html>
        <head><title>Ignored</title><style>.x{color:red}</style></head>
        <body>
          <nav><a href="/">Home</a><a href="/about">About</a></nav>
          <article>
            <h1>Bun 1.3 Release</h1>
            <p>Bun is a fast all-in-one JavaScript runtime &amp; bundler.</p>
            <h2>Key Highlights</h2>
            <ul>
              <li>Faster startup time</li>
              <li>Native Redis client</li>
            </ul>
          </article>
          <footer>Copyright 2026</footer>
          <script>console.log("ignore me")</script>
        </body>
      </html>
    `
    const text = extractReadableHtmlText(html)
    expect(text).toContain("# Bun 1.3 Release")
    expect(text).toContain("Bun is a fast all-in-one JavaScript runtime & bundler.")
    expect(text).toContain("## Key Highlights")
    expect(text).toContain("- Faster startup time")
    expect(text).not.toContain("console.log")
    expect(text).not.toContain("Home")
    expect(text).not.toContain("Copyright 2026")
  })

  it("extracts meaningful page images while skipping icons, badges, svgs, and tiny thumbnails", () => {
    const baseUrl = new URL("https://example.com/posts/demo")
    const html = `
      <html>
        <body>
          <article>
            <img src="/favicon.ico" alt="icon" />
            <img src="https://img.shields.io/badge/build-passing-green.svg" alt="badge" />
            <img src="/images/tiny.png" width="32" height="32" alt="avatar" />
            <img src="/images/hero-diagram.png" alt="Architecture diagram" width="1200" height="630" />
            <img data-src="https://cdn.example.com/screenshot.webp" alt="App UI" />
          </article>
        </body>
      </html>
    `
    const images = extractCandidatePageImages(html, baseUrl)
    expect(images).toEqual([
      { url: "https://example.com/images/hero-diagram.png", alt: "Architecture diagram" },
      { url: "https://cdn.example.com/screenshot.webp", alt: "App UI" },
    ])
  })

  it("extracts unique research URLs while skipping media assets, code blocks, and link-details", () => {
    const markdown = [
      "Check out https://bun.sh/blog/bun-v1.3 and [Astro Docs](https://docs.astro.build).",
      "",
      ":::link-details[https://bun.sh/blog/bun-v1.3]",
      "title: Bun 1.3",
      "image: https://assets.anh.pw/media/preview.webp",
      ":::",
      "",
      "![screenshot](https://assets.anh.pw/media/abc/shot.png)",
      "https://example.com/photo.jpg",
      "```ts",
      'const ignored = "https://ignored-in-code.example.com"',
      "```",
    ].join("\n")

    const urls = extractResearchUrls(markdown, ["https://bun.sh/blog/bun-v1.3"])
    expect(urls).toEqual(["https://bun.sh/blog/bun-v1.3", "https://docs.astro.build/"])
  })
})
