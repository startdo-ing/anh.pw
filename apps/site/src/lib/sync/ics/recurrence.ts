/**
 * Turns events into concrete occurrences inside a window. Pure.
 *
 * Recurrence runs on the event's own clock (09:00 stays 09:00 across a
 * daylight-saving change) and only then becomes instants. Rules without COUNT
 * jump straight to the window, so a daily event from 2010 costs the same as one
 * from last week.
 */
import {
  DAY_MS,
  daysInMonth,
  instantToWall,
  toInstant,
  wallFromParts,
  wallParts,
  wallToInstant,
} from "./time"
import type { IcsByDay, IcsEvent, IcsOccurrence, IcsRule, IcsTime } from "./types"

export interface ExpandWindow {
  /** Instants in ms; the window is `[from, to)`. */
  from: number
  to: number
}

export interface ExpandOptions {
  /** Shared by every event of one request; a fresh one when left out. */
  budget?: ExpandBudget
  /** Zone for all-day events and clock readings that name none. */
  defaultZone: string
  /** Occurrences kept per event and window (default 1 000). */
  maxPerEvent?: number
}

const MAX_PERIODS = 60_000
/** Wall and instant differ by at most 14 h, plus slack for week and month starts. */
const WALL_MARGIN_MS = 2 * DAY_MS

const dayOf = (wall: number) => Math.floor(wall / DAY_MS)
const weekdayOfDay = (day: number) => (((day + 4) % 7) + 7) % 7

function monthDayCandidates(
  year: number,
  month: number,
  rule: IcsRule,
  fallbackDay: number,
): number[] {
  const length = daysInMonth(year, month)
  const firstDay = dayOf(wallFromParts(year, month, 1))
  let days: number[] = []
  if (rule.byMonthDay.length > 0) {
    for (const value of rule.byMonthDay) {
      const day = value > 0 ? value : length + 1 + value
      if (day >= 1 && day <= length) days.push(day)
    }
    if (rule.byDay.length > 0) {
      const allowed = new Set(rule.byDay.map((entry) => entry.weekday))
      days = days.filter((day) => allowed.has(weekdayOfDay(firstDay + day - 1)))
    }
  } else if (rule.byDay.length > 0) {
    for (const entry of rule.byDay) days.push(...weekdaysInMonth(firstDay, length, entry))
  } else if (fallbackDay <= length) {
    days.push(fallbackDay)
  }
  return days.map((day) => firstDay + day - 1)
}

/** Days of the month (1-based) on which `entry` falls: every such weekday, or the nth one. */
function weekdaysInMonth(firstDay: number, length: number, entry: IcsByDay): number[] {
  const firstMatch = 1 + ((entry.weekday - weekdayOfDay(firstDay) + 7) % 7)
  const all: number[] = []
  for (let day = firstMatch; day <= length; day += 7) all.push(day)
  if (entry.ordinal === null) return all
  const index = entry.ordinal > 0 ? entry.ordinal - 1 : all.length + entry.ordinal
  const picked = all[index]
  return picked === undefined ? [] : [picked]
}

function applySetPos(days: number[], positions: readonly number[]): number[] {
  const sorted = [...new Set(days)].sort((a, b) => a - b)
  if (positions.length === 0) return sorted
  const picked = new Set<number>()
  for (const position of positions) {
    const value = sorted[position > 0 ? position - 1 : sorted.length + position]
    if (value !== undefined) picked.add(value)
  }
  return [...picked].sort((a, b) => a - b)
}

/**
 * Work left for one expansion, shared by all its events. A normal calendar uses
 * a tiny part of it; a hostile one runs out instead of holding up the server.
 */
export interface ExpandBudget {
  /** Steps left: one per period or day looked at, more for a time zone conversion. */
  steps: number
  /** Occurrences that may still be returned. */
  occurrences: number
  /** `performance.now()` value after which expansion stops, whatever is left. */
  deadline: number
}

/** A conversion through `Intl` costs about this many plain steps. */
const CONVERSION_STEPS = 25

export function createExpandBudget(deadline = performance.now() + 2_000): ExpandBudget {
  return { steps: 500_000, occurrences: 5_000, deadline }
}

/** Takes `steps` from the budget; false when it is used up. */
function spend(budget: ExpandBudget, steps: number): boolean {
  budget.steps -= steps
  if (budget.steps > 0 && performance.now() > budget.deadline) budget.steps = 0
  return budget.steps > 0 && budget.occurrences > 0
}

/** Repeated entries change nothing but cost time in every period. */
function withoutRepeats(rule: IcsRule): IcsRule {
  return {
    ...rule,
    byDay: [
      ...new Map(rule.byDay.map((entry) => [`${entry.ordinal}:${entry.weekday}`, entry])).values(),
    ],
    byMonth: [...new Set(rule.byMonth)],
    byMonthDay: [...new Set(rule.byMonthDay)],
    bySetPos: [...new Set(rule.bySetPos)],
  }
}

interface RuleRun {
  /** Wall values of the occurrences, ascending. */
  walls: number[]
}

/**
 * The rule's occurrences on the event's clock, from the start up to `untilWall`,
 * skipping (when the rule has no COUNT) everything that ends before `fromWall`.
 */
function runRule(
  startWall: number,
  rule: IcsRule,
  fromWall: number,
  untilWall: number,
  passesUntil: (wall: number) => boolean,
  limit: number,
  budget: ExpandBudget,
): RuleRun {
  const start = wallParts(startWall)
  const startDay = dayOf(startWall)
  const timeOfDay = startWall - startDay * DAY_MS
  const walls: number[] = []
  const monthFilter = rule.byMonth.length > 0 ? new Set(rule.byMonth) : null
  const fromDay = dayOf(fromWall)
  const untilDay = dayOf(untilWall)
  let produced = 0

  // The first period worth looking at. With COUNT every occurrence has to be counted from the start.
  let period = 0
  if (rule.count === null && fromDay > startDay) {
    if (rule.freq === "DAILY") period = Math.floor((fromDay - startDay) / rule.interval)
    else if (rule.freq === "WEEKLY")
      period = Math.floor((fromDay - startDay) / (7 * rule.interval)) - 1
    else {
      const from = wallParts(fromWall)
      const months = (from.year - start.year) * 12 + (from.month - start.month)
      period =
        rule.freq === "MONTHLY"
          ? Math.floor(months / rule.interval) - 1
          : Math.floor((from.year - start.year) / rule.interval) - 1
    }
    period = Math.max(0, period)
  }

  const weekStartDay = startDay - ((start.weekday - rule.weekStart + 7) % 7)
  const emit = (day: number): boolean => {
    const wall = day * DAY_MS + timeOfDay
    if (wall < startWall) return true
    if (!passesUntil(wall)) return false
    produced += 1
    if (wall + WALL_MARGIN_MS >= fromWall && wall <= untilWall) walls.push(wall)
    return !(rule.count !== null && produced >= rule.count) && walls.length < limit
  }

  // DTSTART is always the first occurrence, whether or not it matches the rule.
  let startEmitted = period > 0
  const periodSteps =
    1 + rule.byDay.length + rule.byMonth.length + rule.byMonthDay.length + rule.bySetPos.length
  for (let step = 0; step < MAX_PERIODS && spend(budget, periodSteps); step += 1, period += 1) {
    let days: number[] = []
    let periodFirstDay: number

    if (rule.freq === "DAILY") {
      periodFirstDay = startDay + period * rule.interval
      const weekday = weekdayOfDay(periodFirstDay)
      const parts = wallParts(periodFirstDay * DAY_MS)
      const dayMatches =
        (rule.byDay.length === 0 || rule.byDay.some((entry) => entry.weekday === weekday)) &&
        (rule.byMonthDay.length === 0 ||
          rule.byMonthDay.some(
            (value) =>
              (value > 0 ? value : daysInMonth(parts.year, parts.month) + 1 + value) === parts.day,
          ))
      if (dayMatches) days = [periodFirstDay]
    } else if (rule.freq === "WEEKLY") {
      periodFirstDay = weekStartDay + period * rule.interval * 7
      const weekdays =
        rule.byDay.length > 0 ? rule.byDay.map((entry) => entry.weekday) : [start.weekday]
      days = weekdays.map((weekday) => periodFirstDay + ((weekday - rule.weekStart + 7) % 7))
      days = applySetPos(days, [])
    } else if (rule.freq === "MONTHLY") {
      const index = start.year * 12 + (start.month - 1) + period * rule.interval
      const year = Math.floor(index / 12)
      const month = (index % 12) + 1
      periodFirstDay = dayOf(wallFromParts(year, month, 1))
      days = applySetPos(monthDayCandidates(year, month, rule, start.day), rule.bySetPos)
    } else {
      const year = start.year + period * rule.interval
      periodFirstDay = dayOf(wallFromParts(year, 1, 1))
      if (rule.byMonth.length === 0 && rule.byDay.length > 0 && rule.byMonthDay.length === 0) {
        // "The 20th Monday of the year", or every Monday of the year.
        const yearLength = dayOf(wallFromParts(year + 1, 1, 1)) - periodFirstDay
        for (const entry of rule.byDay) {
          for (const day of weekdaysInMonth(periodFirstDay, yearLength, entry)) {
            days.push(periodFirstDay + day - 1)
          }
        }
      } else {
        const months = rule.byMonth.length > 0 ? rule.byMonth : [start.month]
        for (const month of months) {
          days.push(...monthDayCandidates(year, month, rule, start.day))
        }
      }
      days = applySetPos(days, rule.bySetPos)
    }

    if (periodFirstDay > untilDay + 1) break

    if (monthFilter && rule.freq !== "YEARLY") {
      days = days.filter((day) => monthFilter.has(wallParts(day * DAY_MS).month))
    }

    budget.steps -= days.length
    let keepGoing = true
    for (const day of days) {
      if (!startEmitted && day * DAY_MS + timeOfDay > startWall) {
        startEmitted = true
        keepGoing = emit(startDay)
        if (!keepGoing) break
      }
      if (day === startDay) {
        if (startEmitted) continue
        startEmitted = true
      }
      keepGoing = emit(day)
      if (!keepGoing) break
    }
    if (!keepGoing) break
  }

  if (!startEmitted && walls.length < limit && passesUntil(startWall)) {
    if (startWall + WALL_MARGIN_MS >= fromWall && startWall <= untilWall) walls.push(startWall)
  }
  return { walls: [...new Set(walls)].sort((a, b) => a - b) }
}

/** The zone an event's clock runs in; all-day and floating events use the viewer's. */
function eventZone(event: IcsEvent, defaultZone: string): string {
  if (event.start.kind === "utc") return "UTC"
  if (event.start.kind === "zoned" && event.start.tz) return event.start.tz
  return defaultZone
}

/**
 * The identity of one instance, as RECURRENCE-ID and EXDATE refer to it: the
 * instant for timed events, the day for all-day ones.
 */
export function instanceKey(
  time: IcsTime,
  event: Pick<IcsEvent, "allDay">,
  defaultZone: string,
): number {
  if (event.allDay || time.kind === "date") return dayOf(time.wall) * DAY_MS
  return toInstant(time, defaultZone)
}

function occurrenceAt(event: IcsEvent, wallStart: number, zone: string): IcsOccurrence {
  const start = event.start.kind === "utc" ? wallStart : wallToInstant(wallStart, zone)
  const wallEnd = wallStart + event.durationMs
  const end = event.start.kind === "utc" ? wallEnd : wallToInstant(wallEnd, zone)
  return { event, start, end: Math.max(end, start), allDay: event.allDay, wallStart }
}

/** Every occurrence of one event (ignoring overrides) that touches the window. */
export function expandEvent(
  event: IcsEvent,
  window: ExpandWindow,
  options: ExpandOptions,
): IcsOccurrence[] {
  if (!(window.to > window.from)) return []
  const zone = eventZone(event, options.defaultZone)
  const limit = Math.max(1, options.maxPerEvent ?? 1_000)
  const startWall = event.start.wall
  const budget = options.budget ?? createExpandBudget()
  const convert = event.start.kind === "utc" ? 1 : CONVERSION_STEPS

  let walls: number[] = [startWall]
  if (event.rule) {
    const rule = withoutRepeats(event.rule)
    const fromWall = instantToWall(window.from, zone) - event.durationMs - WALL_MARGIN_MS
    const untilWall = instantToWall(window.to, zone) + WALL_MARGIN_MS
    const until = rule.until
    // Brought onto the event's clock once, so checking an occurrence is a comparison.
    const lastWall = !until
      ? Number.POSITIVE_INFINITY
      : until.kind === "utc" && event.start.kind !== "utc"
        ? instantToWall(until.wall, zone)
        : until.wall
    const passesUntil = (wall: number): boolean => {
      if (!until) return true
      if (until.kind === "date") return dayOf(wall) <= dayOf(until.wall)
      if (event.allDay) return dayOf(wall) <= dayOf(until.wall)
      return wall <= lastWall
    }
    walls = runRule(startWall, rule, fromWall, untilWall, passesUntil, limit * 2, budget).walls
  }
  const known = new Set(walls)
  for (const extra of event.rdates) {
    if (!spend(budget, extra.kind === event.start.kind ? 1 : CONVERSION_STEPS)) return []
    // An extra date is written on its own clock: bring it onto the event's.
    const wall =
      event.allDay || extra.kind === "date" || extra.kind === event.start.kind
        ? extra.wall
        : instantToWall(toInstant(extra, options.defaultZone), zone)
    if (known.has(wall)) continue
    known.add(wall)
    walls.push(wall)
  }

  const excludedInstants = new Set<number>()
  const excludedDays = new Set<number>()
  for (const excluded of event.exdates) {
    // Out of budget before the exclusions are known: leave the event out rather than show a cancelled date.
    if (!spend(budget, excluded.kind === "utc" ? 1 : CONVERSION_STEPS)) return []
    if (event.allDay || excluded.kind === "date") excludedDays.add(dayOf(excluded.wall))
    else excludedInstants.add(toInstant(excluded, options.defaultZone))
  }

  const out: IcsOccurrence[] = []
  for (const wall of walls.sort((a, b) => a - b)) {
    if (excludedDays.has(dayOf(wall))) continue
    // Clearly outside the window: no need to convert it.
    if (wall - 2 * WALL_MARGIN_MS > window.to) break
    if (wall + event.durationMs + 2 * WALL_MARGIN_MS < window.from) continue
    if (!spend(budget, convert)) break
    const occurrence = occurrenceAt(event, wall, zone)
    if (excludedInstants.has(occurrence.start)) continue
    const end = occurrence.end > occurrence.start ? occurrence.end : occurrence.start + 1
    if (occurrence.start >= window.to || end <= window.from) continue
    out.push(occurrence)
    budget.occurrences -= 1
    if (out.length >= limit) break
  }
  return out
}

/**
 * Occurrences of a whole calendar inside the window: recurring events expanded,
 * overridden instances replaced by their override, cancelled ones left out.
 */
export function expandCalendar(
  events: readonly IcsEvent[],
  window: ExpandWindow,
  given: ExpandOptions,
): IcsOccurrence[] {
  const options = { ...given, budget: given.budget ?? createExpandBudget() }
  const overridesByUid = new Map<string, IcsEvent[]>()
  for (const event of events) {
    if (!event.recurrenceId) continue
    const list = overridesByUid.get(event.uid)
    if (list) list.push(event)
    else overridesByUid.set(event.uid, [event])
  }

  const out: IcsOccurrence[] = []
  for (const event of events) {
    if (event.recurrenceId) {
      // The override stands for one instance, at its own (possibly moved) time.
      if (event.status !== "cancelled") out.push(...expandEvent(event, window, options))
      continue
    }
    if (event.status === "cancelled") continue
    const overrides = overridesByUid.get(event.uid)
    const replaced = new Set<number>()
    if (!spend(options.budget, 1 + (overrides?.length ?? 0) * CONVERSION_STEPS)) break
    for (const override of overrides ?? []) {
      if (override.recurrenceId) {
        replaced.add(instanceKey(override.recurrenceId, event, options.defaultZone))
      }
    }
    for (const occurrence of expandEvent(event, window, options)) {
      const key = event.allDay ? dayOf(occurrence.wallStart) * DAY_MS : occurrence.start
      if (!replaced.has(key)) out.push(occurrence)
    }
  }

  return out.sort(
    (a, b) =>
      a.start - b.start ||
      Number(b.allDay) - Number(a.allDay) ||
      a.event.summary.localeCompare(b.event.summary),
  )
}
