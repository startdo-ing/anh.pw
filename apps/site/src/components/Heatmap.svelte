<script lang="ts">
  import { onMount } from "svelte"

  interface HeatmapDay {
    date: string
    count: number
  }

  interface Props {
    onDateSelect?: (date: string) => void
  }

  const { onDateSelect }: Props = $props()

  let data = $state<HeatmapDay[]>([])
  let loading = $state(true)
  let hoveredDay = $state<HeatmapDay | null>(null)
  let tooltipX = $state(0)
  let tooltipY = $state(0)
  let scrollEl = $state<HTMLDivElement | null>(null)
  let wrapperEl = $state<HTMLDivElement | null>(null)

  let scrollTarget = 0
  let scrollAnimId: number | null = null

  // Grid spans 3 months in the past through 9 months in the future
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const todayStr = today.toISOString().slice(0, 10)

  const cells = $derived.by(() => {
    const result: { date: string; count: number; isToday: boolean; isFuture: boolean }[] = []
    const countMap = new Map(data.map((d) => [d.date, d.count]))

    const start = new Date(today)
    start.setMonth(start.getMonth() - 3)
    const end = new Date(today)
    end.setMonth(end.getMonth() + 9)

    const d = new Date(start)
    while (d <= end) {
      const dateStr = d.toISOString().slice(0, 10)
      result.push({
        date: dateStr,
        count: countMap.get(dateStr) ?? 0,
        isToday: dateStr === todayStr,
        isFuture: dateStr > todayStr,
      })
      d.setDate(d.getDate() + 1)
    }
    return result
  })

  const totalPosts = $derived(cells.reduce((s, c) => s + c.count, 0))

  // Group cells into weeks (columns)
  const weeks = $derived.by(() => {
    const result: (typeof cells)[] = []
    // Pad start so first cell falls on its day-of-week
    const firstDay = new Date(cells[0]!.date)
    const startDow = firstDay.getDay() // 0=Sun
    const padded = [
      ...Array.from({ length: startDow }, () => null),
      ...cells,
    ]
    for (let i = 0; i < padded.length; i += 7) {
      result.push(padded.slice(i, i + 7) as (typeof cells))
    }
    return result
  })

  const maxCount = $derived(Math.max(1, ...data.map((d) => d.count)))

  function getLevel(count: number): 0 | 1 | 2 | 3 | 4 {
    if (count === 0) return 0
    const ratio = count / maxCount
    if (ratio < 0.25) return 1
    if (ratio < 0.5) return 2
    if (ratio < 0.75) return 3
    return 4
  }

  function onCellClick(cell: { date: string; count: number } | null) {
    if (!cell || cell.count === 0) return
    onDateSelect?.(cell.date)
  }

  function onCellMouseEnter(e: MouseEvent, cell: { date: string; count: number } | null) {
    if (!cell) return
    hoveredDay = cell
    tooltipX = e.clientX
    tooltipY = e.clientY
  }

  function onCellMouseLeave() {
    hoveredDay = null
  }

  // Month labels — find first cell of each month
  const monthLabels = $derived.by(() => {
    const labels: { label: string; weekIndex: number }[] = []
    let lastMonth = -1
    weeks.forEach((week, wi) => {
      const firstReal = week.find((c) => c !== null)
      if (!firstReal) return
      const d = new Date(firstReal.date)
      const m = d.getMonth()
      if (m !== lastMonth) {
        labels.push({
          label: d.toLocaleString("vi-VN", { month: "short" }),
          weekIndex: wi,
        })
        lastMonth = m
      }
    })
    return labels
  })

  function clampScrollLeft(el: HTMLElement, value: number) {
    return Math.max(0, Math.min(el.scrollWidth - el.clientWidth, value))
  }

  function runScrollAnimation() {
    const el = scrollEl
    if (!el) {
      scrollAnimId = null
      return
    }

    const diff = scrollTarget - el.scrollLeft
    if (Math.abs(diff) < 0.5) {
      el.scrollLeft = scrollTarget
      scrollAnimId = null
      return
    }

    el.scrollLeft += diff * 0.18
    scrollAnimId = requestAnimationFrame(runScrollAnimation)
  }

  function onHeatmapWheel(e: WheelEvent) {
    const el = scrollEl
    if (!el || el.scrollWidth <= el.clientWidth) return

    const delta = e.deltaY !== 0 ? e.deltaY : e.deltaX
    if (delta === 0) return

    e.preventDefault()

    if (scrollAnimId === null) {
      scrollTarget = el.scrollLeft
    }
    scrollTarget = clampScrollLeft(el, scrollTarget + delta)

    if (scrollAnimId === null) {
      scrollAnimId = requestAnimationFrame(runScrollAnimation)
    }
  }

  onMount(() => {
    const el = wrapperEl
    if (el) {
      el.addEventListener("wheel", onHeatmapWheel, { passive: false })
    }

    fetch("/api/heatmap.json")
      .then((r) => r.json())
      .then((d) => {
        data = d
        loading = false
      })
      .catch(() => {
        loading = false
      })

    return () => {
      if (scrollAnimId !== null) {
        cancelAnimationFrame(scrollAnimId)
        scrollAnimId = null
      }
      if (el) {
        el.removeEventListener("wheel", onHeatmapWheel)
      }
    }
  })
</script>

<div class="heatmap-wrapper" bind:this={wrapperEl}>
  <div class="heatmap-header">
    <h2 class="heatmap-title">Activity</h2>
    {#if !loading}
      <span class="meta">{totalPosts} posts</span>
    {/if}
  </div>

  <div class="heatmap-body">
    <div class="heatmap-scroll" bind:this={scrollEl}>
      <div class="heatmap-grid-wrapper">
      <!-- Month labels -->
      <div class="month-labels" style="grid-template-columns: repeat({weeks.length}, 14px);">
        {#each weeks as _, wi}
          {@const label = monthLabels.find((m) => m.weekIndex === wi)}
          <div class="month-label">{label?.label ?? ""}</div>
        {/each}
      </div>

      <!-- Grid -->
      <div class="heatmap-grid" style="grid-template-columns: repeat({weeks.length}, 14px);">
        {#each weeks as week, wi}
          <div class="heatmap-col">
            {#each week as cell}
              {#if cell === null}
                <div class="heatmap-cell heatmap-cell--empty"></div>
              {:else}
                <button
                  type="button"
                  class="heatmap-cell"
                  data-level={getLevel(cell.count)}
                  data-today={cell.isToday ? "true" : undefined}
                  data-future={cell.isFuture ? "true" : undefined}
                  data-has-posts={cell.count > 0 ? "true" : undefined}
                  onclick={() => onCellClick(cell)}
                  onmouseenter={(e) => onCellMouseEnter(e, cell)}
                  onmouseleave={onCellMouseLeave}
                  aria-label="{cell.date}: {cell.count} posts"
                ></button>
              {/if}
            {/each}
          </div>
        {/each}
      </div>
    </div>
    </div>

    <div class="heatmap-legend">
      <span class="meta">Less</span>
      {#each [0, 1, 2, 3, 4] as level}
        <div class="heatmap-cell heatmap-cell--legend" data-level={level}></div>
      {/each}
      <span class="meta">More</span>
    </div>
  </div>

  <!-- Tooltip -->
  {#if hoveredDay}
    <div
      class="heatmap-tooltip"
      style="left:{tooltipX + 12}px; top:{tooltipY - 40}px;"
    >
      <strong>{hoveredDay.count} post{hoveredDay.count !== 1 ? "s" : ""}</strong>
      <span>{new Date(hoveredDay.date + "T00:00:00").toLocaleDateString("vi-VN", { weekday: "short", year: "numeric", month: "short", day: "numeric" })}</span>
    </div>
  {/if}
</div>

<style>
  .heatmap-wrapper {
    position: relative;
    padding: 20px 0;
  }

  .heatmap-header {
    display: flex;
    align-items: baseline;
    gap: 12px;
    margin-bottom: 12px;
  }

  .heatmap-title {
    font-size: 0.875rem;
    font-weight: 600;
    margin: 0;
    color: var(--color-primary);
  }

  .heatmap-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .heatmap-scroll {
    overflow-x: auto;
    scroll-behavior: smooth;
    scrollbar-gutter: stable;
    scrollbar-width: thin;
    scrollbar-color: transparent transparent;
  }

  .heatmap-scroll:hover {
    scrollbar-color: color-mix(in srgb, var(--color-secondary) 22%, transparent) transparent;
  }

  .heatmap-scroll::-webkit-scrollbar {
    height: 4px;
  }

  .heatmap-scroll::-webkit-scrollbar-track {
    background: transparent;
  }

  .heatmap-scroll::-webkit-scrollbar-thumb {
    background: transparent;
    border-radius: 2px;
    transition: background 0.2s ease;
  }

  .heatmap-scroll:hover::-webkit-scrollbar-thumb {
    background: color-mix(in srgb, var(--color-secondary) 22%, transparent);
  }

  .heatmap-scroll:hover::-webkit-scrollbar-thumb:hover {
    background: color-mix(in srgb, var(--color-secondary) 35%, transparent);
  }

  .heatmap-grid-wrapper {
    display: inline-block;
  }

  .month-labels {
    display: grid;
    gap: 2px;
    margin-bottom: 4px;
  }

  .month-label {
    font-size: 0.6rem;
    color: var(--color-secondary);
    white-space: nowrap;
    overflow: visible;
    letter-spacing: 0.02em;
  }

  .heatmap-grid {
    display: grid;
    gap: 2px;
  }

  .heatmap-col {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .heatmap-cell {
    width: 12px;
    height: 12px;
    border-radius: 2px;
    border: none;
    cursor: default;
    padding: 0;
    transition: opacity 0.1s ease, transform 0.1s ease;
    flex-shrink: 0;
  }

  .heatmap-cell--empty {
    background: transparent;
  }

  .heatmap-cell[data-has-posts="true"] {
    cursor: pointer;
  }
  .heatmap-cell[data-has-posts="true"]:hover {
    opacity: 0.75;
    transform: scale(1.2);
  }

  .heatmap-cell[data-level="0"] {
    background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
  }
  .heatmap-cell[data-level="1"] {
    background: color-mix(in srgb, var(--color-tertiary) 30%, transparent);
  }
  .heatmap-cell[data-level="2"] {
    background: color-mix(in srgb, var(--color-tertiary) 50%, transparent);
  }
  .heatmap-cell[data-level="3"] {
    background: color-mix(in srgb, var(--color-tertiary) 70%, transparent);
  }
  .heatmap-cell[data-level="4"] {
    background: var(--color-tertiary);
  }

  .heatmap-cell[data-future="true"] {
    background: color-mix(in srgb, var(--color-secondary) 16%, transparent);
  }

  .heatmap-cell[data-future="true"][data-has-posts="true"] {
    background: color-mix(in srgb, var(--color-secondary) 28%, transparent);
  }

  .heatmap-cell[data-today="true"] {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 1px;
  }

  .heatmap-legend {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .heatmap-cell--legend {
    cursor: default;
    pointer-events: none;
  }

  .heatmap-tooltip {
    position: fixed;
    z-index: 200;
    background: var(--color-primary);
    color: var(--color-neutral);
    border-radius: 6px;
    padding: 6px 10px;
    font-size: 0.75rem;
    pointer-events: none;
    display: flex;
    flex-direction: column;
    gap: 2px;
    white-space: nowrap;
    box-shadow: var(--shadow-modal);
  }
</style>
