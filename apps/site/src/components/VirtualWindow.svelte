<script lang="ts" generics="T">
  import { untrack } from "svelte"
  import type { Attachment } from "svelte/attachments"
  import type { Snippet } from "svelte"
  import { SvelteMap } from "svelte/reactivity"
  import {
    VIRTUAL_WINDOW_DEFAULT_ESTIMATE,
    VIRTUAL_WINDOW_DEFAULT_GAP,
    VIRTUAL_WINDOW_INITIAL_COUNT,
    VIRTUAL_WINDOW_MIN_COUNT,
    VIRTUAL_WINDOW_OVERSCAN_VIEWPORTS,
    buildPrefixOffsets,
    columnCountFromWidth,
    computeInitialRange,
    computeVirtualRange,
    distributeLeftToRight,
    findScrollParent,
    gridRowCount,
    measureScrollWindow,
    measuredOrEstimate,
    readGapPx,
    resolveOverscanPx,
    type VirtualRange,
  } from "../lib/ui/virtualWindow"

  interface VisibleEntry {
    item: T
    index: number
    key: string
  }

  interface ColumnWindow {
    padStart: number
    padEnd: number
    visible: VisibleEntry[]
  }

  interface Props {
    items: T[]
    getKey: (item: T) => string
    layout?: "list" | "masonry" | "grid" | "table"
    columnCount?: number
    minColumnWidth?: number
    estimateSize?: number
    gap?: number
    overscanPx?: number
    overscanViewports?: number
    minCount?: number
    initialCount?: number
    scrollRoot?: HTMLElement | Window | null
    class?: string
    columnClass?: string
    colSpan?: number
    attachRoot?: Attachment<HTMLElement>
    item: Snippet<[T, number]>
  }

  const {
    items,
    getKey,
    layout = "list",
    columnCount = 0,
    minColumnWidth = 240,
    estimateSize = VIRTUAL_WINDOW_DEFAULT_ESTIMATE,
    gap = VIRTUAL_WINDOW_DEFAULT_GAP,
    overscanPx,
    overscanViewports = VIRTUAL_WINDOW_OVERSCAN_VIEWPORTS,
    minCount = VIRTUAL_WINDOW_MIN_COUNT,
    initialCount = VIRTUAL_WINDOW_INITIAL_COUNT,
    scrollRoot = null,
    class: className = "",
    columnClass = "",
    colSpan = 1,
    attachRoot,
    item,
  }: Props = $props()

  let listEl: HTMLElement | null = null
  let live = $state(false)
  let scrollOffset = $state(0)
  let viewportSize = $state(800)
  let measuredGap = $state(VIRTUAL_WINDOW_DEFAULT_GAP)
  let measuredColumnCount = $state(1)
  let containerWidth = $state(0)
  const sizes = new SvelteMap<string, number>()

  const shouldVirtualize = $derived(items.length > minCount)
  const resolvedOverscanPx = $derived(
    resolveOverscanPx(viewportSize, { overscanPx, overscanViewports }),
  )
  const resolvedColumnCount = $derived.by(() => {
    if (layout === "grid") {
      if (columnCount > 0) {
        const forced = Math.max(1, Math.floor(columnCount))
        if (forced > 1 && containerWidth > 0 && containerWidth < 680) return 1
        return forced
      }
      return Math.max(1, measuredColumnCount)
    }
    if (layout === "masonry") return Math.max(1, Math.floor(columnCount) || 1)
    return 1
  })

  function sizeForKey(key: string): number {
    return measuredOrEstimate(sizes.get(key), estimateSize)
  }

  function rangeForKeys(keys: string[], offset: number, viewport: number): VirtualRange {
    if (!shouldVirtualize) {
      const { totalSize } = buildPrefixOffsets(keys.length, (i) => sizeForKey(keys[i]!), measuredGap)
      return { start: 0, end: keys.length, padStart: 0, padEnd: 0, totalSize }
    }
    if (!live) {
      return computeInitialRange(keys.length, estimateSize, measuredGap, initialCount)
    }
    const { offsets } = buildPrefixOffsets(keys.length, (i) => sizeForKey(keys[i]!), measuredGap)
    return computeVirtualRange({
      count: keys.length,
      offsets,
      scrollOffset: offset,
      viewportSize: viewport,
      overscanPx: resolvedOverscanPx,
    })
  }

  const itemKeys = $derived(items.map((entry) => getKey(entry)))

  const listRange = $derived.by(() => rangeForKeys(itemKeys, scrollOffset, viewportSize))

  const listVisible = $derived.by(() => {
    const visible: VisibleEntry[] = []
    for (let i = listRange.start; i < listRange.end; i++) {
      const entry = items[i]
      if (!entry) continue
      visible.push({ item: entry, index: i, key: itemKeys[i]! })
    }
    return visible
  })

  const masonryColumns = $derived.by(() => {
    const cols = distributeLeftToRight(
      items.map((entry, index) => ({ item: entry, index, key: getKey(entry) })),
      resolvedColumnCount,
    )
    return cols.map((col) => {
      const range = rangeForKeys(
        col.map((entry) => entry.key),
        scrollOffset,
        viewportSize,
      )
      return {
        padStart: shouldVirtualize ? range.padStart : 0,
        padEnd: shouldVirtualize ? range.padEnd : 0,
        visible: col.slice(range.start, range.end),
      } satisfies ColumnWindow
    })
  })

  const gridColumnCount = $derived(resolvedColumnCount)
  const gridRows = $derived(gridRowCount(items.length, gridColumnCount))
  function gridRowSize(row: number): number {
    const start = row * gridColumnCount
    let max = 0
    for (let i = 0; i < gridColumnCount; i++) {
      const entry = items[start + i]
      if (!entry) continue
      max = Math.max(max, sizeForKey(getKey(entry)))
    }
    return max || estimateSize
  }

  const gridRange = $derived.by(() => {
    if (!shouldVirtualize) {
      return { start: 0, end: gridRows, padStart: 0, padEnd: 0, totalSize: 0 } satisfies VirtualRange
    }
    if (!live) {
      return computeInitialRange(gridRows, estimateSize, measuredGap, Math.ceil(initialCount / gridColumnCount))
    }
    const { offsets } = buildPrefixOffsets(gridRows, (row) => gridRowSize(row), measuredGap)
    return computeVirtualRange({
      count: gridRows,
      offsets,
      scrollOffset,
      viewportSize,
      overscanPx: resolvedOverscanPx,
    })
  })

  const gridVisible = $derived.by(() => {
    const visible: VisibleEntry[] = []
    const start = gridRange.start * gridColumnCount
    const end = Math.min(items.length, gridRange.end * gridColumnCount)
    for (let i = start; i < end; i++) {
      const entry = items[i]
      if (!entry) continue
      visible.push({ item: entry, index: i, key: getKey(entry) })
    }
    return visible
  })

  function resolveRoot(el: HTMLElement): HTMLElement | Window {
    if (scrollRoot) return scrollRoot
    return findScrollParent(el)
  }

  function updateMetrics() {
    if (!listEl) return
    const root = resolveRoot(listEl)
    const next = measureScrollWindow(listEl, root)
    scrollOffset = next.scrollOffset
    viewportSize = next.viewportSize || viewportSize
    containerWidth = listEl.clientWidth
    measuredGap = readGapPx(
      layout === "masonry" ? listEl.querySelector<HTMLElement>("[data-vw-col]") : listEl,
      gap,
    )
    if (layout === "grid") {
      measuredColumnCount =
        columnCount > 0
          ? Math.max(1, Math.floor(columnCount))
          : columnCountFromWidth(containerWidth, minColumnWidth, measuredGap)
    } else if (layout === "masonry") {
      measuredColumnCount = Math.max(1, Math.floor(columnCount) || 1)
    }
  }

  function compensateScroll(delta: number, itemEl: HTMLElement) {
    if (!listEl || delta === 0) return
    const root = resolveRoot(listEl)
    const itemRect = itemEl.getBoundingClientRect()
    const rootTop = root === window ? 0 : (root as HTMLElement).getBoundingClientRect().top
    if (itemRect.bottom >= rootTop) return
    if (root === window) window.scrollBy(0, delta)
    else (root as HTMLElement).scrollTop += delta
  }

  function rememberSize(key: string, next: number, itemEl: HTMLElement) {
    const prev = sizes.get(key)
    if (prev === next) return
    sizes.set(key, next)
    if (prev !== undefined) compensateScroll(next - prev, itemEl)
  }

  const attachWindow: Attachment<HTMLElement> = (el) => untrack(() => {
    listEl = el
    live = true
    updateMetrics()

    const root = resolveRoot(el)
    let raf = 0
    const schedule = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        updateMetrics()
      })
    }

    const scrollTarget: HTMLElement | Window = root
    scrollTarget.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("resize", schedule)

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null
    ro?.observe(el)
    if (root !== window) ro?.observe(root as HTMLElement)

    const measureVisible = () => {
      if (layout === "table") {
        const rows = el.querySelectorAll<HTMLElement>(":scope > tr:not(.vw-spacer)")
        rows.forEach((row, index) => {
          const entry = listVisible[index]
          if (!entry) return
          rememberSize(entry.key, row.offsetHeight, row)
          itemRo?.observe(row)
        })
        return
      }
      const nodes = el.querySelectorAll<HTMLElement>("[data-vw-key]")
      nodes.forEach((node) => {
        const key = node.dataset.vwKey
        if (!key) return
        rememberSize(key, node.offsetHeight, node)
      })
    }

    const itemRo = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measureVisible) : null
    measureVisible()
    itemRo?.observe(el)

    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(measureVisible) : null
    mo?.observe(el, { childList: true, subtree: true })

    return () => {
      if (raf) cancelAnimationFrame(raf)
      scrollTarget.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
      ro?.disconnect()
      itemRo?.disconnect()
      mo?.disconnect()
      live = false
      listEl = null
    }
  })

  const attachItem: Attachment<HTMLElement> = (el) =>
    untrack(() => {
      const key = el.dataset.vwKey
      if (!key) return
      const measure = () => rememberSize(key, el.offsetHeight, el)
      measure()
      const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null
      ro?.observe(el)
      return () => ro?.disconnect()
    })

  const rootAttach: Attachment<HTMLElement> = (el) => {
    void scrollRoot
    void layout
    void attachRoot
    return untrack(() => {
      const cleanupWindow = attachWindow(el)
      const cleanupExtra = attachRoot?.(el)
      return () => {
        cleanupWindow?.()
        cleanupExtra?.()
      }
    })
  }
</script>

{#if layout === "masonry"}
  <div
    class={["vw-masonry", className]}
    data-virtual-window="masonry"
    style:gap="{gap}px"
    {@attach rootAttach}
  >
    {#each masonryColumns as column, colIndex (colIndex)}
      <div
        class={["vw-col", columnClass]}
        data-vw-col
        style:gap="{gap}px"
        style:padding-top="{column.padStart}px"
        style:padding-bottom="{column.padEnd}px"
      >
        {#each column.visible as entry (entry.key)}
          <div class="vw-item" data-vw-key={entry.key} {@attach attachItem}>
            {@render item(entry.item, entry.index)}
          </div>
        {/each}
      </div>
    {/each}
  </div>
{:else if layout === "grid"}
  <div
    class={["vw-grid", className]}
    data-virtual-window="grid"
    style:padding-top="{shouldVirtualize ? gridRange.padStart : 0}px"
    style:padding-bottom="{shouldVirtualize ? gridRange.padEnd : 0}px"
    style:gap="{gap}px"
    style:grid-template-columns="repeat({gridColumnCount}, minmax(0, 1fr))"
    {@attach rootAttach}
  >
    {#each gridVisible as entry (entry.key)}
      <div class="vw-item" data-vw-key={entry.key} {@attach attachItem}>
        {@render item(entry.item, entry.index)}
      </div>
    {/each}
  </div>
{:else if layout === "table"}
  <tbody class={className} data-virtual-window="table" {@attach rootAttach}>
    {#if shouldVirtualize && listRange.padStart > 0}
      <tr class="vw-spacer" aria-hidden="true">
        <td colspan={colSpan} style:height="{listRange.padStart}px"></td>
      </tr>
    {/if}
    {#each listVisible as entry (entry.key)}
      {@render item(entry.item, entry.index)}
    {/each}
    {#if shouldVirtualize && listRange.padEnd > 0}
      <tr class="vw-spacer" aria-hidden="true">
        <td colspan={colSpan} style:height="{listRange.padEnd}px"></td>
      </tr>
    {/if}
  </tbody>
{:else}
  <div
    class={["vw-list", className]}
    data-virtual-window="list"
    style:padding-top="{shouldVirtualize ? listRange.padStart : 0}px"
    style:padding-bottom="{shouldVirtualize ? listRange.padEnd : 0}px"
    style:gap="{gap}px"
    {@attach rootAttach}
  >
    {#each listVisible as entry (entry.key)}
      <div class="vw-item" data-vw-key={entry.key} {@attach attachItem}>
        {@render item(entry.item, entry.index)}
      </div>
    {/each}
  </div>
{/if}

<style>
  .vw-list {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .vw-masonry {
    display: flex;
    align-items: flex-start;
    width: 100%;
    min-width: 0;
  }

  .vw-col {
    display: flex;
    flex-direction: column;
    flex: 1 1 0%;
    min-width: 0;
  }

  .vw-grid {
    display: grid;
    min-width: 0;
  }

  .vw-item {
    min-width: 0;
  }

  .vw-grid .vw-item {
    display: flex;
    flex-direction: column;
  }

  .vw-grid .vw-item > :global(*) {
    width: 100%;
    flex: 1 1 auto;
  }

  .vw-spacer td {
    padding: 0;
    border: none;
    height: inherit;
  }
</style>
