/**
 * Client-side Mermaid hydration.
 *
 * Markdown renderers emit `.mermaid-diagram[data-mermaid-state="pending"]`
 * placeholders containing the original source (see `lib/markdown/mermaid.ts`).
 * This module upgrades them to inline SVG. It only downloads Mermaid when a
 * diagram is actually present, re-renders when the site theme changes, and
 * watches the DOM so editor previews and dynamically inserted notes work.
 */

type MermaidTheme = "light" | "dark"
type MermaidApi = typeof import("mermaid").default

const PENDING_SELECTOR = '.mermaid-diagram[data-mermaid-state="pending"]'
const RENDERED_SELECTOR =
  '.mermaid-diagram[data-mermaid-state="done"], .mermaid-diagram[data-mermaid-state="error"]'
const SOURCE_SELECTOR = "pre.mermaid-source"

let started = false
let scheduled = false
let running = false
let renderCount = 0
let initializedTheme: MermaidTheme | null = null
let mermaidPromise: Promise<MermaidApi> | null = null

function currentTheme(): MermaidTheme {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light"
}

function loadMermaid(): Promise<MermaidApi> {
  mermaidPromise ??= import("mermaid").then((module) => module.default)
  return mermaidPromise
}

async function prepareMermaid(theme: MermaidTheme): Promise<MermaidApi> {
  const mermaid = await loadMermaid()
  if (initializedTheme !== theme) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: theme === "dark" ? "dark" : "default",
      fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
      suppressErrorRendering: true,
    })
    initializedTheme = theme
  }
  return mermaid
}

function diagramSource(block: HTMLElement): string {
  return block.querySelector(SOURCE_SELECTOR)?.textContent?.trim() ?? ""
}

async function renderBlock(block: HTMLElement): Promise<void> {
  if (block.dataset.mermaidState !== "pending") return
  const source = diagramSource(block)
  const canvas = block.querySelector<HTMLElement>(".mermaid-canvas")
  if (!source || !canvas) {
    block.dataset.mermaidState = "error"
    return
  }

  block.dataset.mermaidState = "rendering"
  block.querySelector(".mermaid-error")?.remove()
  canvas.replaceChildren()

  let id: string | undefined
  try {
    const mermaid = await prepareMermaid(currentTheme())
    id = `mermaid-diagram-${++renderCount}`
    const { svg, bindFunctions } = await mermaid.render(id, source, canvas)
    canvas.innerHTML = svg
    bindFunctions?.(canvas)
    block.dataset.mermaidState = "done"
  } catch (error) {
    block.dataset.mermaidState = "error"
    canvas.replaceChildren()
    if (id) {
      document.getElementById(id)?.remove()
      document.getElementById(`d${id}`)?.remove()
    }
    const note = document.createElement("p")
    note.className = "mermaid-error"
    note.textContent = `Diagram could not be rendered: ${
      error instanceof Error ? error.message : String(error)
    }`
    block.append(note)
  }
}

async function drainPending(): Promise<void> {
  if (running) return
  running = true
  try {
    let block = document.querySelector<HTMLElement>(PENDING_SELECTOR)
    while (block) {
      await renderBlock(block)
      block = document.querySelector<HTMLElement>(PENDING_SELECTOR)
    }
  } finally {
    running = false
    if (document.querySelector(PENDING_SELECTOR)) schedule()
  }
}

function schedule(): void {
  if (scheduled || running) return
  scheduled = true
  queueMicrotask(() => {
    scheduled = false
    void drainPending()
  })
}

function resetForTheme(): void {
  let cleared = false
  for (const block of document.querySelectorAll<HTMLElement>(RENDERED_SELECTOR)) {
    if (block.dataset.mermaidState !== "done") continue
    block.querySelector<HTMLElement>(".mermaid-canvas")?.replaceChildren()
    block.dataset.mermaidState = "pending"
    cleared = true
  }
  if (cleared) schedule()
}

/** Start observing the document for Mermaid placeholders. Idempotent. */
export function initMermaidDiagrams(): void {
  if (typeof window === "undefined" || started || !document.body) return
  started = true

  const contentObserver = new MutationObserver(() => {
    if (document.querySelector(PENDING_SELECTOR)) schedule()
  })
  contentObserver.observe(document.body, { childList: true, subtree: true })

  const themeObserver = new MutationObserver(resetForTheme)
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  })

  if (document.querySelector(PENDING_SELECTOR)) schedule()
}
