<script lang="ts">
  import { onMount } from "svelte"
  import SearchSpotlight from "./SearchSpotlight.svelte"

  interface Block {
    id: string
    type: "post" | "quote" | "link"
    slug: string
    title: string
    summary: string | null
    externalUrl: string | null
    tagNames: string[]
    x: number
    y: number
    url: string
  }

  interface Props {
    filter?: "all" | "post" | "quote" | "link"
    random?: boolean
    initialSlug?: string
  }

  const { filter = "all", random = false, initialSlug }: Props = $props()

  let blocks = $state<Block[]>([])
  let scale = $state(1)
  let panX = $state(0)
  let panY = $state(0)
  let dragging = $state(false)
  let dragStart = $state({ x: 0, y: 0, panX: 0, panY: 0 })
  let fullscreenBlock = $state<Block | null>(null)
  let fullscreenHtml = $state("")
  let loadingFullscreen = $state(false)
  let searchOpen = $state(false)
  let reducedMotion = $state(false)

  const BLOCK_WIDTH = 280
  const BLOCK_HEIGHT = 160

  async function openFullscreen(block: Block) {
    if (block.type === "link" && block.externalUrl) {
      window.open(block.externalUrl, "_blank", "noopener")
      return
    }

    loadingFullscreen = true
    fullscreenBlock = block
    try {
      const response = await fetch(
        `/api/content.json?type=${block.type}&slug=${encodeURIComponent(block.slug)}`,
      )
      if (!response.ok) throw new Error("not found")
      const data = (await response.json()) as {
        title: string
        summary: string | null
        html: string
        tagNames: string[]
        publishedAt: string | null
      }
      const tags = data.tagNames.map((t) => `<span class="badge">${t}</span>`).join(" ")
      const date = data.publishedAt
        ? `<p class="meta">${new Date(data.publishedAt).toLocaleDateString()} ${tags}</p>`
        : ""
      fullscreenHtml = `<h1>${data.title}</h1>${date}${data.summary ? `<p>${data.summary}</p>` : ""}${data.html}`
    } catch {
      fullscreenHtml = `<h1>${block.title}</h1><p>${block.summary ?? ""}</p>`
    } finally {
      loadingFullscreen = false
    }
  }

  function closeFullscreen() {
    fullscreenBlock = null
    fullscreenHtml = ""
  }

  function onBlockClick(block: Block, event: MouseEvent) {
    event.stopPropagation()
    openFullscreen(block)
  }

  function onPointerDown(event: PointerEvent) {
    if (fullscreenBlock) return
    dragging = true
    dragStart = { x: event.clientX, y: event.clientY, panX, panY }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }

  function onPointerMove(event: PointerEvent) {
    if (!dragging) return
    panX = dragStart.panX + (event.clientX - dragStart.x)
    panY = dragStart.panY + (event.clientY - dragStart.y)
  }

  function onPointerUp(event: PointerEvent) {
    dragging = false
    ;(event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId)
  }

  function onWheel(event: WheelEvent) {
    if (fullscreenBlock) return
    event.preventDefault()
    const delta = event.deltaY > 0 ? 0.9 : 1.1
    scale = Math.min(2.5, Math.max(0.3, scale * delta))
  }

  function onKeyDown(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && (event.key === "k" || event.key === "f")) {
      event.preventDefault()
      searchOpen = true
      return
    }
    if (event.key === "Escape" && fullscreenBlock) {
      closeFullscreen()
    }
    if (event.key === "+" || event.key === "=") {
      scale = Math.min(2.5, scale * 1.1)
    }
    if (event.key === "-") {
      scale = Math.max(0.3, scale * 0.9)
    }
  }

  function handleSearchSelect(block: Block) {
    searchOpen = false
    panX = -block.x * scale + window.innerWidth / 2 - (BLOCK_WIDTH / 2) * scale
    panY = -block.y * scale + window.innerHeight / 2 - (BLOCK_HEIGHT / 2) * scale
    openFullscreen(block)
  }

  onMount(() => {
    reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  })

  $effect(() => {
    const type = filter
    const isRandom = random
    const slug = initialSlug
    let cancelled = false

    const params = new URLSearchParams()
    if (type !== "all") params.set("type", type)
    if (isRandom) params.set("random", "true")

    fetch(`/api/blocks.json?${params}`)
      .then((r) => r.json())
      .then(async (data: { blocks: Block[] }) => {
        if (cancelled) return
        blocks = data.blocks
        if (slug) {
          const match = data.blocks.find((b) => b.slug === slug)
          if (match) await openFullscreen(match)
        }
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  })
</script>

<div class="canvas-root">
  <button class="search-btn" type="button" onclick={() => (searchOpen = true)} aria-label="Search">
    Search
  </button>

  <div
    class="canvas-viewport"
    class:dragging
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerUp}
    onwheel={onWheel}
    role="application"
    aria-label="Content canvas"
  >
    <div
      class="canvas-world"
      style="transform: translate({panX}px, {panY}px) scale({scale});"
    >
      {#each blocks as block (block.id)}
        <button
          type="button"
          class="canvas-block"
          class:canvas-block--link={block.type === "link"}
          style="left: {block.x}px; top: {block.y}px; width: {BLOCK_WIDTH}px; min-height: {BLOCK_HEIGHT}px;"
          onclick={(e) => onBlockClick(block, e)}
        >
          <span class="canvas-block__type">{block.type}</span>
          <strong class="canvas-block__title">{block.title}</strong>
          {#if block.summary}
            <p class="canvas-block__summary">{block.summary}</p>
          {/if}
          {#if block.tagNames.length > 0}
            <div class="canvas-block__tags">
              {#each block.tagNames as tag}
                <span class="canvas-block__tag">{tag}</span>
              {/each}
            </div>
          {/if}
        </button>
      {/each}
    </div>
  </div>

  {#if fullscreenBlock}
    <div
      class="fullscreen-overlay"
      class:fullscreen-overlay--instant={reducedMotion}
      role="dialog"
      aria-modal="true"
      aria-label={fullscreenBlock.title}
    >
      <button class="fullscreen-close" type="button" onclick={closeFullscreen}>Close</button>
      {#if loadingFullscreen}
        <p class="fullscreen-loading">Loading…</p>
      {:else}
        <article class="fullscreen-content prose">
          {@html fullscreenHtml}
        </article>
      {/if}
    </div>
  {/if}

  {#if searchOpen}
    <SearchSpotlight
      onSelect={handleSearchSelect}
      onClose={() => (searchOpen = false)}
    />
  {/if}
</div>

<style>
  .canvas-root {
    position: relative;
    width: 100%;
    height: 100%;
    background: var(--color-neutral);
    overflow: hidden;
  }

  .search-btn {
    position: fixed;
    top: 72px;
    right: 16px;
    z-index: 10;
    font-size: var(--font-size-label);
    letter-spacing: 0.02em;
    padding: 8px 14px;
  }

  .canvas-viewport {
    width: 100%;
    height: 100%;
    cursor: grab;
    touch-action: none;
  }

  .canvas-viewport.dragging {
    cursor: grabbing;
  }

  .canvas-world {
    position: relative;
    transform-origin: 0 0;
    min-width: 2000px;
    min-height: 2000px;
    padding: 64px;
  }

  .canvas-block {
    position: absolute;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    text-align: left;
    background: var(--color-surface);
    border: none;
    border-radius: var(--rounded-lg);
    padding: 20px;
    box-shadow: 0 2px 8px color-mix(in srgb, var(--color-primary) 8%, transparent);
    cursor: pointer;
    font-family: inherit;
    color: var(--color-primary);
    transition: box-shadow 0.15s ease, transform 0.15s ease;
  }

  .canvas-block:hover {
    box-shadow: 0 4px 16px color-mix(in srgb, var(--color-primary) 12%, transparent);
    transform: translateY(-2px);
  }

  .canvas-block--link {
    border-left: 3px solid var(--color-tertiary);
  }

  .canvas-block__type {
    font-size: var(--font-size-label);
    color: var(--color-secondary);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    margin-bottom: 6px;
  }

  .canvas-block__title {
    font-size: 1rem;
    line-height: 1.3;
    margin-bottom: 6px;
  }

  .canvas-block__summary {
    font-size: 0.85rem;
    color: var(--color-secondary);
    margin: 0;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .canvas-block__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: auto;
    padding-top: 8px;
  }

  .canvas-block__tag {
    font-size: var(--font-size-label);
    color: var(--color-secondary);
    background: color-mix(in srgb, var(--color-secondary) 12%, transparent);
    padding: 2px 6px;
    border-radius: var(--rounded-sm);
  }

  .fullscreen-overlay {
    position: fixed;
    inset: 57px 0 0;
    z-index: 100;
    background: var(--color-neutral);
    overflow-y: auto;
    animation: expand-in 0.35s ease;
    padding: var(--spacing-lg);
  }

  .fullscreen-overlay--instant {
    animation: none;
  }

  @keyframes expand-in {
    from {
      opacity: 0;
      transform: scale(0.96);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }

  .fullscreen-close {
    position: sticky;
    top: 0;
    margin-bottom: var(--spacing-md);
  }

  .fullscreen-content {
    max-width: 720px;
    margin: 0 auto;
    background: var(--color-surface);
    border-radius: var(--rounded-lg);
    padding: var(--spacing-lg);
  }

  .fullscreen-loading {
    text-align: center;
    color: var(--color-secondary);
    margin-top: 48px;
  }
</style>
