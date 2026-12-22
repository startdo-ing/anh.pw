export const VIRTUAL_WINDOW_MIN_COUNT = 16
export const VIRTUAL_WINDOW_OVERSCAN_VIEWPORTS = 3
export const VIRTUAL_WINDOW_INITIAL_COUNT = 24
export const VIRTUAL_WINDOW_DEFAULT_ESTIMATE = 220
export const VIRTUAL_WINDOW_DEFAULT_GAP = 16

export interface VirtualRange {
  start: number
  end: number
  padStart: number
  padEnd: number
  totalSize: number
}

export interface PrefixOffsets {
  offsets: number[]
  totalSize: number
}

export function measuredOrEstimate(measured: number | undefined, estimate: number): number {
  return measured && measured > 0 ? measured : estimate
}

export function resolveOverscanPx(
  viewportSize: number,
  options?: { overscanPx?: number; overscanViewports?: number },
): number {
  if (options?.overscanPx != null && Number.isFinite(options.overscanPx)) {
    return Math.max(0, options.overscanPx)
  }
  const viewports = options?.overscanViewports ?? VIRTUAL_WINDOW_OVERSCAN_VIEWPORTS
  return Math.max(0, viewportSize) * Math.max(0, viewports)
}

export function buildPrefixOffsets(
  count: number,
  getSize: (index: number) => number,
  gap: number,
): PrefixOffsets {
  const offsets = new Array<number>(count + 1)
  offsets[0] = 0
  const safeGap = Math.max(0, gap)
  for (let i = 0; i < count; i++) {
    const size = Math.max(0, getSize(i))
    const prev = offsets[i] ?? 0
    offsets[i + 1] = prev + size + (i < count - 1 ? safeGap : 0)
  }
  return { offsets, totalSize: count === 0 ? 0 : (offsets[count] ?? 0) }
}

export function computeVirtualRange(options: {
  count: number
  offsets: number[]
  scrollOffset: number
  viewportSize: number
  overscanPx: number
}): VirtualRange {
  const { count, offsets, overscanPx } = options
  const totalSize = count === 0 ? 0 : (offsets[count] ?? 0)
  if (count === 0) {
    return { start: 0, end: 0, padStart: 0, padEnd: 0, totalSize: 0 }
  }

  const viewportSize = Math.max(0, options.viewportSize)
  const scrollOffset = options.scrollOffset
  const viewStart = Math.max(0, scrollOffset - overscanPx)
  const viewEnd = scrollOffset + viewportSize + overscanPx

  let lo = 0
  let hi = count
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if ((offsets[mid + 1] ?? 0) <= viewStart) lo = mid + 1
    else hi = mid
  }
  const start = lo
  if (start >= count) {
    return { start: count, end: count, padStart: totalSize, padEnd: 0, totalSize }
  }

  let end = start
  while (end < count && (offsets[end] ?? 0) < viewEnd) end++
  if (end <= start) end = Math.min(count, start + 1)

  const padStart = offsets[start] ?? 0
  const renderedEnd = offsets[end] ?? totalSize
  const padEnd = Math.max(0, totalSize - renderedEnd)
  return { start, end, padStart, padEnd, totalSize }
}

export function computeInitialRange(
  count: number,
  estimate: number,
  gap: number,
  initialCount = VIRTUAL_WINDOW_INITIAL_COUNT,
): VirtualRange {
  if (count <= 0) {
    return { start: 0, end: 0, padStart: 0, padEnd: 0, totalSize: 0 }
  }
  const end = Math.min(count, Math.max(1, initialCount))
  const { offsets, totalSize } = buildPrefixOffsets(count, () => estimate, gap)
  const renderedEnd = offsets[end] ?? totalSize
  return {
    start: 0,
    end,
    padStart: 0,
    padEnd: Math.max(0, totalSize - renderedEnd),
    totalSize,
  }
}

export function distributeLeftToRight<T>(items: readonly T[], columnCount: number): T[][] {
  const count = Math.max(1, Math.floor(columnCount) || 1)
  const cols: T[][] = Array.from({ length: count }, () => [])
  items.forEach((item, index) => {
    const col = cols[index % count]
    if (col) col.push(item)
  })
  return cols
}

export function columnCountFromWidth(width: number, minColumnWidth: number, gap: number): number {
  if (width <= 0 || minColumnWidth <= 0) return 1
  const safeGap = Math.max(0, gap)
  return Math.max(1, Math.floor((width + safeGap) / (minColumnWidth + safeGap)))
}

export function gridRowCount(itemCount: number, columnCount: number): number {
  const cols = Math.max(1, columnCount)
  return itemCount === 0 ? 0 : Math.ceil(itemCount / cols)
}

export function findScrollParent(el: HTMLElement): HTMLElement | Window {
  let node: HTMLElement | null = el.parentElement
  while (node) {
    const style = getComputedStyle(node)
    const overflowY = style.overflowY
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") {
      return node
    }
    node = node.parentElement
  }
  return window
}

export function measureScrollWindow(
  listEl: HTMLElement,
  scrollRoot: HTMLElement | Window,
): { scrollOffset: number; viewportSize: number } {
  const listRect = listEl.getBoundingClientRect()
  if (scrollRoot === window) {
    return {
      scrollOffset: -listRect.top,
      viewportSize: window.innerHeight,
    }
  }
  const root = scrollRoot as HTMLElement
  const rootRect = root.getBoundingClientRect()
  return {
    scrollOffset: rootRect.top - listRect.top,
    viewportSize: root.clientHeight,
  }
}

export function readGapPx(el: HTMLElement | null, fallback: number): number {
  if (!el) return fallback
  const style = getComputedStyle(el)
  const raw = style.rowGap || style.gap
  const parsed = Number.parseFloat(raw)
  return Number.isFinite(parsed) ? parsed : fallback
}
