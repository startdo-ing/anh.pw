<script lang="ts">
  interface Block {
    id: string
    title: string
    x: number
    y: number
  }

  interface Props {
    contentId: string
    contentType: "post" | "quote" | "link"
    offsetX: number
    offsetY: number
  }

  const { contentId, contentType, offsetX: initialOffsetX, offsetY: initialOffsetY }: Props = $props()

  let blocks = $state<Block[]>([])
  let offsetX = $state(initialOffsetX)
  let offsetY = $state(initialOffsetY)
  let dragging = $state(false)
  let dragStart = $state({ x: 0, y: 0, offsetX: 0, offsetY: 0 })

  const SCALE = 0.15
  const BLOCK_W = 280
  const BLOCK_H = 160

  async function saveOffsets() {
    await fetch(`/api/dash/content/${contentId}/offsets.json`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ canvasOffsetX: offsetX, canvasOffsetY: offsetY }),
    })
  }

  function onPointerDown(event: PointerEvent) {
    if ((event.target as HTMLElement).dataset.active !== "true") return
    dragging = true
    dragStart = { x: event.clientX, y: event.clientY, offsetX, offsetY }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }

  function onPointerMove(event: PointerEvent) {
    if (!dragging) return
    const dx = (event.clientX - dragStart.x) / SCALE
    const dy = (event.clientY - dragStart.y) / SCALE
    offsetX = dragStart.offsetX + dx
    offsetY = dragStart.offsetY + dy
  }

  async function onPointerUp(event: PointerEvent) {
    if (!dragging) return
    dragging = false
    ;(event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId)
    await saveOffsets()
  }

  $effect(() => {
    const type = contentType
    let cancelled = false
    fetch(`/api/blocks.json?type=${type}`)
      .then((r) => r.json())
      .then((data: { blocks: Block[] }) => {
        if (!cancelled) blocks = data.blocks
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  })
</script>

<div
  class="minimap"
  onpointerdown={onPointerDown}
  onpointermove={onPointerMove}
  onpointerup={onPointerUp}
  onpointercancel={onPointerUp}
>
  <div class="minimap-world" style="transform: scale({SCALE}); transform-origin: 0 0;">
    {#each blocks as block (block.id)}
      {@const isActive = block.id === contentId}
      {@const x = block.x + (isActive ? offsetX : 0)}
      {@const y = block.y + (isActive ? offsetY : 0)}
      <div
        class="minimap-block"
        class:minimap-block--active={isActive}
        data-active={isActive ? "true" : "false"}
        style="left: {x}px; top: {y}px; width: {BLOCK_W}px; height: {BLOCK_H}px;"
        title={block.title}
      ></div>
    {/each}
  </div>
  <p class="minimap-hint meta">Offset: {offsetX.toFixed(0)}, {offsetY.toFixed(0)}</p>
</div>

<style>
  .minimap {
    position: relative;
    width: 100%;
    height: 280px;
    background: color-mix(in srgb, var(--color-secondary) 8%, transparent);
    border-radius: var(--rounded-md);
    overflow: hidden;
    cursor: default;
  }

  .minimap-world {
    position: relative;
    width: 2000px;
    height: 2000px;
  }

  .minimap-block {
    position: absolute;
    background: color-mix(in srgb, var(--color-secondary) 25%, transparent);
    border-radius: var(--rounded-sm);
    pointer-events: none;
  }

  .minimap-block--active {
    background: var(--color-tertiary);
    pointer-events: auto;
    cursor: grab;
    opacity: 0.85;
  }

  .minimap-hint {
    position: absolute;
    bottom: 8px;
    right: 12px;
    margin: 0;
  }
</style>
