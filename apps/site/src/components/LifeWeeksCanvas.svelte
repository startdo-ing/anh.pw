<script lang="ts">
  import { onMount } from "svelte"
  import type { LifeWeekCell } from "../lib/life/lifeCalendar"
  import { LIFE_CHAPTER_PALETTE } from "../lib/life/types"

  interface Props {
    cells: LifeWeekCell[]
    totalYears: number
    birthYear: number
    selectedIndex: number | null
    showActivityOverlay: boolean
    onSelectCell: (cell: LifeWeekCell) => void
    onDrillDownCell?: (cell: LifeWeekCell) => void
  }

  const {
    cells,
    totalYears,
    birthYear,
    selectedIndex,
    showActivityOverlay,
    onSelectCell,
    onDrillDownCell,
  }: Props = $props()

  let containerEl = $state<HTMLDivElement | null>(null)
  let canvasEl = $state<HTMLCanvasElement | null>(null)
  let containerWidth = $state(760)
  let hoveredCell = $state<LifeWeekCell | null>(null)
  let hoverPos = $state({ x: 0, y: 0 })

  const COLS = 52
  const AXIS_LEFT = 42
  const AXIS_TOP = 22
  const PAD_RIGHT = 8
  const PAD_BOTTOM = 12

  const metrics = $derived.by(() => {
    const usableW = Math.max(280, containerWidth - AXIS_LEFT - PAD_RIGHT)
    const gap = usableW >= 620 ? 2.5 : usableW >= 420 ? 2 : 1.5
    const cellSize = Math.max(4, Math.min(13, Math.floor((usableW - gap * (COLS - 1)) / COLS)))
    const gridW = COLS * cellSize + (COLS - 1) * gap
    const gridH = totalYears * cellSize + Math.max(0, totalYears - 1) * gap
    const width = AXIS_LEFT + gridW + PAD_RIGHT
    const height = AXIS_TOP + gridH + PAD_BOTTOM
    return { gap, cellSize, gridW, gridH, width, height }
  })

  function isDarkTheme(): boolean {
    if (typeof document === "undefined") return false
    const root = document.documentElement
    if (root.classList.contains("dark") || root.dataset.theme === "dark") return true
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false
  }

  function draw() {
    const canvas = canvasEl
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const { width, height, cellSize, gap } = metrics

    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)

    const dark = isDarkTheme()
    const mutedText = dark ? "#9ca3af" : "#78716c"
    const pastDefault = dark ? "#64748b" : "#44403c"
    const futureFill = dark ? "#1f242d" : "#ebe6dc"
    const futureStroke = dark ? "#2d3442" : "#d8d1c5"
    const currentFill = "#c84b31"
    const selectionRing = dark ? "#f8fafc" : "#1c1917"

    // Top week ruler
    ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace"
    ctx.fillStyle = mutedText
    ctx.textAlign = "center"
    ctx.textBaseline = "bottom"
    for (const wk of [1, 10, 20, 30, 40, 52]) {
      const col = wk - 1
      const cx = AXIS_LEFT + col * (cellSize + gap) + cellSize / 2
      ctx.fillText(String(wk), cx, AXIS_TOP - 6)
    }

    // Left age axis (every 5 years)
    ctx.textAlign = "right"
    ctx.textBaseline = "middle"
    for (let y = 0; y < totalYears; y += 5) {
      const cy = AXIS_TOP + y * (cellSize + gap) + cellSize / 2
      ctx.fillText(String(y), AXIS_LEFT - 8, cy)
    }

    const radius = cellSize >= 8 ? 2 : 1

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]
      const x = AXIS_LEFT + c.weekInYear * (cellSize + gap)
      const y = AXIS_TOP + c.yearIndex * (cellSize + gap)
      const chPalette = c.chapterColor ? LIFE_CHAPTER_PALETTE[c.chapterColor] : null

      ctx.beginPath()
      ctx.roundRect(x, y, cellSize, cellSize, radius)

      if (c.state === "current") {
        ctx.fillStyle = currentFill
        ctx.fill()
      } else if (c.state === "past") {
        if (showActivityOverlay && (c.memoCount > 0 || c.hasJournal)) {
          ctx.fillStyle = c.memoCount >= 5 ? "#15803d" : c.memoCount >= 2 ? "#16a34a" : "#4ade80"
          ctx.fill()
        } else {
          ctx.fillStyle = chPalette ? chPalette.fill : pastDefault
          ctx.globalAlpha = chPalette ? 0.86 : 0.78
          ctx.fill()
          ctx.globalAlpha = 1
        }
      } else {
        if (chPalette) {
          ctx.fillStyle = chPalette.fill
          ctx.globalAlpha = 0.2
          ctx.fill()
          ctx.globalAlpha = 1
        } else {
          ctx.fillStyle = futureFill
          ctx.fill()
        }
        ctx.strokeStyle = futureStroke
        ctx.lineWidth = 0.6
        ctx.stroke()
      }

      if (c.hasMilestone) {
        ctx.beginPath()
        ctx.arc(x + cellSize / 2, y + cellSize / 2, Math.max(1.5, cellSize * 0.24), 0, Math.PI * 2)
        ctx.fillStyle = "#fef08a"
        ctx.fill()
        ctx.strokeStyle = "#92400e"
        ctx.lineWidth = 0.7
        ctx.stroke()
      }

      if (selectedIndex === c.index || hoveredCell?.index === c.index) {
        ctx.beginPath()
        ctx.roundRect(x - 1, y - 1, cellSize + 2, cellSize + 2, radius + 1)
        ctx.strokeStyle = selectionRing
        ctx.lineWidth = selectedIndex === c.index ? 1.8 : 1.2
        ctx.stroke()
      }
    }
  }

  function hitTest(clientX: number, clientY: number): LifeWeekCell | null {
    const canvas = canvasEl
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    const x = clientX - rect.left - AXIS_LEFT
    const y = clientY - rect.top - AXIS_TOP
    if (x < 0 || y < 0) return null

    const step = metrics.cellSize + metrics.gap
    const col = Math.floor(x / step)
    const row = Math.floor(y / step)
    if (col < 0 || col >= COLS || row < 0 || row >= totalYears) return null

    const idx = row * COLS + col
    return cells[idx] ?? null
  }

  function handlePointerMove(e: PointerEvent) {
    const cell = hitTest(e.clientX, e.clientY)
    hoveredCell = cell
    if (cell && containerEl) {
      const rect = containerEl.getBoundingClientRect()
      hoverPos = {
        x: Math.min(rect.width - 190, Math.max(8, e.clientX - rect.left + 12)),
        y: Math.max(8, e.clientY - rect.top - 56),
      }
    }
  }

  function handlePointerLeave() {
    hoveredCell = null
  }

  function handleClick(e: MouseEvent) {
    const cell = hitTest(e.clientX, e.clientY)
    if (cell) onSelectCell(cell)
  }

  function handleDblClick(e: MouseEvent) {
    const cell = hitTest(e.clientX, e.clientY)
    if (cell && onDrillDownCell) onDrillDownCell(cell)
  }

  onMount(() => {
    if (!containerEl) return
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width
      if (w && Math.abs(w - containerWidth) > 2) {
        containerWidth = w
      }
    })
    observer.observe(containerEl)
    return () => observer.disconnect()
  })

  $effect(() => {
    // Re-draw whenever data, dimensions, overlay toggle, selection, or hover changes
    void cells
    void metrics
    void selectedIndex
    void showActivityOverlay
    void hoveredCell
    draw()
  })
</script>

<div class="weeks-canvas-shell" bind:this={containerEl}>
  <canvas
    bind:this={canvasEl}
    class="weeks-canvas"
    onpointermove={handlePointerMove}
    onpointerleave={handlePointerLeave}
    onclick={handleClick}
    ondblclick={handleDblClick}
    aria-label="Life in Weeks grid: {totalYears} years by 52 weeks"
  ></canvas>

  {#if hoveredCell}
    <div
      class="weeks-tooltip"
      style:left="{hoverPos.x}px"
      style:top="{hoverPos.y}px"
      role="status"
      aria-live="off"
    >
      <div class="weeks-tooltip-head">
        <strong>Age {hoveredCell.yearIndex} · W{hoveredCell.weekInYear + 1}</strong>
        <span class="weeks-tooltip-year">{birthYear + hoveredCell.yearIndex}</span>
      </div>
      <div class="weeks-tooltip-dates">
        {hoveredCell.startDateStr} → {hoveredCell.endDateStr}
      </div>
      {#if hoveredCell.milestoneCount > 0 || hoveredCell.memoCount > 0 || hoveredCell.hasJournal}
        <div class="weeks-tooltip-meta">
          {#if hoveredCell.milestoneCount > 0}
            <span>★ {hoveredCell.milestoneCount}</span>
          {/if}
          {#if hoveredCell.memoCount > 0}
            <span>{hoveredCell.memoCount} notes</span>
          {/if}
          {#if hoveredCell.hasJournal}
            <span>Journal</span>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .weeks-canvas-shell {
    position: relative;
    width: 100%;
    overflow-x: auto;
    padding: 4px 0;
  }

  .weeks-canvas {
    display: block;
    cursor: pointer;
    user-select: none;
  }

  .weeks-tooltip {
    position: absolute;
    pointer-events: none;
    z-index: 20;
    min-width: 168px;
    padding: 7px 10px;
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-strong);
    box-shadow: var(--shadow-card-hover);
    font-size: 0.75rem;
    color: var(--color-primary);
  }

  .weeks-tooltip-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    margin-bottom: 2px;
  }

  .weeks-tooltip-year {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: var(--color-secondary);
    font-size: 0.7rem;
  }

  .weeks-tooltip-dates {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.68rem;
    color: var(--color-secondary);
  }

  .weeks-tooltip-meta {
    display: flex;
    gap: 8px;
    margin-top: 4px;
    font-size: 0.68rem;
    color: var(--color-tertiary);
    font-weight: 500;
  }
</style>
