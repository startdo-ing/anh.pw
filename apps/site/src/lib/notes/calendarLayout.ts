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
    return a.occurrence.title.localeCompare(b.occurrence.title)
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
      return { span, startCol, endCol, visibleStart, visibleEnd }
    })
    .filter((item) => item.startCol >= 0 && item.endCol >= 0)
    .sort((a, b) => {
      if (a.startCol !== b.startCol) return a.startCol - b.startCol
      const aSpan = a.endCol - a.startCol
      const bSpan = b.endCol - b.startCol
      if (aSpan !== bSpan) return bSpan - aSpan
      return a.span.occurrence.title.localeCompare(b.span.occurrence.title)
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
      continuesLeft: item.span.startDateStr < weekStart,
      continuesRight: item.span.endDateStr > weekEnd,
    })
  }

  return {
    bars,
    laneCount: bars.reduce((max, bar) => Math.max(max, bar.lane + 1), 0),
    overflowByDate,
  }
}

export function chunkCalendarWeeks<T>(cells: readonly T[]): T[][] {
  const weeks: T[][] = []
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7) as T[])
  }
  return weeks
}
