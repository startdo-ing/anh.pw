<script lang="ts">
  import { onMount, tick } from "svelte"
  import { localeToDateLocale, type Locale, type Messages } from "../lib/i18n"

  interface HeatmapDay {
    date: string
    count: number
  }

  interface Props {
    onDateSelect?: (date: string) => void
    onLoaded?: (totalPosts: number) => void
    embedded?: boolean
    locale: Locale
    messages: Messages
  }

  const { onDateSelect, onLoaded, embedded = false, locale, messages }: Props = $props()

  const dateLocale = $derived(localeToDateLocale(locale))

  let data = $state<HeatmapDay[]>([])
  let loading = $state(true)
  let hoveredDay = $state<HeatmapDay | null>(null)
  let tappedDay = $state<HeatmapDay | null>(null)
  let tooltipX = $state(0)
  let tooltipY = $state(0)
  let tooltipEl = $state<HTMLDivElement | null>(null)
  let scrollEl = $state<HTMLDivElement | null>(null)
  let wrapperEl = $state<HTMLDivElement | null>(null)

  let scrollTarget = 0
  let scrollAnimId: number | null = null
  let isScrolling = $state(false)
  let scrollIdleTimer: ReturnType<typeof setTimeout> | null = null
  let scrollContainerWidth = $state(0)

  /** Minimum calendar months before today; future extends on wide screens to fill width */
  const PAST_MONTHS = 3
  const FUTURE_MONTHS = 6
  const WEEK_COL_WIDTH = 14
  const GRID_GAP = 1
  const FILL_WIDTH_MIN = 640
  const DEFAULT_CONTAINER_WIDTH = 360

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const todayStr = today.toISOString().slice(0, 10)

  function addDays(date: Date, days: number): Date {
    const d = new Date(date)
    d.setDate(d.getDate() + days)
    return d
  }

  function daysBetweenInclusive(start: Date, end: Date): number {
    return Math.round((end.getTime() - start.getTime()) / 86400000) + 1
  }

  function targetWeekColumns(containerWidth: number): number {
    return Math.max(1, Math.floor((containerWidth + GRID_GAP) / (WEEK_COL_WIDTH + GRID_GAP)))
  }

  const cells = $derived.by(() => {
    const result: { date: string; count: number; isToday: boolean; isFuture: boolean }[] = []
    const countMap = new Map(data.map((d) => [d.date, d.count]))

    const start = new Date(today)
    start.setMonth(start.getMonth() - PAST_MONTHS)

    const minEnd = new Date(today)
    minEnd.setMonth(minEnd.getMonth() + FUTURE_MONTHS)
    const minDays = daysBetweenInclusive(start, minEnd)

    const width =
      scrollContainerWidth > 0 ? scrollContainerWidth : DEFAULT_CONTAINER_WIDTH
    const shouldFillWidth = width >= FILL_WIDTH_MIN
    const targetCols = shouldFillWidth ? targetWeekColumns(width) : 0
    const widthDays = shouldFillWidth ? targetCols * 7 - start.getDay() : 0
    const numDays = Math.max(minDays, widthDays)
    const end = addDays(start, numDays - 1)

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
    if (!cell) return
    tappedDay = cell
    if (cell.count === 0) return
    onDateSelect?.(cell.date)
  }

  const TOOLTIP_OFFSET = 8
  const VIEWPORT_PADDING = 8

  const tooltipOpen = $derived(Boolean(hoveredDay && !isScrolling))

  $effect(() => {
    const el = tooltipEl
    if (!el) return
    const supportsPopover = typeof el.showPopover === "function"
    if (!supportsPopover) return
    if (tooltipOpen) {
      try {
        if (!el.matches(":popover-open")) el.showPopover()
      } catch {
        // Ignore disconnected / already-open popover errors
      }
    } else {
      try {
        if (el.matches(":popover-open")) el.hidePopover()
      } catch {
        // Ignore already-closed popover errors
      }
    }
  })

  function positionTooltipForRect(anchorRect: DOMRect) {
    const el = tooltipEl
    const centerX = anchorRect.left + anchorRect.width / 2
    if (!el) {
      tooltipX = centerX
      tooltipY = anchorRect.top - TOOLTIP_OFFSET
      return
    }

    const { width, height } = el.getBoundingClientRect()
    const maxX = window.innerWidth - VIEWPORT_PADDING
    const maxY = window.innerHeight - VIEWPORT_PADDING

    let x = centerX - width / 2
    let y = anchorRect.top - height - TOOLTIP_OFFSET

    if (x + width > maxX) {
      x = maxX - width
    }
    if (x < VIEWPORT_PADDING) {
      x = VIEWPORT_PADDING
    }

    if (y < VIEWPORT_PADDING) {
      y = anchorRect.bottom + TOOLTIP_OFFSET
    }
    if (y + height > maxY) {
      y = Math.max(VIEWPORT_PADDING, maxY - height)
    }

    tooltipX = Math.round(x)
    tooltipY = Math.round(y)
  }

  async function showTooltipForTarget(
    target: EventTarget | null,
    cell: { date: string; count: number } | null,
  ) {
    if (!cell || isScrolling || !(target instanceof HTMLElement)) return
    const anchorRect = target.getBoundingClientRect()
    hoveredDay = cell
    await tick()
    if (tooltipEl && typeof tooltipEl.showPopover === "function") {
      try {
        if (!tooltipEl.matches(":popover-open")) tooltipEl.showPopover()
      } catch {
        // Ignore disconnected / already-open popover errors
      }
    }
    positionTooltipForRect(anchorRect)
  }

  function onCellMouseEnter(e: MouseEvent, cell: { date: string; count: number } | null) {
    void showTooltipForTarget(e.currentTarget, cell)
  }

  function onCellFocus(e: FocusEvent, cell: { date: string; count: number } | null) {
    void showTooltipForTarget(e.currentTarget, cell)
  }

  function onCellMouseLeave() {
    if (isScrolling) return
    hoveredDay = null
  }

  function onHeatmapScroll() {
    if (!isScrolling) {
      isScrolling = true
      hoveredDay = null
    }

    if (scrollIdleTimer) clearTimeout(scrollIdleTimer)
    scrollIdleTimer = setTimeout(() => {
      isScrolling = false
      scrollIdleTimer = null
    }, 120)
  }

  // Month labels — month + year on the same row, spaced so labels never overlap across locales
  const monthLabels = $derived.by(() => {
    const labels: { month: string; year: string | null; weekIndex: number }[] = []
    let lastMonth = -1
    let lastYear = -1
    let lastPlacedEndPx = -Infinity
    const colStride = WEEK_COL_WIDTH + GRID_GAP
    weeks.forEach((week, wi) => {
      const firstReal = week.find((c) => c !== null)
      if (!firstReal) return
      const d = new Date(firstReal.date)
      const m = d.getMonth()
      const y = d.getFullYear()
      if (m !== lastMonth) {
        const month = d.toLocaleString(dateLocale, { month: "short" })
        const year = y !== lastYear ? d.toLocaleString(dateLocale, { year: "numeric" }) : null
        const textLen = month.length + (year ? year.length + 1 : 0)
        const estimatedWidthPx = Math.max(40, textLen * 6.2 + 8)
        const startPx = wi * colStride
        if (startPx >= lastPlacedEndPx) {
          labels.push({ month, year, weekIndex: wi })
          lastPlacedEndPx = startPx + estimatedWidthPx
          lastYear = y
        }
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
    if (e.ctrlKey) return
    const el = scrollEl
    if (!el || el.scrollWidth <= el.clientWidth) return

    const delta = e.deltaY !== 0 ? e.deltaY : e.deltaX
    if (delta === 0) return

    if (scrollAnimId === null) {
      scrollTarget = el.scrollLeft
    }
    const next = clampScrollLeft(el, scrollTarget + delta)

    // At the horizontal edge — don't trap; let the page keep scrolling
    if (next === scrollTarget) return

    e.preventDefault()
    scrollTarget = next

    if (scrollAnimId === null) {
      scrollAnimId = requestAnimationFrame(runScrollAnimation)
    }
  }

  onMount(() => {
    const el = wrapperEl
    const scrollContainer = scrollEl
    let resizeObserver: ResizeObserver | undefined

    if (el) {
      el.addEventListener("wheel", onHeatmapWheel, { passive: false })
    }
    if (scrollContainer) {
      scrollContainer.addEventListener("scroll", onHeatmapScroll, { passive: true })
      const syncWidth = () => {
        const raw = scrollContainer.clientWidth
        const viewportCap = window.innerWidth
        scrollContainerWidth = Math.min(raw, viewportCap)
      }
      resizeObserver = new ResizeObserver(syncWidth)
      resizeObserver.observe(scrollContainer)
      syncWidth()

      // On narrow screens where the grid scrolls, position near today so recent activity is immediately visible
      void tick().then(() => {
        if (!scrollContainer || scrollContainer.scrollWidth <= scrollContainer.clientWidth) return
        const todayIdx = weeks.findIndex((w) => w.some((c) => c?.isToday))
        if (todayIdx > 0) {
          const todayPx = todayIdx * (WEEK_COL_WIDTH + GRID_GAP)
          const targetLeft = Math.max(0, todayPx - scrollContainer.clientWidth * 0.55)
          scrollContainer.scrollTo({ left: targetLeft, behavior: "instant" as ScrollBehavior })
        }
      })
    }

    fetch("/api/heatmap.json")
      .then((r) => r.json())
      .then((d) => {
        data = d
        loading = false
        const sum = Array.isArray(d) ? d.reduce((acc, item) => acc + (Number(item?.count) || 0), 0) : 0
        onLoaded?.(sum)
      })
      .catch(() => {
        loading = false
      })

    return () => {
      if (scrollAnimId !== null) {
        cancelAnimationFrame(scrollAnimId)
        scrollAnimId = null
      }
      if (scrollIdleTimer) {
        clearTimeout(scrollIdleTimer)
        scrollIdleTimer = null
      }
      if (el) {
        el.removeEventListener("wheel", onHeatmapWheel)
      }
      if (scrollContainer) {
        scrollContainer.removeEventListener("scroll", onHeatmapScroll)
      }
      resizeObserver?.disconnect()
    }
  })
</script>

<svelte:window
  onscroll={() => {
    if (hoveredDay) hoveredDay = null
  }}
/>

<div class="heatmap-wrapper" class:heatmap-wrapper--embedded={embedded} bind:this={wrapperEl}>
  {#if !embedded}
    <div class="heatmap-header">
      <h2 class="heatmap-title">{messages["heatmap.activity"]}</h2>
      {#if !loading}
        <span class="meta">{messages["heatmap.totalPosts"].replace("{count}", String(totalPosts))}</span>
      {/if}
    </div>
  {/if}

  <div class="heatmap-body">
    <div class="heatmap-scroll" bind:this={scrollEl} class:heatmap-scroll--scrolling={isScrolling}>
      <div class="heatmap-grid-wrapper">
      <!-- Month + year labels -->
      <div class="month-labels" style="grid-template-columns: repeat({weeks.length}, {WEEK_COL_WIDTH}px);">
        {#each weeks as _, wi (wi)}
          {@const label = monthLabels.find((m) => m.weekIndex === wi)}
          <div class="month-label">
            {#if label}
              <span class="month-label-month">{label.month}</span>
              {#if label.year}
                <span class="month-label-year">{label.year}</span>
              {/if}
            {/if}
          </div>
        {/each}
      </div>

      <!-- Grid -->
      <div class="heatmap-grid" style="grid-template-columns: repeat({weeks.length}, {WEEK_COL_WIDTH}px);">
        {#each weeks as week, wi (wi)}
          <div class="heatmap-col">
            {#each week as cell, ci (cell ? cell.date : `empty-${wi}-${ci}`)}
              {#if cell === null}
                <div class="heatmap-cell heatmap-cell--empty"></div>
              {:else}
                <button
                  type="button"
                  class="heatmap-cell-btn"
                  data-today={cell.isToday ? "true" : undefined}
                  data-future={cell.isFuture ? "true" : undefined}
                  data-has-posts={cell.count > 0 ? "true" : undefined}
                  onclick={() => onCellClick(cell)}
                  onmouseenter={(e) => onCellMouseEnter(e, cell)}
                  onmouseleave={onCellMouseLeave}
                  onfocus={(e) => onCellFocus(e, cell)}
                  onblur={onCellMouseLeave}
                  aria-label={messages["heatmap.cellAria"]
                    .replace("{date}", cell.date)
                    .replace("{count}", String(cell.count))}
                >
                  <span
                    class="heatmap-cell-dot"
                    data-level={getLevel(cell.count)}
                    data-today={cell.isToday ? "true" : undefined}
                    data-future={cell.isFuture ? "true" : undefined}
                  ></span>
                </button>
              {/if}
            {/each}
          </div>
        {/each}
      </div>
    </div>
    </div>

    <div class="heatmap-footer">
      <div class="heatmap-legend">
        <span class="meta">{messages["heatmap.less"]}</span>
        {#each [0, 1, 2, 3, 4] as level (level)}
          <div class="heatmap-cell-dot heatmap-cell-dot--legend" data-level={level}></div>
        {/each}
        <span class="meta">{messages["heatmap.more"]}</span>
      </div>
      {#if tappedDay}
        <span class="heatmap-selected-info meta">
          {new Date(tappedDay.date + "T00:00:00").toLocaleDateString(dateLocale, {
            month: "short",
            day: "numeric",
            year: "numeric",
          })} · {tappedDay.count} {tappedDay.count === 1 ? messages["heatmap.post"] : messages["heatmap.posts"]}
        </span>
      {/if}
    </div>
  </div>

  <!-- Tooltip (top-layer popover so ancestor transforms/stacking contexts never misalign or clip it) -->
  <div
    class={["heatmap-tooltip", tooltipOpen && "is-open"]}
    popover="manual"
    role="tooltip"
    aria-hidden={tooltipOpen ? undefined : "true"}
    bind:this={tooltipEl}
    style:left="{tooltipX}px"
    style:top="{tooltipY}px"
  >
    {#if hoveredDay}
      <strong
        >{hoveredDay.count}
        {hoveredDay.count === 1 ? messages["heatmap.post"] : messages["heatmap.posts"]}</strong
      >
      <span
        >{new Date(hoveredDay.date + "T00:00:00").toLocaleDateString(dateLocale, {
          weekday: "short",
          year: "numeric",
          month: "short",
          day: "numeric",
        })}</span
      >
    {/if}
  </div>
</div>

<style>
  .heatmap-wrapper {
    position: relative;
    padding: 20px 0;
    max-width: 100%;
    min-width: 0;
  }

  .heatmap-wrapper--embedded {
    padding: 6px 0 4px;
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
    min-width: 0;
    max-width: 100%;
  }

  .heatmap-scroll {
    overflow-x: auto;
    overflow-y: hidden;
    overscroll-behavior-x: auto;
    scroll-behavior: smooth;
    scrollbar-gutter: stable;
    scrollbar-width: thin;
    scrollbar-color: transparent transparent;
    width: 100%;
    max-width: 100%;
    min-width: 0;
  }

  .heatmap-scroll:hover {
    scrollbar-color: color-mix(in srgb, var(--color-secondary) 22%, transparent) transparent;
  }

  .heatmap-scroll::-webkit-scrollbar {
    height: 4px;
    width: 0;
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

  .heatmap-scroll--scrolling .heatmap-cell {
    pointer-events: none;
  }

  .heatmap-grid-wrapper {
    display: inline-block;
    /* Room for outline (2px + 1px offset) and hover scale on edge cells */
    padding: 4px 4px 4px 4px;
  }

  .month-labels {
    display: grid;
    gap: 1px;
    margin-bottom: 4px;
  }

  .month-label {
    display: flex;
    align-items: baseline;
    gap: 3px;
    font-size: 0.6rem;
    color: var(--color-secondary);
    white-space: nowrap;
    overflow: visible;
    letter-spacing: 0.02em;
  }

  .month-label-year {
    font-weight: 600;
    color: color-mix(in srgb, var(--color-secondary) 70%, var(--color-primary));
    letter-spacing: 0.03em;
  }

  .heatmap-grid {
    display: grid;
    gap: 1px;
  }

  .heatmap-col {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  /* 14×14 cell; 12×12 visual dot inside */
  .heatmap-cell-btn {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    padding: 0;
    border: none;
    background: transparent;
    cursor: default;
    flex-shrink: 0;
    border-radius: 2px;
    transition: outline-color 0.1s ease;
    outline: 2px solid transparent;
    outline-offset: 1px;
  }

  /* Seamless hit area: extends by half the 1px grid gap to eliminate dead gaps */
  .heatmap-cell-btn::before {
    content: "";
    position: absolute;
    inset: -0.5px;
    pointer-events: inherit;
  }

  .heatmap-cell-btn[data-has-posts="true"] {
    cursor: pointer;
  }

  @media (hover: hover) and (pointer: fine) {
    .heatmap-grid button.heatmap-cell-btn:hover {
      outline-color: var(--color-primary);
      z-index: 1;
    }

    .heatmap-cell-btn[data-has-posts="true"]:hover .heatmap-cell-dot {
      opacity: 0.75;
      transform: scale(1.2);
    }
  }

  .heatmap-cell-dot {
    width: 12px;
    height: 12px;
    border-radius: 2px;
    transition:
      opacity 0.1s ease,
      transform 0.1s ease;
    flex-shrink: 0;
  }

  .heatmap-cell-dot[data-level="0"] {
    background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
  }
  .heatmap-cell-dot[data-level="1"] {
    background: color-mix(in srgb, var(--color-tertiary) 30%, transparent);
  }
  .heatmap-cell-dot[data-level="2"] {
    background: color-mix(in srgb, var(--color-tertiary) 50%, transparent);
  }
  .heatmap-cell-dot[data-level="3"] {
    background: color-mix(in srgb, var(--color-tertiary) 70%, transparent);
  }
  .heatmap-cell-dot[data-level="4"] {
    background: var(--color-tertiary);
  }

  .heatmap-cell-dot[data-future="true"] {
    background: color-mix(in srgb, var(--color-secondary) 16%, transparent);
  }

  .heatmap-cell-dot[data-future="true"][data-level]:not([data-level="0"]) {
    background: color-mix(in srgb, var(--color-secondary) 28%, transparent);
  }

  .heatmap-cell-btn[data-today="true"] {
    outline-color: var(--color-tertiary);
  }

  .heatmap-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .heatmap-selected-info {
    font-size: 0.72rem;
  }

  .heatmap-legend {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .heatmap-cell-dot--legend {
    pointer-events: none;
  }

  .heatmap-scroll--scrolling .heatmap-cell-btn {
    pointer-events: none;
  }

  .heatmap-cell--empty {
    width: 14px;
    height: 14px;
    background: transparent;
  }

  .heatmap-tooltip {
    position: fixed;
    inset: auto;
    margin: 0;
    border: none;
    z-index: 200;
    background: var(--color-primary);
    color: var(--color-neutral);
    border-radius: 6px;
    padding: 6px 10px;
    font-size: 0.75rem;
    pointer-events: none;
    display: none;
    flex-direction: column;
    gap: 2px;
    white-space: nowrap;
    box-shadow: var(--shadow-modal);
  }

  .heatmap-tooltip.is-open,
  .heatmap-tooltip:is(:popover-open, :global(.\:popover-open)) {
    display: flex;
  }
</style>
