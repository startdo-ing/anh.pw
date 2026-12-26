import type { ProjectedScheduleOccurrence } from "../relationships/scheduleResolver"

export const CALENDAR_ALL_DAY_MAX_LANES = 3

export interface CalendarAllDaySpan {
  key: string
  occurrence: ProjectedScheduleOccurrence
  startDateStr: string
  endDateStr: string
}

export interface CalendarWeekBar {
  key: string
  span: CalendarAllDaySpan
  startCol: number
  endCol: number
  lane: number
  continuesLeft: boolean
  continuesRight: boolean
}

export interface CalendarWeekLayout {
  bars: CalendarWeekBar[]
  laneCount: number
  overflowByDate: Record<string, number>
}

export interface CalendarDateRange {
  startDateStr: string
  endDateStr: string
}

export function normalizeDateRange(a: string, b: string): CalendarDateRange {
  return a <= b ? { startDateStr: a, endDateStr: b } : { startDateStr: b, endDateStr: a }
}

export function dateInRange(dateStr: string, startDateStr: string, endDateStr: string): boolean {
  return dateStr >= startDateStr && dateStr <= endDateStr
}

export function isMultiDayAllDay(occ: ProjectedScheduleOccurrence): boolean {
  return occ.isAllDay && occ.spanEndDateStr > occ.spanStartDateStr
}

function spanKey(occ: ProjectedScheduleOccurrence): string {
  if (occ.scheduleItemId) {
    return `${occ.source}:${occ.scheduleItemId}:${occ.spanStartDateStr}:${occ.spanEndDateStr}`
  }
  return occ.occurrenceKey
}

export function collectAllDaySpans(
  occurrences: readonly ProjectedScheduleOccurrence[],
): CalendarAllDaySpan[] {
  const seen = new Set<string>()
  const spans: CalendarAllDaySpan[] = []
  for (const occ of occurrences) {
    if (!occ.isAllDay) continue
    const key = spanKey(occ)
    if (seen.has(key)) continue
    seen.add(key)
    spans.push({
      key,
      occurrence: occ,
      startDateStr: occ.spanStartDateStr,
      endDateStr: occ.spanEndDateStr,
    })
  }
  spans.sort((a, b) => {
    if (a.startDateStr !== b.startDateStr) return a.startDateStr.localeCompare(b.startDateStr)
    if (a.endDateStr !== b.endDateStr) return b.endDateStr.localeCompare(a.endDateStr)
    const byTitle = a.occurrence.title.localeCompare(b.occurrence.title)
    if (byTitle !== 0) return byTitle
    return a.key.localeCompare(b.key)
  })
  return spans
}

export function timedOccurrencesByDate(
  occurrences: readonly ProjectedScheduleOccurrence[],
): Record<string, ProjectedScheduleOccurrence[]> {
  const grouped: Record<string, ProjectedScheduleOccurrence[]> = {}
  for (const occ of occurrences) {
    if (occ.isAllDay) continue
    const list = grouped[occ.occurrenceDateStr] ?? []
    list.push(occ)
    grouped[occ.occurrenceDateStr] = list
  }
  for (const list of Object.values(grouped)) {
    list.sort((a, b) => {
      if (a.startTime && b.startTime && a.startTime !== b.startTime) {
        return a.startTime.localeCompare(b.startTime)
      }
      return a.title.localeCompare(b.title)
    })
  }
  return grouped
}

export function allDayOccurrencesOnDate(
  spans: readonly CalendarAllDaySpan[],
  dateStr: string,
): CalendarAllDaySpan[] {
  return spans.filter((span) => dateInRange(dateStr, span.startDateStr, span.endDateStr))
}

function rangesOverlapCols(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart <= bEnd && aEnd >= bStart
}

export function layoutWeekAllDayBars(
  weekDateStrs: readonly string[],
  spans: readonly CalendarAllDaySpan[],
  maxLanes = CALENDAR_ALL_DAY_MAX_LANES,
  previousWeekLanes?: ReadonlyMap<string, number>,
): CalendarWeekLayout {
  const weekStart = weekDateStrs[0]
  const weekEnd = weekDateStrs[weekDateStrs.length - 1]
  const overflowByDate: Record<string, number> = {}
  if (!weekStart || !weekEnd) {
    return { bars: [], laneCount: 0, overflowByDate }
  }

  const candidates = spans
    .filter((span) => span.startDateStr <= weekEnd && span.endDateStr >= weekStart)
    .map((span) => {
      const visibleStart = span.startDateStr < weekStart ? weekStart : span.startDateStr
      const visibleEnd = span.endDateStr > weekEnd ? weekEnd : span.endDateStr
      const startCol = weekDateStrs.indexOf(visibleStart)
      const endCol = weekDateStrs.indexOf(visibleEnd)
      const continuesLeft = span.startDateStr < weekStart
      const continuesRight = span.endDateStr > weekEnd
      return { span, startCol, endCol, visibleStart, visibleEnd, continuesLeft, continuesRight }
    })
    .filter((item) => item.startCol >= 0 && item.endCol >= 0)
    .sort((a, b) => {
      // Events continuing visibly from the previous week stay in their exact
      // top-to-bottom lane order so multi-day bars never jump between rows.
      const aPrevLane = a.continuesLeft ? previousWeekLanes?.get(a.span.key) : undefined
      const bPrevLane = b.continuesLeft ? previousWeekLanes?.get(b.span.key) : undefined
      if (aPrevLane !== undefined || bPrevLane !== undefined) {
        if (aPrevLane === undefined) return 1
        if (bPrevLane === undefined) return -1
        if (aPrevLane !== bPrevLane) return aPrevLane - bPrevLane
      }

      if (a.startCol !== b.startCol) return a.startCol - b.startCol

      // Break ties by the full event span rather than the week-clipped segment
      // so order stays consistent across weeks and month boundaries.
      if (a.span.startDateStr !== b.span.startDateStr) {
        return a.span.startDateStr.localeCompare(b.span.startDateStr)
      }
      if (a.span.endDateStr !== b.span.endDateStr) {
        return b.span.endDateStr.localeCompare(a.span.endDateStr)
      }
      const byTitle = a.span.occurrence.title.localeCompare(b.span.occurrence.title)
      if (byTitle !== 0) return byTitle
      return a.span.key.localeCompare(b.span.key)
    })

  const laneOccupancy: Array<Array<{ startCol: number; endCol: number }>> = []
  const bars: CalendarWeekBar[] = []

  for (const item of candidates) {
    let lane = 0
    while (lane < maxLanes) {
      const occupied = laneOccupancy[lane] ?? []
      const conflict = occupied.some((slot) =>
        rangesOverlapCols(slot.startCol, slot.endCol, item.startCol, item.endCol),
      )
      if (!conflict) break
      lane += 1
    }

    if (lane >= maxLanes) {
      for (let col = item.startCol; col <= item.endCol; col += 1) {
        const dateStr = weekDateStrs[col]
        if (!dateStr) continue
        overflowByDate[dateStr] = (overflowByDate[dateStr] ?? 0) + 1
      }
      continue
    }

    const occupied = laneOccupancy[lane] ?? []
    occupied.push({ startCol: item.startCol, endCol: item.endCol })
    laneOccupancy[lane] = occupied
    bars.push({
      key: `${item.span.key}:${weekStart}`,
      span: item.span,
      startCol: item.startCol,
      endCol: item.endCol,
      lane,
      continuesLeft: item.continuesLeft,
      continuesRight: item.continuesRight,
    })
  }

  return {
    bars,
    laneCount: bars.reduce((max, bar) => Math.max(max, bar.lane + 1), 0),
    overflowByDate,
  }
}

export function layoutCalendarWeeksAllDayBars(
  weeksDateStrs: readonly (readonly string[])[],
  spans: readonly CalendarAllDaySpan[],
  maxLanes = CALENDAR_ALL_DAY_MAX_LANES,
): CalendarWeekLayout[] {
  let previousWeekLanes: Map<string, number> | undefined
  return weeksDateStrs.map((weekDateStrs) => {
    const layout = layoutWeekAllDayBars(weekDateStrs, spans, maxLanes, previousWeekLanes)
    const nextPreviousWeekLanes = new Map<string, number>()
    for (const bar of layout.bars) {
      if (bar.continuesRight) {
        nextPreviousWeekLanes.set(bar.span.key, bar.lane)
      }
    }
    previousWeekLanes = nextPreviousWeekLanes.size > 0 ? nextPreviousWeekLanes : undefined
    return layout
  })
}

export function chunkCalendarWeeks<T>(cells: readonly T[]): T[][] {
  const weeks: T[][] = []
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7) as T[])
  }
  return weeks
}

// ─── Dynamic row-height capacity layout ──────────────────────────────────────

export interface CalendarRowMetrics {
  /** Height of `.cal-day-head` + `.cal-week` bottom border when no day in the week is today (px). */
  headerHeight: number
  /** Height of `.cal-day-head` + `.cal-week` bottom border when the week contains today (px). */
  todayHeaderHeight: number
  /** Vertical padding of `.cal-day-body` (top + bottom, px). */
  bodyPaddingY: number
  /** Height of one all-day lane in `.cal-week-allday` (px). */
  allDayLaneHeight: number
  /** Vertical gap between stacked items in `.cal-cell-snippets` (px). */
  snippetGap: number
  /** Height of `.cal-lunar-holiday-pill` (px). */
  holidayPillHeight: number
  /** Height of one `.cal-schedule-chip` (px). */
  timedChipHeight: number
  /** Height of one `.cal-note-snippet` (px). */
  noteSnippetHeight: number
  /** Height of `.cal-more-indicator` (px). */
  moreIndicatorHeight: number
}

export const CALENDAR_ROW_METRICS_DESKTOP: CalendarRowMetrics = {
  headerHeight: 27,
  todayHeaderHeight: 33,
  bodyPaddingY: 9,
  allDayLaneHeight: 22,
  snippetGap: 4,
  holidayPillHeight: 20,
  timedChipHeight: 20,
  noteSnippetHeight: 36,
  moreIndicatorHeight: 16,
}

export const CALENDAR_ROW_METRICS_COMPACT: CalendarRowMetrics = {
  headerHeight: 21,
  todayHeaderHeight: 25,
  bodyPaddingY: 5,
  allDayLaneHeight: 18,
  snippetGap: 2,
  holidayPillHeight: 20,
  timedChipHeight: 18,
  noteSnippetHeight: 16,
  moreIndicatorHeight: 13,
}

/** Fallback row height used during SSR / before client layout measurement. */
export const CALENDAR_DEFAULT_ROW_HEIGHT = 136
/** Desktop CSS minimum row height (`minmax(96px, 1fr)`). */
export const CALENDAR_DESKTOP_MIN_ROW_HEIGHT = 96

export interface CalendarDayContentInput {
  dateStr: string
  isToday: boolean
  hasHolidayPill: boolean
  timedCount: number
  /** Renderable notes loaded for this day (`cell.notes.length`). */
  noteCount: number
  /** Additional notes known from the heatmap that are not yet loaded. */
  unloadedNoteCount?: number
}

export interface CalendarDayBodyLayout {
  visibleTimedCount: number
  visibleNoteCount: number
  overflowCount: number
}

export interface CalendarDynamicWeekLayout extends CalendarWeekLayout {
  /** Number of all-day lanes permitted for this week given its measured row height. */
  maxAllDayLanes: number
  /** Vertical height available inside `.cal-cell-snippets` after header, padding, and all-day lanes (px). */
  bodyAvailableHeight: number
  /** Per-day visible timed/note counts and `+N more` overflow count, keyed by `dateStr`. */
  dayBodies: Record<string, CalendarDayBodyLayout>
}

export function estimateCalendarRowHeight(
  gridHeight: number,
  weekRows: number,
  isCompact: boolean,
): number {
  const rows = Math.max(1, weekRows)
  if (!Number.isFinite(gridHeight) || gridHeight <= 0) {
    return CALENDAR_DEFAULT_ROW_HEIGHT
  }
  const measured = Math.floor(gridHeight / rows)
  return isCompact ? Math.max(0, measured) : Math.max(CALENDAR_DESKTOP_MIN_ROW_HEIGHT, measured)
}

export function layoutCalendarDayBody(params: {
  bodyAvailableHeight: number
  hasHolidayPill: boolean
  allDayOverflow: number
  timedCount: number
  noteCount: number
  unloadedNoteCount?: number
  metrics?: CalendarRowMetrics
}): CalendarDayBodyLayout {
  const metrics = params.metrics ?? CALENDAR_ROW_METRICS_DESKTOP
  const available = Math.max(0, params.bodyAvailableHeight)
  const gap = metrics.snippetGap
  const timedCount = Math.max(0, params.timedCount)
  const noteCount = Math.max(0, params.noteCount)
  const unloadedNoteCount = Math.max(0, params.unloadedNoteCount ?? 0)
  const allDayOverflow = Math.max(0, params.allDayOverflow)
  const fixedOverflow = allDayOverflow + unloadedNoteCount

  let usedHeight = params.hasHolidayPill ? metrics.holidayPillHeight : 0
  let itemCount = params.hasHolidayPill ? 1 : 0

  const stackCost = (count: number, itemHeight: number, currentItems: number): number => {
    if (count <= 0) return 0
    const leadingGap = currentItems > 0 ? gap : 0
    return leadingGap + count * itemHeight + (count - 1) * gap
  }

  // Fast path: when there is no pre-existing overflow, show every timed event
  // and note snippet if they all fit without needing a "+N more" row.
  if (fixedOverflow === 0) {
    const timedCost = stackCost(timedCount, metrics.timedChipHeight, itemCount)
    const noteCost = stackCost(noteCount, metrics.noteSnippetHeight, itemCount + timedCount)
    if (usedHeight + timedCost + noteCost <= available) {
      return {
        visibleTimedCount: timedCount,
        visibleNoteCount: noteCount,
        overflowCount: 0,
      }
    }
  }

  // Otherwise reserve room for the "+N more" button at the bottom and greedily
  // pack timed events first, then note snippets.
  let visibleTimedCount = 0
  for (let i = 0; i < timedCount; i += 1) {
    const nextUsed = usedHeight + (itemCount > 0 ? gap : 0) + metrics.timedChipHeight
    if (nextUsed + gap + metrics.moreIndicatorHeight > available) break
    usedHeight = nextUsed
    itemCount += 1
    visibleTimedCount += 1
  }

  let visibleNoteCount = 0
  if (visibleTimedCount === timedCount) {
    for (let i = 0; i < noteCount; i += 1) {
      const nextUsed = usedHeight + (itemCount > 0 ? gap : 0) + metrics.noteSnippetHeight
      if (nextUsed + gap + metrics.moreIndicatorHeight > available) break
      usedHeight = nextUsed
      itemCount += 1
      visibleNoteCount += 1
    }
  }

  const overflowCount =
    fixedOverflow + (timedCount - visibleTimedCount) + (noteCount - visibleNoteCount)

  return {
    visibleTimedCount,
    visibleNoteCount,
    overflowCount,
  }
}

function minimumBodyHeightForDay(
  day: CalendarDayContentInput,
  allDayOverflow: number,
  metrics: CalendarRowMetrics,
): number {
  const unloadedNoteCount = Math.max(0, day.unloadedNoteCount ?? 0)
  const hasOverflowOrBody =
    allDayOverflow > 0 || unloadedNoteCount > 0 || day.timedCount > 0 || day.noteCount > 0
  if (day.hasHolidayPill && hasOverflowOrBody) {
    return metrics.holidayPillHeight + metrics.snippetGap + metrics.moreIndicatorHeight
  }
  if (day.hasHolidayPill) {
    return metrics.holidayPillHeight
  }
  if (hasOverflowOrBody) {
    return metrics.moreIndicatorHeight
  }
  return 0
}

function fitsWeekMinimumBody(
  layout: CalendarWeekLayout,
  weekDays: readonly CalendarDayContentInput[],
  availableHeight: number,
  metrics: CalendarRowMetrics,
): boolean {
  const bodyAvailableHeight = availableHeight - layout.laneCount * metrics.allDayLaneHeight
  if (bodyAvailableHeight < 0) return false
  for (const day of weekDays) {
    const allDayOverflow = layout.overflowByDate[day.dateStr] ?? 0
    if (bodyAvailableHeight < minimumBodyHeightForDay(day, allDayOverflow, metrics)) {
      return false
    }
  }
  return true
}

/**
 * Dynamically lays out all-day lanes and per-day body items across all weeks in
 * the visible calendar grid using the measured week-row height, while keeping
 * multi-day all-day event lane order consistent across consecutive weeks.
 */
export function layoutCalendarWeeksDynamic(
  weeks: readonly (readonly CalendarDayContentInput[])[],
  spans: readonly CalendarAllDaySpan[],
  options: {
    rowHeight: number
    metrics?: CalendarRowMetrics
  },
): CalendarDynamicWeekLayout[] {
  const metrics = options.metrics ?? CALENDAR_ROW_METRICS_DESKTOP
  const rowHeight = Math.max(0, options.rowHeight)
  let previousWeekLanes: Map<string, number> | undefined

  return weeks.map((weekDays) => {
    const weekDateStrs = weekDays.map((day) => day.dateStr)
    const hasToday = weekDays.some((day) => day.isToday)
    const headerHeight = hasToday ? metrics.todayHeaderHeight : metrics.headerHeight
    const availableHeight = Math.max(0, rowHeight - headerHeight - metrics.bodyPaddingY)

    const unbounded = layoutWeekAllDayBars(
      weekDateStrs,
      spans,
      Number.POSITIVE_INFINITY,
      previousWeekLanes,
    )

    let chosenLayout: CalendarWeekLayout
    let maxAllDayLanes: number

    if (unbounded.laneCount === 0) {
      chosenLayout = unbounded
      maxAllDayLanes = 0
    } else {
      const hardMaxLanes = Math.floor(availableHeight / metrics.allDayLaneHeight)
      const topCandidate = Math.min(unbounded.laneCount, hardMaxLanes)
      let selected: CalendarWeekLayout | null = null
      let selectedLanes = 0

      for (let lanes = topCandidate; lanes >= 1; lanes -= 1) {
        const candidate =
          lanes === unbounded.laneCount
            ? unbounded
            : layoutWeekAllDayBars(weekDateStrs, spans, lanes, previousWeekLanes)
        if (fitsWeekMinimumBody(candidate, weekDays, availableHeight, metrics)) {
          selected = candidate
          selectedLanes = lanes
          break
        }
      }

      if (!selected) {
        // Ultra-cramped fallback: still show 1 all-day bar if one physically fits.
        selectedLanes = hardMaxLanes >= 1 ? 1 : 0
        selected =
          selectedLanes === unbounded.laneCount
            ? unbounded
            : layoutWeekAllDayBars(weekDateStrs, spans, selectedLanes, previousWeekLanes)
      }

      chosenLayout = selected
      maxAllDayLanes = selectedLanes
    }

    const nextPreviousWeekLanes = new Map<string, number>()
    for (const bar of chosenLayout.bars) {
      if (bar.continuesRight) {
        nextPreviousWeekLanes.set(bar.span.key, bar.lane)
      }
    }
    previousWeekLanes = nextPreviousWeekLanes.size > 0 ? nextPreviousWeekLanes : undefined

    const bodyAvailableHeight = Math.max(
      0,
      availableHeight - chosenLayout.laneCount * metrics.allDayLaneHeight,
    )

    const dayBodies: Record<string, CalendarDayBodyLayout> = {}
    for (const day of weekDays) {
      dayBodies[day.dateStr] = layoutCalendarDayBody({
        bodyAvailableHeight,
        hasHolidayPill: day.hasHolidayPill,
        allDayOverflow: chosenLayout.overflowByDate[day.dateStr] ?? 0,
        timedCount: day.timedCount,
        noteCount: day.noteCount,
        unloadedNoteCount: day.unloadedNoteCount,
        metrics,
      })
    }

    return {
      ...chosenLayout,
      maxAllDayLanes,
      bodyAvailableHeight,
      dayBodies,
    }
  })
}

// ─── Event colours ────────────────────────────────────────────────────────────
//
// Each schedule item stores a colour (an index into the palette below). It is
// chosen once, when the item is created, by `pickEventColor`: the server knows
// every neighbouring event, so the choice avoids the events around it and then
// never changes. That is what keeps "School break" the same colour in December
// and in January.
//
// `assignEventColors` is the safety net at display time. It shows stored colours
// as they are and only steps in when two events that overlap or run back to back
// would otherwise look identical (a recurring event landing next to another, a
// colour picked by hand, rows from before colours were stored).

/**
 * Hue angles (OKLCH) for event colours. Ordered so consecutive entries are far
 * apart, and kept clear of amber (60–90), which the calendar uses for birthdays.
 * The stylesheet derives fill and text colours from the hue for light and dark.
 */
export const CALENDAR_EVENT_HUES = [250, 150, 310, 25, 200, 350, 115] as const

/** Names for the palette, in the same order (used as labels in the colour picker). */
export const CALENDAR_EVENT_COLOR_NAMES = [
  "Blue",
  "Green",
  "Purple",
  "Red",
  "Teal",
  "Pink",
  "Olive",
] as const

/** Two touching events closer than this in hue are hard to tell apart. */
const MIN_COMFORTABLE_HUE_GAP = 60

/** Events this close to each other sit in the same or the next week row. */
const NEARBY_GAP_DAYS = 6

export interface ColoredDateRange {
  startDateStr: string
  endDateStr: string
  color: number | null
}

/** A valid palette index, or null. */
export function sanitizeEventColor(
  raw: unknown,
  colorCount: number = CALENDAR_EVENT_HUES.length,
): number | null {
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0 || raw >= colorCount) return null
  return raw
}

/**
 * What makes two bars "the same event": every week segment and every recurrence
 * of one schedule item share a colour.
 */
export function scheduleColorIdentity(occ: ProjectedScheduleOccurrence): string {
  if (occ.scheduleItemId) return `item:${occ.scheduleItemId}`
  if (occ.personId) return `person:${occ.personId}`
  return `title:${occ.title.trim().toLowerCase()}`
}

/** A stable colour derived from a string; the starting point when nothing constrains the choice. */
export function preferredEventColorIndex(
  seed: string,
  colorCount: number = CALENDAR_EVENT_HUES.length,
): number {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619) >>> 0
  }
  return hash % Math.max(1, colorCount)
}

function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360
  return diff > 180 ? 360 - diff : diff
}

function shiftDateStr(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split("-").map(Number)
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days))
  return date.toISOString().slice(0, 10)
}

type DateRange = Pick<ColoredDateRange, "startDateStr" | "endDateStr">

/** True when the two ranges overlap or have at most `gapDays` free days between them. */
function rangesWithin(a: DateRange, b: DateRange, gapDays: number): boolean {
  return (
    a.startDateStr <= shiftDateStr(b.endDateStr, gapDays + 1) &&
    b.startDateStr <= shiftDateStr(a.endDateStr, gapDays + 1)
  )
}

/**
 * Choose a colour starting from `preferred`:
 * first one far in hue from every touching colour and unused nearby; else one far
 * from the touching colours; else whichever is furthest from them.
 */
function chooseColor(
  preferred: number,
  touching: ReadonlySet<number>,
  nearby: ReadonlySet<number>,
  hues: readonly number[],
): number {
  const candidates = hues.map((_, step) => (preferred + step) % hues.length)
  const gapToTouching = (index: number): number =>
    touching.size === 0
      ? Number.POSITIVE_INFINITY
      : Math.min(...[...touching].map((color) => hueDistance(hues[index] ?? 0, hues[color] ?? 0)))

  const clear = candidates.filter((index) => gapToTouching(index) >= MIN_COMFORTABLE_HUE_GAP)
  return (
    clear.find((index) => !nearby.has(index)) ??
    clear[0] ??
    candidates.reduce((best, index) => (gapToTouching(index) > gapToTouching(best) ? index : best))
  )
}

/**
 * Colour for a new event, given the dated events around it.
 *
 * Events that overlap it, or run back to back with it, never get the same colour
 * and are kept far apart in hue. Events within a week avoid repeating a colour
 * while a free one exists, so one colour does not take over a busy stretch.
 * `seed` (for example kind, title and date) makes the pick repeatable.
 */
export function pickEventColor(
  target: DateRange,
  existing: readonly ColoredDateRange[],
  seed: string,
  hues: readonly number[] = CALENDAR_EVENT_HUES,
): number {
  if (hues.length === 0) return 0
  const touching = new Set<number>()
  const nearby = new Set<number>()
  for (const other of existing) {
    const color = sanitizeEventColor(other.color, hues.length)
    if (color === null) continue
    if (rangesWithin(target, other, 0)) touching.add(color)
    else if (rangesWithin(target, other, NEARBY_GAP_DAYS)) nearby.add(color)
  }
  return chooseColor(preferredEventColorIndex(seed, hues.length), touching, nearby, hues)
}

/**
 * Colours to display for the all-day events in view, by identity.
 *
 * An event shows its stored colour (or, for rows without one, a colour derived
 * from its identity). The only exception: when an event that started earlier and
 * touches it already shows that exact colour, the later one moves to the colour
 * furthest in hue from its touching neighbours. Birthdays are skipped; they keep
 * their own style.
 */
export function assignEventColors(
  spans: readonly CalendarAllDaySpan[],
  hues: readonly number[] = CALENDAR_EVENT_HUES,
): Map<string, number> {
  const assigned = new Map<string, number>()
  if (hues.length === 0) return assigned

  const spansByIdentity = new Map<string, CalendarAllDaySpan[]>()
  for (const span of spans) {
    if (span.occurrence.source === "birthday") continue
    const identity = scheduleColorIdentity(span.occurrence)
    const list = spansByIdentity.get(identity)
    if (list) list.push(span)
    else spansByIdentity.set(identity, [span])
  }

  const firstStart = (list: readonly CalendarAllDaySpan[]): string =>
    list.reduce((min, span) => (span.startDateStr < min ? span.startDateStr : min), "9999")
  const order = [...spansByIdentity.entries()].sort(([idA, a], [idB, b]) => {
    const byStart = firstStart(a).localeCompare(firstStart(b))
    return byStart !== 0 ? byStart : idA.localeCompare(idB)
  })

  for (const [identity, own] of order) {
    const stored = own
      .map((span) => sanitizeEventColor(span.occurrence.color, hues.length))
      .find((color) => color !== null)
    const preferred = stored ?? preferredEventColorIndex(identity, hues.length)

    const touching = new Set<number>()
    for (const [otherIdentity, color] of assigned) {
      const others = spansByIdentity.get(otherIdentity) ?? []
      if (own.some((span) => others.some((other) => rangesWithin(span, other, 0)))) {
        touching.add(color)
      }
    }

    assigned.set(
      identity,
      touching.has(preferred) ? chooseColor(preferred, touching, new Set(), hues) : preferred,
    )
  }

  return assigned
}

/** Hue for one occurrence: the colour assigned in view, else its stored or derived colour. */
export function eventHueFor(
  occ: ProjectedScheduleOccurrence,
  assigned: ReadonlyMap<string, number>,
  hues: readonly number[] = CALENDAR_EVENT_HUES,
): number | null {
  if (occ.source === "birthday" || hues.length === 0) return null
  const identity = scheduleColorIdentity(occ)
  const index =
    assigned.get(identity) ??
    sanitizeEventColor(occ.color, hues.length) ??
    preferredEventColorIndex(identity, hues.length)
  return hues[index] ?? null
}
