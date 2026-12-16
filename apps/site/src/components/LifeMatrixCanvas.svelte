<script lang="ts">
  import { onMount } from "svelte"
  import type { LifeBlockState } from "../lib/life/lifeCalendar"
  import { LIFE_CHAPTER_PALETTE, type LifeChapterColor } from "../lib/life/types"

  export interface MatrixCellInput {
    index: number
    state: LifeBlockState
    chapterColor: LifeChapterColor | null
    hasMilestone: boolean
    milestoneCount: number
    memoCount: number
    hasJournal: boolean
    tooltipTitle: string
    tooltipBadge: string
    tooltipDates: string
  }

  interface Props {
    cells: MatrixCellInput[]
    cols: number
    rowAxisStep?: number
    rowAxisMultiplier?: number
    colRulerMarks?: number[]
    selectedIndex: number | null
    showActivityOverlay: boolean
    fitHeight?: boolean
    notesLabel: string
    journalLabel: string
    ariaLabel: string
    onSelectCell: (index: number) => void
    onDrillDownCell?: (index: number) => void
  }

  const {
    cells,
    cols,
    rowAxisStep = 5,
    rowAxisMultiplier = 1,
    colRulerMarks = [],
    selectedIndex,
    showActivityOverlay,
    fitHeight = false,
    notesLabel,
    journalLabel,
    ariaLabel,
    onSelectCell,
    onDrillDownCell,
  }: Props = $props()

  let containerEl = $state<HTMLDivElement | null>(null)
  let canvasEl = $state<HTMLCanvasElement | null>(null)
  let containerWidth = $state(900)
  let containerHeight = $state(0)
  let hoveredIndex = $state<number | null>(null)
  let hoverPos = $state({ x: 0, y: 0 })

  const AXIS_LEFT = 38
  const PAD_RIGHT = 4
  const PAD_BOTTOM = 8

  const rows = $derived(Math.max(1, Math.ceil(cells.length / Math.max(1, cols))))
  const axisTop = $derived(colRulerMarks.length > 0 ? 20 : 6)

  const metrics = $derived.by(() => {
    const usableW = Math.max(240, containerWidth - AXIS_LEFT - PAD_RIGHT)
    const gapX = cols >= 150 ? 1 : cols >= 48 ? 2 : 3
    // Stretch cellW cleanly so cols span 100% of usableW with zero wasted margin
    const cellW = Math.max(2.2, (usableW - gapX * (cols - 1)) / cols)

    let gapY = gapX
    let cellH = cellW
    if (fitHeight && containerHeight > 0) {
      const usableH = Math.max(120, containerHeight - axisTop - PAD_BOTTOM)
      let candidateH = (usableH - gapY * (rows - 1)) / rows
      if (candidateH < 3 && gapY > 1) {
        gapY = 1
        candidateH = (usableH - gapY * (rows - 1)) / rows
      }
      if (candidateH < 2 && gapY > 0.5) {
        gapY = 0.5
        candidateH = (usableH - gapY * (rows - 1)) / rows
      }
      cellH = Math.min(cellW, Math.max(1.2, candidateH))
    }

    const gridW = cols * cellW + (cols - 1) * gapX
    const gridH = rows * cellH + Math.max(0, rows - 1) * gapY
    const width = AXIS_LEFT + gridW + PAD_RIGHT
    const height = axisTop + gridH + PAD_BOTTOM
    return { gapX, gapY, cellW, cellH, gridW, gridH, width, height }
  })

  const hoveredCell = $derived(hoveredIndex !== null ? (cells[hoveredIndex] ?? null) : null)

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
    const { width, height, cellW, cellH, gapX, gapY } = metrics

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

    if (colRulerMarks.length > 0) {
      ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace"
      ctx.fillStyle = mutedText
      ctx.textAlign = "center"
      ctx.textBaseline = "bottom"
      for (const mark of colRulerMarks) {
        const col = mark - 1
        if (col < 0 || col >= cols) continue
        const cx = AXIS_LEFT + col * (cellW + gapX) + cellW / 2
        ctx.fillText(String(mark), cx, axisTop - 5)
      }
    }

    ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace"
    ctx.fillStyle = mutedText
    ctx.textAlign = "right"
    ctx.textBaseline = "middle"
    for (let r = 0; r < rows; r += rowAxisStep) {
      const cy = axisTop + r * (cellH + gapY) + cellH / 2
      ctx.fillText(String(r * rowAxisMultiplier), AXIS_LEFT - 7, cy)
    }

    const minDim = Math.min(cellW, cellH)
    const radius = minDim >= 10 ? 3 : minDim >= 6 ? 1.5 : minDim >= 3 ? 1 : 0.4

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]
      const col = i % cols
      const row = Math.floor(i / cols)
      const x = AXIS_LEFT + col * (cellW + gapX)
      const y = axisTop + row * (cellH + gapY)
      const chPalette = c.chapterColor ? LIFE_CHAPTER_PALETTE[c.chapterColor] : null

      ctx.beginPath()
      if (radius >= 1) {
        ctx.roundRect(x, y, cellW, cellH, radius)
      } else {
        ctx.rect(x, y, cellW, cellH)
      }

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
        if (minDim >= 3.5) {
          ctx.strokeStyle = futureStroke
          ctx.lineWidth = 0.5
          ctx.stroke()
        }
      }

      if (c.hasMilestone && minDim >= 2.5) {
        ctx.beginPath()
        ctx.arc(x + cellW / 2, y + cellH / 2, Math.max(1.1, minDim * 0.25), 0, Math.PI * 2)
        ctx.fillStyle = "#fef08a"
        ctx.fill()
        ctx.strokeStyle = "#92400e"
        ctx.lineWidth = 0.6
        ctx.stroke()
      }

      if (selectedIndex === i || hoveredIndex === i) {
        ctx.beginPath()
        ctx.roundRect(x - 1, y - 1, cellW + 2, cellH + 2, radius + 1)
        ctx.strokeStyle = selectionRing
        ctx.lineWidth = selectedIndex === i ? 1.8 : 1.2
        ctx.stroke()
      }
    }
  }

  function hitTest(clientX: number, clientY: number): number | null {
    const canvas = canvasEl
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    const x = clientX - rect.left - AXIS_LEFT
    const y = clientY - rect.top - axisTop
    if (x < 0 || y < 0) return null

    const stepX = metrics.cellW + metrics.gapX
    const stepY = metrics.cellH + metrics.gapY
    const col = Math.floor(x / stepX)
    const row = Math.floor(y / stepY)
    if (col < 0 || col >= cols || row < 0 || row >= rows) return null

    const idx = row * cols + col
    return idx >= 0 && idx < cells.length ? idx : null
  }

  function handlePointerMove(e: PointerEvent) {
    const idx = hitTest(e.clientX, e.clientY)
    hoveredIndex = idx
    if (idx !== null && containerEl) {
      const rect = containerEl.getBoundingClientRect()
      hoverPos = {
        x: Math.min(rect.width - 200, Math.max(8, e.clientX - rect.left + 12)),
        y: Math.max(8, e.clientY - rect.top - 58),
      }
    }
  }

  function handlePointerLeave() {
    hoveredIndex = null
  }

  function handleClick(e: MouseEvent) {
    const idx = hitTest(e.clientX, e.clientY)
    if (idx !== null) onSelectCell(idx)
  }

  function handleDblClick(e: MouseEvent) {
    const idx = hitTest(e.clientX, e.clientY)
    if (idx !== null && onDrillDownCell) onDrillDownCell(idx)
  }

  onMount(() => {
    if (!containerEl) return
    containerWidth = containerEl.clientWidth || 900
    containerHeight = containerEl.clientHeight || 0
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (!rect) return
      if (rect.width && Math.abs(rect.width - containerWidth) > 1) {
        containerWidth = rect.width
      }
      if (rect.height !== undefined && Math.abs(rect.height - containerHeight) > 1) {
        containerHeight = rect.height
      }
    })
    observer.observe(containerEl)
    return () => observer.disconnect()
  })

  $effect(() => {
    void cells
    void cols
    void metrics
    void selectedIndex
    void showActivityOverlay
    void hoveredIndex
    draw()
  })
</script>

<div class="matrix-canvas-shell" bind:this={containerEl} data-fit-height={fitHeight}>
  <canvas
    bind:this={canvasEl}
    class="matrix-canvas"
    onpointermove={handlePointerMove}
    onpointerleave={handlePointerLeave}
    onclick={handleClick}
    ondblclick={handleDblClick}
    aria-label={ariaLabel}
  ></canvas>

  {#if hoveredCell}
    <div
      class="matrix-tooltip"
      style:left="{hoverPos.x}px"
      style:top="{hoverPos.y}px"
      role="status"
      aria-live="off"
    >
      <div class="matrix-tooltip-head">
        <strong>{hoveredCell.tooltipTitle}</strong>
        <span class="matrix-tooltip-badge">{hoveredCell.tooltipBadge}</span>
      </div>
      <div class="matrix-tooltip-dates">{hoveredCell.tooltipDates}</div>
      {#if hoveredCell.milestoneCount > 0 || hoveredCell.memoCount > 0 || hoveredCell.hasJournal}
        <div class="matrix-tooltip-meta">
          {#if hoveredCell.milestoneCount > 0}
            <span>★ {hoveredCell.milestoneCount}</span>
          {/if}
          {#if hoveredCell.memoCount > 0}
            <span>{hoveredCell.memoCount} {notesLabel}</span>
          {/if}
          {#if hoveredCell.hasJournal}
            <span>{journalLabel}</span>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .matrix-canvas-shell {
    position: relative;
    width: 100%;
    padding: 4px 0;
  }

  .matrix-canvas-shell[data-fit-height="true"] {
    flex: 1;
    min-height: 0;
    display: flex;
    align-items: center;
    overflow: hidden;
    padding: 0;
  }

  .matrix-canvas {
    display: block;
    width: 100%;
    cursor: pointer;
    user-select: none;
  }

  .matrix-tooltip {
    position: absolute;
    pointer-events: none;
    z-index: 20;
    min-width: 175px;
    padding: 7px 10px;
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-strong);
    box-shadow: var(--shadow-card-hover);
    font-size: 0.75rem;
    color: var(--color-primary);
  }

  .matrix-tooltip-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    margin-bottom: 2px;
  }

  .matrix-tooltip-badge {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: var(--color-secondary);
    font-size: 0.7rem;
  }

  .matrix-tooltip-dates {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.68rem;
    color: var(--color-secondary);
  }

  .matrix-tooltip-meta {
    display: flex;
    gap: 8px;
    margin-top: 4px;
    font-size: 0.68rem;
    color: var(--color-tertiary);
    font-weight: 500;
  }
</style>
