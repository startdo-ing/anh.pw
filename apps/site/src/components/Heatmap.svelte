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

  // Build a full 52-week + partial week grid
  const today = new Date()
  const cells = $derived.by(() => {
    const result: { date: string; count: number; isToday: boolean }[] = []
    const countMap = new Map(data.map((d) => [d.date, d.count]))
    // Go back 364 days + today = 365 days
    for (let i = 364; i >= 0; i--) {
      const d = new Date(today)
      d.setDate(d.getDate() - i)
      const dateStr = d.toISOString().slice(0, 10)
      result.push({
        date: dateStr,
        count: countMap.get(dateStr) ?? 0,
        isToday: i === 0,
      })
    }
    return result
  })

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

  onMount(() => {
    fetch("/api/heatmap.json")
      .then((r) => r.json())
      .then((d) => {
        data = d
        loading = false
      })
      .catch(() => {
        loading = false
      })
  })
</script>

<div class="heatmap-wrapper">
  <div class="heatmap-header">
    <h2 class="heatmap-title">Activity</h2>
    {#if !loading}
      <span class="meta">{data.reduce((s, d) => s + d.count, 0)} posts in the last year</span>
    {/if}
  </div>

  <div class="heatmap-scroll">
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

    <!-- Legend -->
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

  .heatmap-scroll {
    overflow-x: auto;
    padding-bottom: 8px;
    scrollbar-width: thin;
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

  .heatmap-cell[data-today="true"] {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 1px;
  }

  .heatmap-legend {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 8px;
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
