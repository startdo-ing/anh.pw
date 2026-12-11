import { describe, expect, it } from "bun:test"
import { isMermaidLang, renderMermaidBlock } from "./mermaid"

describe("isMermaidLang", () => {
  it("matches the mermaid info string case-insensitively", () => {
    expect(isMermaidLang("mermaid")).toBe(true)
    expect(isMermaidLang(" Mermaid ")).toBe(true)
    expect(isMermaidLang("mermaid title=flow")).toBe(true)
  })

  it("rejects other or missing languages", () => {
    expect(isMermaidLang(undefined)).toBe(false)
    expect(isMermaidLang("")).toBe(false)
    expect(isMermaidLang("mermaidjs")).toBe(false)
    expect(isMermaidLang("ts")).toBe(false)
  })
})

describe("renderMermaidBlock", () => {
  it("emits a pending placeholder with escaped, trimmed source", () => {
    const html = renderMermaidBlock('  graph TD;\n  A["x"] --> B;  ')
    expect(html).toContain('class="mermaid-diagram"')
    expect(html).toContain('data-mermaid-state="pending"')
    expect(html).toContain(
      '<pre class="mermaid-source"><code>graph TD;\n  A[&quot;x&quot;] --&gt; B;</code></pre>',
    )
    expect(html).toContain('class="mermaid-canvas"')
  })
})
