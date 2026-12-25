/**
 * Layout of the Quick board: which widgets are shown, in what order and size.
 *
 * The board stores an ordered list, not coordinates. Positions come from
 * packing that list into the available columns, so one saved layout works on a
 * phone (2 columns) and a desktop (4 columns).
 */

export const QUICK_WIDGET_TYPES = [
  "clock",
  "lunar",
  "deepseek",
  "upcoming",
  "capture",
  "tasks",
  "goals",
  "pinned",
  "stats",
  "spaces",
  "today",
  "habits",
  "renewals",
] as const

/**
 * Widgets added after the first release keep their names in the life module's
 * catalogue (`life.quick.widget.*`), not in the core `quick.widget.*` keys.
 */
export const QUICK_LIFE_WIDGET_TYPES = ["today", "habits", "renewals"] as const
export type QuickLifeWidgetType = (typeof QUICK_LIFE_WIDGET_TYPES)[number]

export function isQuickLifeWidget(type: QuickWidgetType): type is QuickLifeWidgetType {
  return (QUICK_LIFE_WIDGET_TYPES as readonly string[]).includes(type)
}

export type QuickWidgetType = (typeof QUICK_WIDGET_TYPES)[number]
export type QuickWidgetSize = "small" | "wide" | "tall" | "large"

export interface QuickWidget {
  type: QuickWidgetType
  size: QuickWidgetSize
}

export interface QuickWidgetPlacement {
  col: number
  row: number
  cols: number
  rows: number
}

export const QUICK_LAYOUT_STORAGE_KEY = "notes_quick_widgets_v1"

const SIZE_SPAN: Record<QuickWidgetSize, { cols: number; rows: number }> = {
  small: { cols: 1, rows: 1 },
  wide: { cols: 2, rows: 1 },
  tall: { cols: 1, rows: 2 },
  large: { cols: 2, rows: 2 },
}

/** Sizes each widget can take, smallest first. */
export const QUICK_WIDGET_SIZES: Record<QuickWidgetType, readonly QuickWidgetSize[]> = {
  clock: ["small", "wide", "large"],
  lunar: ["small", "wide"],
  deepseek: ["small", "wide", "large"],
  upcoming: ["wide", "tall", "large"],
  capture: ["wide", "large"],
  tasks: ["wide", "tall", "large"],
  goals: ["wide", "tall", "large"],
  pinned: ["wide", "tall", "large"],
  stats: ["small", "wide"],
  spaces: ["wide", "tall", "large"],
  today: ["wide", "tall", "large"],
  habits: ["wide", "tall", "large"],
  renewals: ["wide", "tall", "large"],
}

export const DEFAULT_QUICK_LAYOUT: readonly QuickWidget[] = [
  { type: "clock", size: "small" },
  { type: "lunar", size: "small" },
  { type: "deepseek", size: "wide" },
  { type: "today", size: "large" },
  { type: "upcoming", size: "wide" },
  { type: "capture", size: "wide" },
  { type: "tasks", size: "wide" },
  { type: "pinned", size: "wide" },
  { type: "goals", size: "wide" },
  { type: "stats", size: "wide" },
]

export function defaultQuickLayout(): QuickWidget[] {
  return DEFAULT_QUICK_LAYOUT.map((widget) => ({ ...widget }))
}

/**
 * A layout saved before a widget existed does not gain it: `parseQuickLayout`
 * keeps the saved list as it is, so new widgets show up under "Add widgets".
 */

/** The size a widget gets when it is added, or when its stored size is not valid. */
export function defaultQuickWidgetSize(type: QuickWidgetType): QuickWidgetSize {
  return DEFAULT_QUICK_LAYOUT.find((widget) => widget.type === type)?.size ?? "wide"
}

function isWidgetType(value: unknown): value is QuickWidgetType {
  return (QUICK_WIDGET_TYPES as readonly unknown[]).includes(value)
}

/** Parse a stored layout, dropping unknown or repeated widgets. An empty board is a valid choice. */
export function parseQuickLayout(raw: string | null | undefined): QuickWidget[] {
  if (!raw) return defaultQuickLayout()
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return defaultQuickLayout()
  }
  if (!Array.isArray(parsed)) return defaultQuickLayout()

  const seen = new Set<QuickWidgetType>()
  const layout: QuickWidget[] = []
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object") continue
    const { type, size } = entry as { type?: unknown; size?: unknown }
    if (!isWidgetType(type) || seen.has(type)) continue
    seen.add(type)
    const allowed = QUICK_WIDGET_SIZES[type].find((option) => option === size)
    layout.push({ type, size: allowed ?? defaultQuickWidgetSize(type) })
  }
  if (parsed.length > 0 && layout.length === 0) return defaultQuickLayout()
  return layout
}

export function hiddenQuickWidgets(layout: readonly QuickWidget[]): QuickWidgetType[] {
  const shown = new Set(layout.map((widget) => widget.type))
  return QUICK_WIDGET_TYPES.filter((type) => !shown.has(type))
}

export function addQuickWidget(layout: readonly QuickWidget[], type: QuickWidgetType) {
  if (layout.some((widget) => widget.type === type)) return [...layout]
  return [...layout, { type, size: defaultQuickWidgetSize(type) }]
}

export function removeQuickWidget(layout: readonly QuickWidget[], type: QuickWidgetType) {
  return layout.filter((widget) => widget.type !== type)
}

export function resizeQuickWidget(
  layout: readonly QuickWidget[],
  type: QuickWidgetType,
  size: QuickWidgetSize,
): QuickWidget[] {
  if (!QUICK_WIDGET_SIZES[type].includes(size)) return [...layout]
  return layout.map((widget) => (widget.type === type ? { type, size } : widget))
}

export function moveQuickWidget(
  layout: readonly QuickWidget[],
  type: QuickWidgetType,
  toIndex: number,
): QuickWidget[] {
  const from = layout.findIndex((widget) => widget.type === type)
  if (from === -1) return [...layout]
  const next = [...layout]
  const [moved] = next.splice(from, 1)
  next.splice(Math.min(Math.max(toIndex, 0), next.length), 0, moved)
  return next
}

/**
 * Place widgets left to right, top to bottom, each at or after the one before
 * it. Gaps left behind are not back-filled: otherwise a small widget dragged to
 * the bottom would jump straight back into the hole it came from.
 */
export function packQuickWidgets(
  layout: readonly QuickWidget[],
  columns: number,
): QuickWidgetPlacement[] {
  const width = Math.max(1, Math.trunc(columns))
  const taken = new Set<string>()
  let cursorCol = 0
  let cursorRow = 0

  return layout.map(({ size }) => {
    const span = SIZE_SPAN[size]
    const cols = Math.min(span.cols, width)
    const { rows } = span
    for (let row = cursorRow; ; row += 1) {
      for (let col = row === cursorRow ? cursorCol : 0; col + cols <= width; col += 1) {
        const cells: string[] = []
        for (let y = row; y < row + rows; y += 1) {
          for (let x = col; x < col + cols; x += 1) cells.push(`${x}:${y}`)
        }
        if (cells.some((cell) => taken.has(cell))) continue
        for (const cell of cells) taken.add(cell)
        cursorCol = col
        cursorRow = row
        return { col, row, cols, rows }
      }
    }
  })
}

/**
 * Best index for a dragged widget whose top-left corner is at `point`, in grid
 * cells. Every index is tried and the closest landing spot wins. The result
 * depends only on the pointer and the other widgets, so a widget held still
 * never flips between two positions.
 */
export function resolveQuickDropIndex(
  layout: readonly QuickWidget[],
  type: QuickWidgetType,
  point: { col: number; row: number },
  columns: number,
): number {
  let best = Math.max(
    0,
    layout.findIndex((widget) => widget.type === type),
  )
  let bestDistance = Number.POSITIVE_INFINITY
  const others = removeQuickWidget(layout, type)
  for (let index = 0; index <= others.length; index += 1) {
    const candidate = moveQuickWidget(layout, type, index)
    const spot = packQuickWidgets(candidate, columns)[index]
    if (!spot) continue
    const distance = Math.hypot(spot.col - point.col, spot.row - point.row)
    if (distance < bestDistance - 1e-6) {
      bestDistance = distance
      best = index
    }
  }
  return best
}

/** Multi-day items project once per day; keep only the first day of each on the board. */
export function collapseQuickOccurrences<
  T extends { occurrenceKey: string; scheduleItemId: string | null; spanStartDateStr: string },
>(occurrences: readonly T[]): T[] {
  const seen = new Set<string>()
  return occurrences.filter((occurrence) => {
    const key = occurrence.scheduleItemId
      ? `${occurrence.scheduleItemId}|${occurrence.spanStartDateStr}`
      : occurrence.occurrenceKey
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** A task's title without the hashtags that trail it ("Buy gifts #todo" reads as "Buy gifts"). */
export function quickTaskTitle(title: string): string {
  const stripped = title.replace(/(?:\s+#[\p{L}\p{N}_/-]+)+\s*$/u, "").trim()
  return stripped || title
}

/** Header count for a list widget: "12+" when the list was cut off at its fetch limit. */
export function quickCountLabel(count: number, limit?: number): string {
  if (count <= 0) return ""
  return limit !== undefined && count >= limit ? `${limit}+` : String(count)
}
