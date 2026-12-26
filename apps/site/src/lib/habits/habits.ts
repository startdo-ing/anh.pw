/**
 * Shape and validation of habits. Pure: shared by the server model, the API
 * and the browser.
 */
import { CALENDAR_EVENT_HUES } from "../notes/calendarLayout"
import { shiftDateKey } from "../notes/zonedTime"
import {
  buildHabitGrid,
  completionRate,
  HABIT_CADENCES,
  type HabitCadence,
  type HabitCheckins,
  type HabitGridWeek,
  type HabitRate,
  type HabitSchedule,
  type HabitStreak,
  isDayComplete,
  isDueOn,
  weekProgress,
} from "./streaks"

/** Built-in icons, drawn as inline SVG by `HabitIcon.svelte`. "" is the default mark. */
export const HABIT_ICONS = [
  "",
  "run",
  "strength",
  "walk",
  "water",
  "sleep",
  "mind",
  "read",
  "write",
  "code",
  "music",
  "food",
  "heart",
  "leaf",
  "home",
  "language",
] as const
export type HabitIconKey = (typeof HABIT_ICONS)[number]

/** Colours come from the calendar's palette, so a habit and its events can match. */
export const HABIT_COLOR_COUNT = CALENDAR_EVENT_HUES.length

export const HABIT_NAME_MAX = 80
export const HABIT_DAILY_TARGET_MAX = 20
export const HABIT_MAX_ACTIVE = 60
/** How far back a check-in can be added or changed. */
export const HABIT_BACKFILL_DAYS = 7
/** Days of check-ins sent to the browser: enough for a 52-week grid. */
export const HABIT_HISTORY_DAYS = 53 * 7

export const HABIT_RANGES = ["12", "26", "52"] as const
export type HabitRange = (typeof HABIT_RANGES)[number]
export const DEFAULT_HABIT_RANGE: HabitRange = "12"

export function parseHabitRange(raw: string | null | undefined): HabitRange {
  return (HABIT_RANGES as readonly string[]).includes(raw ?? "")
    ? (raw as HabitRange)
    : DEFAULT_HABIT_RANGE
}

export interface HabitInput {
  name: string
  icon: HabitIconKey
  color: number | null
  cadence: HabitCadence
  weekdays: number[]
  weeklyTarget: number
  dailyTarget: number
  goalId: string | null
}

export interface HabitDto extends HabitInput {
  id: string
  /** Title of the linked rhythm goal, when there is one. */
  goalTitle: string | null
  startDateKey: string
  archived: boolean
  archivedDateKey: string | null
  createdAt: string
}

/** A habit with what the views need to draw it. */
export interface HabitSummary extends HabitDto {
  /** Check-in counts of the last `HABIT_HISTORY_DAYS` days, by date key. */
  checkins: Record<string, number>
  /** Computed over the whole history, as of today (or the archive day). */
  streak: HabitStreak
  today: HabitDayState
}

export interface HabitDayState {
  count: number
  target: number
  done: boolean
  /** False on a rest day, and for a weekly habit whose week is already complete. */
  due: boolean
  /** Progress through this ISO week. */
  weekDone: number
  weekTarget: number
}

/** One habit on one day: what the brief and the Quick board list. */
export interface HabitDayItem extends HabitDayState {
  id: string
  name: string
  icon: HabitIconKey
  color: number | null
  cadence: HabitCadence
  dailyTarget: number
  streak: HabitStreak
}

export type HabitInputError = "name" | "weekdays" | "goal"

export type HabitInputResult =
  | { ok: true; value: HabitInput }
  | { ok: false; code: HabitInputError }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/

export function isHabitUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value)
}

export function isHabitIcon(value: unknown): value is HabitIconKey {
  return typeof value === "string" && (HABIT_ICONS as readonly string[]).includes(value)
}

export function isHabitCadence(value: unknown): value is HabitCadence {
  return typeof value === "string" && (HABIT_CADENCES as readonly string[]).includes(value)
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return fallback
  return Math.min(max, Math.max(min, Math.round(raw)))
}

export function sanitizeWeekdays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return []
  const days = new Set<number>()
  for (const value of raw) {
    if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 7) {
      days.add(value)
    }
  }
  return [...days].sort((a, b) => a - b)
}

/** Validates and caps a habit from the form or the API. */
export function sanitizeHabitInput(raw: unknown): HabitInputResult {
  const source =
    raw !== null && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {}
  const name =
    typeof source.name === "string"
      ? source.name.replace(/\s+/g, " ").trim().slice(0, HABIT_NAME_MAX)
      : ""
  if (!name) return { ok: false, code: "name" }

  const cadence = isHabitCadence(source.cadence) ? source.cadence : "daily"
  const weekdays = cadence === "weekdays" ? sanitizeWeekdays(source.weekdays) : []
  if (cadence === "weekdays" && weekdays.length === 0) return { ok: false, code: "weekdays" }

  const goalGiven = source.goalId !== null && source.goalId !== undefined && source.goalId !== ""
  if (goalGiven && !isHabitUuid(source.goalId)) return { ok: false, code: "goal" }

  const color =
    typeof source.color === "number" &&
    Number.isInteger(source.color) &&
    source.color >= 0 &&
    source.color < HABIT_COLOR_COUNT
      ? source.color
      : null

  return {
    ok: true,
    value: {
      name,
      icon: isHabitIcon(source.icon) ? source.icon : "",
      color,
      cadence,
      weekdays,
      weeklyTarget: clampInt(source.weeklyTarget, 1, 7, 3),
      dailyTarget: clampInt(source.dailyTarget, 1, HABIT_DAILY_TARGET_MAX, 1),
      goalId: goalGiven ? (source.goalId as string).toLowerCase() : null,
    },
  }
}

export type CheckinInputResult =
  | { ok: true; dateKey: string; count: number }
  | { ok: false; code: "invalid" | "out_of_range" }

/**
 * A check-in may be set for today and the `HABIT_BACKFILL_DAYS` days before
 * it, never for the future. `count` 0 removes it.
 */
export function sanitizeCheckinInput(raw: unknown, todayKey: string): CheckinInputResult {
  const source =
    raw !== null && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {}
  const dateKey = typeof source.dateKey === "string" ? source.dateKey.trim() : ""
  const count = source.count
  if (!DATE_ONLY_RE.test(dateKey) || Number.isNaN(Date.parse(`${dateKey}T00:00:00Z`))) {
    return { ok: false, code: "invalid" }
  }
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > 99) {
    return { ok: false, code: "invalid" }
  }
  if (dateKey > todayKey || dateKey < shiftDateKey(todayKey, -HABIT_BACKFILL_DAYS)) {
    return { ok: false, code: "out_of_range" }
  }
  return { ok: true, dateKey, count }
}

/**
 * What one tap does to a day's count: one more until the target is reached,
 * then back to zero (the undo).
 */
export function nextCheckinCount(count: number, target: number): number {
  const goal = Math.max(1, Math.trunc(target) || 1)
  return count >= goal ? 0 : Math.max(0, Math.trunc(count)) + 1
}

export function habitSchedule(
  habit: Pick<
    HabitDto,
    "cadence" | "weekdays" | "weeklyTarget" | "dailyTarget" | "startDateKey" | "archivedDateKey"
  >,
): HabitSchedule {
  return {
    cadence: habit.cadence,
    weekdays: habit.weekdays,
    weeklyTarget: habit.weeklyTarget,
    dailyTarget: habit.dailyTarget,
    startDateKey: habit.startDateKey,
    endDateKey: habit.archivedDateKey,
  }
}

export function checkinMap(checkins: Record<string, number>): HabitCheckins {
  return new Map(Object.entries(checkins))
}

/** The palette hue of a habit: its own colour, or one derived from its name. */
export function habitHue(habit: Pick<HabitDto, "color" | "name">): number {
  if (habit.color !== null && habit.color >= 0 && habit.color < HABIT_COLOR_COUNT) {
    return CALENDAR_EVENT_HUES[habit.color]
  }
  let hash = 2166136261
  for (let index = 0; index < habit.name.length; index += 1) {
    hash ^= habit.name.charCodeAt(index)
    hash = Math.imul(hash, 16777619) >>> 0
  }
  return CALENDAR_EVENT_HUES[hash % HABIT_COLOR_COUNT]
}

/** Grid and completion rate of one habit over the last `weeks` weeks. */
export function habitRangeView(
  habit: HabitSummary,
  todayKey: string,
  weeks: number,
): { grid: HabitGridWeek[]; rate: HabitRate } {
  const schedule = habitSchedule(habit)
  const checkins = checkinMap(habit.checkins)
  const grid = buildHabitGrid(schedule, checkins, todayKey, weeks)
  const rate = completionRate(schedule, checkins, grid[0].startKey, todayKey, {
    openDayKey: todayKey,
  })
  return { grid, rate }
}

/** The last `HABIT_BACKFILL_DAYS` days and today, oldest first. */
export function backfillDays(todayKey: string): string[] {
  return Array.from({ length: HABIT_BACKFILL_DAYS + 1 }, (_, index) =>
    shiftDateKey(todayKey, index - HABIT_BACKFILL_DAYS),
  )
}

/** The one-day view of a habit, from its full summary (after a check-in). */
/** A habit on one day, from its check-ins. */
export function habitDayState(
  habit: HabitDto,
  checkins: HabitCheckins,
  dateKey: string,
): HabitDayState {
  const schedule = habitSchedule(habit)
  const dayCount = checkins.get(dateKey) ?? 0
  const week = weekProgress(schedule, checkins, dateKey)
  return {
    count: dayCount,
    target: habit.dailyTarget,
    done: isDayComplete(schedule, dayCount),
    due: !habit.archived && isDueOn(schedule, checkins, dateKey),
    weekDone: week.done,
    weekTarget: week.target,
  }
}

export function dayItemFromSummary(habit: HabitSummary): HabitDayItem {
  return {
    id: habit.id,
    name: habit.name,
    icon: habit.icon,
    color: habit.color,
    cadence: habit.cadence,
    dailyTarget: habit.dailyTarget,
    streak: habit.streak,
    ...habit.today,
  }
}
