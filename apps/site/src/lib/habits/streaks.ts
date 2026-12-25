/**
 * Streaks, completion rate and the week grid of a habit. Pure: no clock, no
 * database, safe in the browser. Every date is a `YYYY-MM-DD` key in the notes
 * timezone, and weeks are ISO weeks (Monday to Sunday).
 *
 * Rules, per cadence:
 * - `daily`: every day counts. Streak in days.
 * - `weekdays`: only the chosen ISO weekdays count; the other days are rest
 *   days that neither extend nor break a streak. Streak in scheduled days.
 * - `weekly`: any `weeklyTarget` days inside one ISO week. Streak in weeks.
 *
 * A day is complete when its check-in count reaches `dailyTarget`. The last
 * day (or week) of the window is still open, so it never counts as a miss.
 */
import { isoWeekdayOfDateKey, isoWeekKey, shiftDateKey } from "../notes/zonedTime"

export const HABIT_CADENCES = ["daily", "weekdays", "weekly"] as const
export type HabitCadence = (typeof HABIT_CADENCES)[number]

export interface HabitSchedule {
  cadence: HabitCadence
  /** ISO weekdays (1 = Monday … 7 = Sunday) for the `weekdays` cadence. */
  weekdays: readonly number[]
  /** Days per ISO week for the `weekly` cadence, 1…7. */
  weeklyTarget: number
  /** Check-ins a day needs to count as complete, 1 or more. */
  dailyTarget: number
  /** First day the habit counts. */
  startDateKey: string
  /** Last day the habit counts (the day it was archived), if any. */
  endDateKey?: string | null
}

/** Check-in count per date key. */
export type HabitCheckins = ReadonlyMap<string, number>

export type StreakUnit = "day" | "week"

export interface HabitStreak {
  current: number
  best: number
  unit: StreakUnit
}

export interface HabitRate {
  done: number
  expected: number
  /** 0…1, or `null` when nothing was expected in the range. */
  rate: number | null
}

export type HabitCellState =
  /** Complete. */
  | "done"
  /** Some check-ins, below the day's target. */
  | "partial"
  /** A scheduled day in the past with no check-in. */
  | "missed"
  /** A day the habit does not ask for. */
  | "rest"
  /** A past day of a weekly habit without a check-in: not a miss on its own. */
  | "idle"
  /** Today, not complete yet. */
  | "open"
  | "future"
  /** Before the habit started, or after it was archived. */
  | "outside"

export interface HabitGridCell {
  dateKey: string
  count: number
  state: HabitCellState
}

export interface HabitGridWeek {
  /** ISO week key, e.g. "2026-W52". */
  weekKey: string
  /** Monday of the week. */
  startKey: string
  days: HabitGridCell[]
  /** Complete days in the week. */
  doneDays: number
  /** Complete days the week asks for. */
  target: number
}

const MAX_WALK_DAYS = 366 * 30

export function mondayOfDateKey(dateKey: string): string {
  return shiftDateKey(dateKey, 1 - isoWeekdayOfDateKey(dateKey))
}

function minKey(a: string, b: string): string {
  return a <= b ? a : b
}

function maxKey(a: string, b: string): string {
  return a >= b ? a : b
}

function dailyTargetOf(schedule: HabitSchedule): number {
  return Math.max(1, Math.trunc(schedule.dailyTarget) || 1)
}

function weeklyTargetOf(schedule: HabitSchedule): number {
  return Math.min(7, Math.max(1, Math.trunc(schedule.weeklyTarget) || 1))
}

/** The weekdays a `weekdays` habit asks for; an empty choice means every day. */
function chosenWeekdays(schedule: HabitSchedule): ReadonlySet<number> {
  const days = schedule.weekdays.filter((day) => Number.isInteger(day) && day >= 1 && day <= 7)
  return new Set(days.length > 0 ? days : [1, 2, 3, 4, 5, 6, 7])
}

export function isDayComplete(schedule: HabitSchedule, count: number | undefined): boolean {
  return (count ?? 0) >= dailyTargetOf(schedule)
}

/**
 * The first day that counts: the start date, or an earlier day that was
 * backfilled as complete.
 */
export function effectiveStartKey(schedule: HabitSchedule, checkins: HabitCheckins): string {
  let start = schedule.startDateKey
  for (const [dateKey, count] of checkins) {
    if (dateKey < start && isDayComplete(schedule, count)) start = dateKey
  }
  return start
}

/** True when the cadence asks for this weekday (ignores start and end dates). */
export function isScheduledWeekday(schedule: HabitSchedule, dateKey: string): boolean {
  if (schedule.cadence !== "weekdays") return true
  return chosenWeekdays(schedule).has(isoWeekdayOfDateKey(dateKey))
}

/** Complete days a full ISO week asks for. */
export function weekTargetOf(schedule: HabitSchedule): number {
  if (schedule.cadence === "weekly") return weeklyTargetOf(schedule)
  if (schedule.cadence === "weekdays") return chosenWeekdays(schedule).size
  return 7
}

function lastCountedKey(schedule: HabitSchedule, todayKey: string): string {
  return schedule.endDateKey ? minKey(schedule.endDateKey, todayKey) : todayKey
}

/** Complete days of the ISO week that holds `dateKey`, inside [fromKey, toKey]. */
function doneDaysInWeek(
  schedule: HabitSchedule,
  checkins: HabitCheckins,
  mondayKey: string,
  fromKey: string,
  toKey: string,
): number {
  let done = 0
  for (let offset = 0; offset < 7; offset += 1) {
    const dateKey = shiftDateKey(mondayKey, offset)
    if (dateKey < fromKey || dateKey > toKey) continue
    if (isDayComplete(schedule, checkins.get(dateKey))) done += 1
  }
  return done
}

/** How far the habit is through the ISO week of `dateKey`. */
export function weekProgress(
  schedule: HabitSchedule,
  checkins: HabitCheckins,
  dateKey: string,
): { done: number; target: number } {
  const monday = mondayOfDateKey(dateKey)
  let done = 0
  for (let offset = 0; offset < 7; offset += 1) {
    const key = shiftDateKey(monday, offset)
    if (!isScheduledWeekday(schedule, key)) continue
    if (isDayComplete(schedule, checkins.get(key))) done += 1
  }
  return { done, target: weekTargetOf(schedule) }
}

/**
 * Current and best streak as of `todayKey`.
 *
 * Day cadences walk the scheduled days; the weekly cadence walks ISO weeks.
 * An archived habit is frozen at the day it was archived.
 */
export function computeStreak(
  schedule: HabitSchedule,
  checkins: HabitCheckins,
  todayKey: string,
): HabitStreak {
  const unit: StreakUnit = schedule.cadence === "weekly" ? "week" : "day"
  const first = effectiveStartKey(schedule, checkins)
  const last = lastCountedKey(schedule, todayKey)
  if (first > last) return { current: 0, best: 0, unit }

  let run = 0
  let best = 0

  if (unit === "week") {
    const target = weeklyTargetOf(schedule)
    const lastMonday = mondayOfDateKey(last)
    let monday = mondayOfDateKey(first)
    for (let guard = 0; monday <= lastMonday && guard < MAX_WALK_DAYS / 7; guard += 1) {
      const done = doneDaysInWeek(schedule, checkins, monday, first, last)
      if (done >= target) {
        run += 1
        best = Math.max(best, run)
      } else if (monday !== lastMonday) {
        run = 0
      }
      monday = shiftDateKey(monday, 7)
    }
    return { current: run, best, unit }
  }

  let dateKey = first
  for (let guard = 0; dateKey <= last && guard < MAX_WALK_DAYS; guard += 1) {
    if (isScheduledWeekday(schedule, dateKey)) {
      if (isDayComplete(schedule, checkins.get(dateKey))) {
        run += 1
        best = Math.max(best, run)
      } else if (dateKey !== last) {
        run = 0
      }
    }
    dateKey = shiftDateKey(dateKey, 1)
  }
  return { current: run, best, unit }
}

/**
 * Share of the expected check-ins that were made in [fromKey, toKey], clamped
 * to the habit's own life. `openDayKey` (normally today) only counts once it is
 * complete, so the rate does not dip every morning.
 */
export function completionRate(
  schedule: HabitSchedule,
  checkins: HabitCheckins,
  fromKey: string,
  toKey: string,
  options: { openDayKey?: string } = {},
): HabitRate {
  const from = maxKey(fromKey, effectiveStartKey(schedule, checkins))
  const to = schedule.endDateKey ? minKey(toKey, schedule.endDateKey) : toKey
  if (from > to) return { done: 0, expected: 0, rate: null }

  let done = 0
  let expected = 0

  if (schedule.cadence === "weekly") {
    const target = weeklyTargetOf(schedule)
    const lastMonday = mondayOfDateKey(to)
    let monday = mondayOfDateKey(from)
    for (let guard = 0; monday <= lastMonday && guard < MAX_WALK_DAYS / 7; guard += 1) {
      const weekFrom = maxKey(monday, from)
      const weekTo = minKey(shiftDateKey(monday, 6), to)
      let days = 0
      let complete = 0
      for (let key = weekFrom; key <= weekTo; key = shiftDateKey(key, 1)) {
        const isComplete = isDayComplete(schedule, checkins.get(key))
        if (key === options.openDayKey && !isComplete) continue
        days += 1
        if (isComplete) complete += 1
      }
      const weekExpected = Math.min(target, days)
      expected += weekExpected
      done += Math.min(complete, weekExpected)
      monday = shiftDateKey(monday, 7)
    }
  } else {
    let key = from
    for (let guard = 0; key <= to && guard < MAX_WALK_DAYS; guard += 1) {
      if (isScheduledWeekday(schedule, key)) {
        const isComplete = isDayComplete(schedule, checkins.get(key))
        if (isComplete || key !== options.openDayKey) {
          expected += 1
          if (isComplete) done += 1
        }
      }
      key = shiftDateKey(key, 1)
    }
  }

  return { done, expected, rate: expected > 0 ? done / expected : null }
}

function cellState(
  schedule: HabitSchedule,
  dateKey: string,
  count: number,
  bounds: { first: string; last: string; todayKey: string },
): HabitCellState {
  if (dateKey > bounds.todayKey) return "future"
  if (dateKey < bounds.first || dateKey > bounds.last) return "outside"
  if (isDayComplete(schedule, count)) return "done"
  if (count > 0) return "partial"
  if (!isScheduledWeekday(schedule, dateKey)) return "rest"
  if (dateKey === bounds.todayKey) return "open"
  return schedule.cadence === "weekly" ? "idle" : "missed"
}

/** The last `weeks` ISO weeks, oldest first, ending with the week of `todayKey`. */
export function buildHabitGrid(
  schedule: HabitSchedule,
  checkins: HabitCheckins,
  todayKey: string,
  weeks = 12,
): HabitGridWeek[] {
  const total = Math.min(53, Math.max(1, Math.trunc(weeks)))
  const bounds = {
    first: effectiveStartKey(schedule, checkins),
    last: lastCountedKey(schedule, todayKey),
    todayKey,
  }
  const thisMonday = mondayOfDateKey(todayKey)
  const target = weekTargetOf(schedule)
  const out: HabitGridWeek[] = []
  for (let index = total - 1; index >= 0; index -= 1) {
    const startKey = shiftDateKey(thisMonday, -7 * index)
    const days: HabitGridCell[] = []
    let doneDays = 0
    for (let offset = 0; offset < 7; offset += 1) {
      const dateKey = shiftDateKey(startKey, offset)
      const count = checkins.get(dateKey) ?? 0
      const state = cellState(schedule, dateKey, count, bounds)
      if (state === "done") doneDays += 1
      days.push({ dateKey, count, state })
    }
    out.push({ weekKey: isoWeekKey(startKey), startKey, days, doneDays, target })
  }
  return out
}

/**
 * Whether a habit still asks for something on `dateKey`: a rest day does not,
 * and neither does a weekly habit whose week is already complete.
 */
export function isDueOn(
  schedule: HabitSchedule,
  checkins: HabitCheckins,
  dateKey: string,
): boolean {
  if (dateKey < effectiveStartKey(schedule, checkins)) return false
  if (schedule.endDateKey && dateKey > schedule.endDateKey) return false
  if (schedule.cadence === "weekdays") return isScheduledWeekday(schedule, dateKey)
  if (schedule.cadence === "weekly") {
    if (isDayComplete(schedule, checkins.get(dateKey))) return true
    const { done, target } = weekProgress(schedule, checkins, dateKey)
    return done < target
  }
  return true
}
