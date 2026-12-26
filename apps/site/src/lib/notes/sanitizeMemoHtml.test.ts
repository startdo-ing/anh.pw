import { describe, expect, mock, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { finishHtml, prepareMarkdown } from "@startdoing/markdown-editor/render"
import DOMPurify from "isomorphic-dompurify"
import { Marked } from "marked"
import { composeCaptureContent } from "../capture/compose"
import { readInboundEmail } from "../capture/email"
import { buildKnowledgeRefHtml } from "../knowledge/renderRef"
import { SITE_EMBED_PROVIDERS } from "../markdown/config"
import { enrichUnlinkedPersonMentionsHtml } from "../relationships/mentions"
import { renderLimitHooks } from "./renderLimits"
import { sanitizeMemoHtml } from "./sanitizeMemoHtml"

const marked = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    link: ({ href, text }) =>
      `<a href="${href}" target="_blank" rel="noopener noreferrer" class="memo-link">${text}</a>`,
  },
})

marked.use({ hooks: renderLimitHooks })

/** The unsafe part of the note pipeline, then the sanitizer. */
function render(content: string): string {
  const prepared = prepareMarkdown(content, {
    features: { embeds: true },
    embedProviders: SITE_EMBED_PROVIDERS,
  })
  return sanitizeMemoHtml(finishHtml(marked.parse(prepared.markdown) as string, prepared))
}

const IMG = "<img src=x onerror=alert(1)>"
const LIVE = /<[^>]*\son\w+\s*=|<script|javascript:|<form|srcdoc/i

function mail(fields: Record<string, string>): string {
  const read = readInboundEmail({ from: "me@example.com", ...fields } as never, ["me@example.com"])
  return (read as { content?: string }).content ?? ""
}

describe("sanitizeMemoHtml", () => {
  test("nothing captured from outside can run", () => {
    const contents = [
      mail({ subject: "hi", text: IMG }),
      mail({ subject: "hi", html: "<p>&lt;img src=x onerror=alert(1)&gt;</p>" }),
      mail({ subject: IMG, text: "x" }),
      composeCaptureContent(
        { title: "", url: "https://evil.example/", text: "", note: "" },
        { title: IMG },
      ),
      composeCaptureContent({ title: "t", url: "https://evil.example/", text: IMG, note: "" }),
      "[x](javascript:alert(1))",
      "[x](JaVaScRiPt&#58;alert(1))",
      "<svg><script>alert(1)</script></svg>",
      "<svg onload=alert(1)></svg>",
      "<a href='javascript:alert(1)'>x</a>",
      '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
      '<form action="/api/x"><button formaction="javascript:alert(1)">go</button></form>',
      "<math><mi xlink:href='javascript:alert(1)'>x</mi></math>",
    ]
    for (const content of contents) {
      expect(content).not.toBe("")
      expect(render(content)).not.toMatch(LIVE)
    }
  })

  test("only the known video hosts may be framed", () => {
    expect(render('<iframe src="javascript:alert(1)"></iframe>')).not.toMatch(LIVE)
    expect(render('<IFRAME SRC="https://evil.example/"></IFRAME>')).not.toContain("evil.example")
    expect(render('<iframe src="https://evil.example/"></iframe>')).not.toContain("evil.example")
    expect(render("@[video](https://www.youtube.com/watch?v=dQw4w9WgXcQ)")).toContain("dQw4w9WgXcQ")
  })

  test("a note cannot draw over the app, but keeps harmless styles", () => {
    expect(sanitizeMemoHtml('<div style="position:fixed;inset:0">x</div>')).toBe("<div>x</div>")
    expect(sanitizeMemoHtml('<p style="background:url(https://e.example/t.gif)">x</p>')).toBe(
      "<p>x</p>",
    )
    const sized = '<img style="width:200px;max-width:100%;height:auto;" src="/a.png" alt="a">'
    expect(sanitizeMemoHtml(sized)).toBe(sized)
    const shiki = '<span style="color:#D73A49;--shiki-dark:#F97583">const</span>'
    expect(sanitizeMemoHtml(shiki)).toBe(shiki)
  })

  test("the markup the app itself adds survives", () => {
    const attrs = (html: string) => (html.match(/[\w-]+="[^"]*"/g) ?? []).sort()
    for (const html of [
      '<ul><li><input type="checkbox" class="task-checkbox" checked="" aria-label="Buy milk"> Buy milk<button type="button" class="task-drag-handle" aria-label="Reorder" aria-pressed="false" title="Drag"><svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="3.5" r="1.25"></circle></svg></button></li></ul>',
      '<button type="button" class="inline-tag-pill" data-tag="chi-tiêu" aria-label="Filter">#chi-tiêu</button>',
      '<a href="https://a.example/?a=1&amp;b=2" target="_blank" rel="noopener noreferrer" class="memo-link" data-link-details="true" data-link-title="T" data-link-image="/x.png">a</a>',
      enrichUnlinkedPersonMentionsHtml("<p>hi @Minh Anh</p>"),
      buildKnowledgeRefHtml(
        {
          targetType: "memo",
          targetId: "1b4e28ba-2fa1-11d2-883f-0016d3cca427",
          status: "active",
          title: "Note",
          description: "d",
          href: "/notes?note=1",
          contentType: null,
          maturity: null,
        } as never,
        null,
      ),
    ]) {
      expect(attrs(sanitizeMemoHtml(html))).toEqual(attrs(html))
    }
  })

  test("the note renderer returns nothing that has not been through here", () => {
    const source = readFileSync(join(import.meta.dir, "../../components/NotesApp.svelte"), "utf8")
    const start = source.indexOf("function renderMemoHtml(")
    const body = source.slice(start, source.indexOf("\n  }\n", start))
    const returns = body
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /(^|\s)return /.test(line) && /html|content/i.test(line))
      .filter((line) => !line.endsWith('return ""'))
      .filter((line) => !/KnowledgeRefHtml\(/.test(line))
    expect(returns.length).toBeGreaterThan(0)
    for (const line of returns) expect(line).toMatch(/return (sanitizeMemoHtml|escapeHtml)\(/)
  })

  test("a note built to be slow is refused quickly; ordinary structure is not", () => {
    for (const content of [
      ">".repeat(12_000),
      "<b>".repeat(3_990),
      "*a_".repeat(6_000),
      `${"+ ".repeat(5_000)}a`,
      "[".repeat(12_000),
    ]) {
      const began = performance.now()
      expect(() => render(content)).toThrow()
      expect(performance.now() - began).toBeLessThan(1_500)
    }
    const code = `\`\`\`html\n${"<div>\n".repeat(2_000)}\n\`\`\``
    const list = Array.from({ length: 20 }, (_, i) => `${"  ".repeat(i)}- level`).join("\n")
    const table = `| a | b |\n|---|---|\n${"| 1 | *2* |\n".repeat(800)}`
    for (const content of [code, list, table]) expect(render(content)).not.toBe("")
  })

  test("links cannot reach back into the app's tab", () => {
    const html = sanitizeMemoHtml('<a href="https://e.example" target="_top" rel="opener">x</a>')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(
      sanitizeMemoHtml('<button command="show-modal" commandfor="x" popover="">x</button>'),
    ).toBe("<button>x</button>")
    expect(sanitizeMemoHtml('<p style="translate:0 -900px;margin:-9in">x</p>')).toBe("<p>x</p>")
  })

  test("the editor preview sanitizes after its last change to the HTML", async () => {
    mock.module("../toast", () => ({ toast: {} }))
    const { createSitePreviewRenderer } = await import("../markdown/client")
    const html = await createSitePreviewRenderer({ personMentions: true })(
      '<p title="&gt; @Foo &lt;img src=x onerror=alert(1)&gt;">hi</p>\n\nhi @Minh',
    )
    // Parsed like a browser does: as text inside an attribute it is harmless, as an element it is not.
    const parsed = DOMPurify.sanitize(html, { RETURN_DOM: true }) as unknown as Element
    expect(parsed.querySelectorAll("img")).toHaveLength(0)
    expect(html).toContain("data-person-mention")
  })
})
