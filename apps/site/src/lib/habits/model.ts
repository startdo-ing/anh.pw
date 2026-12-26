/**
 * Habits in the database. Server only. Streak maths lives in `./streaks`.
 */
import { db } from "@anh-pw/db"
import { goals, habitCheckins, habits } from "@anh-pw/db/schema"
import { and, asc, count, eq, inArray, isNull } from "drizzle-orm"
import { todayKeyInNotesZone } from "../notes/pulse"
import { shiftDateKey } from "../notes/zonedTime"
import {
  HABIT_HISTORY_DAYS,
  HABIT_MAX_ACTIVE,
  type HabitDayItem,
  type HabitDayState,
  type HabitDto,
  type HabitInput,
  type HabitSummary,
  habitSchedule,
  isHabitIcon,
  isHabitUuid,
  sanitizeWeekdays,
} from "./habits"
import { computeStreak, type HabitCheckins, isDayComplete, isDueOn, weekProgress } from "./streaks"

type HabitRow = typeof habits.$inferSelect

export type HabitWriteError = "not_found" | "archived" | "goal" | "limit"

export type HabitWriteResult =
  | { ok: true; habit: HabitSummary }
  | { ok: false; code: HabitWriteError }

function toDto(row: HabitRow, goalTitles: ReadonlyMap<string, string>): HabitDto {
  return {
    id: row.id,
    name: row.name,
    icon: isHabitIcon(row.icon) ? row.icon : "",
    color: row.color,
    cadence: row.cadence,
    weekdays: sanitizeWeekdays(row.weekdays),
    weeklyTarget: row.weeklyTarget,
    dailyTarget: row.dailyTarget,
    goalId: row.goalId,
    goalTitle: row.goalId ? (goalTitles.get(row.goalId) ?? null) : null,
    startDateKey: row.startDateStr,
    archived: row.archivedAt !== null,
    archivedDateKey: row.archivedDateStr,
    createdAt: row.createdAt.toISOString(),
  }
}

function dayState(habit: HabitDto, checkins: HabitCheckins, dateKey: string): HabitDayState {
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

async function loadGoalTitles(rows: readonly HabitRow[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.map((row) => row.goalId).filter((id): id is string => Boolean(id)))]
  if (ids.length === 0) return new Map()
  const found = await db
    .select({ id: goals.id, title: goals.title })
    .from(goals)
    .where(inArray(goals.id, ids))
  return new Map(found.map((goal) => [goal.id, goal.title]))
}

async function loadCheckins(ids: readonly string[]): Promise<Map<string, Map<string, number>>> {
  const byHabit = new Map<string, Map<string, number>>()
  if (ids.length === 0) return byHabit
  const rows = await db
    .select({
      habitId: habitCheckins.habitId,
      dateStr: habitCheckins.dateStr,
      count: habitCheckins.count,
    })
    .from(habitCheckins)
    .where(inArray(habitCheckins.habitId, [...ids]))
  for (const row of rows) {
    const map = byHabit.get(row.habitId) ?? new Map<string, number>()
    map.set(row.dateStr, row.count)
    byHabit.set(row.habitId, map)
  }
  return byHabit
}

async function summarise(rows: readonly HabitRow[], todayKey: string): Promise<HabitSummary[]> {
  if (rows.length === 0) return []
  const [goalTitles, checkinsByHabit] = await Promise.all([
    loadGoalTitles(rows),
    loadCheckins(rows.map((row) => row.id)),
  ])
  const historyFrom = shiftDateKey(todayKey, -HABIT_HISTORY_DAYS)
  return rows.map((row) => {
    const dto = toDto(row, goalTitles)
    const all = checkinsByHabit.get(row.id) ?? new Map<string, number>()
    const recent: Record<string, number> = {}
    for (const [dateKey, value] of all) {
      if (dateKey >= historyFrom && dateKey <= todayKey) recent[dateKey] = value
    }
    return {
      ...dto,
      checkins: recent,
      streak: computeStreak(habitSchedule(dto), all, todayKey),
      today: dayState(dto, all, todayKey),
    }
  })
}

/** Active habits in their saved order, then archived ones when asked for. */
export async function listHabitSummaries(
  options: { includeArchived?: boolean; todayKey?: string } = {},
): Promise<HabitSummary[]> {
  const todayKey = options.todayKey ?? todayKeyInNotesZone()
  const rows = await db
    .select()
    .from(habits)
    .where(options.includeArchived ? undefined : isNull(habits.archivedAt))
    .orderBy(asc(habits.sortOrder), asc(habits.createdAt), asc(habits.id))
  const ordered = [
    ...rows.filter((row) => row.archivedAt === null),
    ...rows.filter((row) => row.archivedAt !== null),
  ]
  return summarise(ordered, todayKey)
}

export async function getHabitSummary(
  id: string,
  todayKey: string = todayKeyInNotesZone(),
): Promise<HabitSummary | null> {
  if (!isHabitUuid(id)) return null
  const [row] = await db.select().from(habits).where(eq(habits.id, id)).limit(1)
  if (!row) return null
  const [summary] = await summarise([row], todayKey)
  return summary ?? null
}

/** The check-in count stored for one day of a habit; 0 when there is none. Read-only. */
export async function getHabitCheckinCount(id: string, dateKey: string): Promise<number> {
  if (!isHabitUuid(id)) return 0
  const [row] = await db
    .select({ count: habitCheckins.count })
    .from(habitCheckins)
    .where(and(eq(habitCheckins.habitId, id), eq(habitCheckins.dateStr, dateKey)))
    .limit(1)
  return row?.count ?? 0
}

/** A habit can only link to a goal of the "rhythm" kind. */
async function isRhythmGoal(goalId: string): Promise<boolean> {
  const [goal] = await db
    .select({ kind: goals.kind })
    .from(goals)
    .where(eq(goals.id, goalId))
    .limit(1)
  return goal?.kind === "rhythm"
}

export async function createHabit(
  input: HabitInput,
  todayKey: string = todayKeyInNotesZone(),
): Promise<HabitWriteResult> {
  if (input.goalId && !(await isRhythmGoal(input.goalId))) return { ok: false, code: "goal" }
  const [{ total }] = await db
    .select({ total: count() })
    .from(habits)
    .where(isNull(habits.archivedAt))
  if (total >= HABIT_MAX_ACTIVE) return { ok: false, code: "limit" }
  const [row] = await db
    .insert(habits)
    .values({
      name: input.name,
      icon: input.icon,
      color: input.color,
      cadence: input.cadence,
      weekdays: input.weekdays,
      weeklyTarget: input.weeklyTarget,
      dailyTarget: input.dailyTarget,
      goalId: input.goalId,
      startDateStr: todayKey,
      sortOrder: total,
    })
    .returning()
  const [habit] = await summarise([row], todayKey)
  return { ok: true, habit }
}

export async function updateHabit(
  id: string,
  input: HabitInput,
  todayKey: string = todayKeyInNotesZone(),
): Promise<HabitWriteResult> {
  if (!isHabitUuid(id)) return { ok: false, code: "not_found" }
  if (input.goalId && !(await isRhythmGoal(input.goalId))) return { ok: false, code: "goal" }
  const [row] = await db
    .update(habits)
    .set({
      name: input.name,
      icon: input.icon,
      color: input.color,
      cadence: input.cadence,
      weekdays: input.weekdays,
      weeklyTarget: input.weeklyTarget,
      dailyTarget: input.dailyTarget,
      goalId: input.goalId,
      updatedAt: new Date(),
    })
    .where(eq(habits.id, id))
    .returning()
  if (!row) return { ok: false, code: "not_found" }
  const [habit] = await summarise([row], todayKey)
  return { ok: true, habit }
}

/** Archiving freezes the streak on `todayKey`; restoring clears that mark. */
export async function setHabitArchived(
  id: string,
  archived: boolean,
  todayKey: string = todayKeyInNotesZone(),
): Promise<HabitWriteResult> {
  if (!isHabitUuid(id)) return { ok: false, code: "not_found" }
  const [row] = await db
    .update(habits)
    .set(
      archived
        ? { archivedAt: new Date(), archivedDateStr: todayKey, updatedAt: new Date() }
        : { archivedAt: null, archivedDateStr: null, updatedAt: new Date() },
    )
    .where(eq(habits.id, id))
    .returning()
  if (!row) return { ok: false, code: "not_found" }
  const [habit] = await summarise([row], todayKey)
  return { ok: true, habit }
}

/** Deletes a habit and, through the foreign key, all its check-ins. */
export async function deleteHabit(id: string): Promise<boolean> {
  if (!isHabitUuid(id)) return false
  const removed = await db.delete(habits).where(eq(habits.id, id)).returning({ id: habits.id })
  return removed.length > 0
}

/**
 * Sets the check-in count of one day; 0 removes the check-in. The caller
 * validates the date window (`sanitizeCheckinInput`). Setting the same value
 * twice is harmless, so a retried request cannot double-count.
 */
export async function setHabitCheckin(
  id: string,
  dateKey: string,
  value: number,
  todayKey: string = todayKeyInNotesZone(),
): Promise<HabitWriteResult> {
  if (!isHabitUuid(id)) return { ok: false, code: "not_found" }
  const [row] = await db.select().from(habits).where(eq(habits.id, id)).limit(1)
  if (!row) return { ok: false, code: "not_found" }
  if (row.archivedAt !== null) return { ok: false, code: "archived" }

  if (value <= 0) {
    await db
      .delete(habitCheckins)
      .where(and(eq(habitCheckins.habitId, id), eq(habitCheckins.dateStr, dateKey)))
  } else {
    await db
      .insert(habitCheckins)
      .values({ habitId: id, dateStr: dateKey, count: value })
      .onConflictDoUpdate({
        target: [habitCheckins.habitId, habitCheckins.dateStr],
        set: { count: value, updatedAt: new Date() },
      })
  }
  const [habit] = await summarise([row], todayKey)
  return { ok: true, habit }
}

/**
 * The active habits that ask for something on `dateKey`, plus any that were
 * already checked that day, in their saved order. For the daily brief and the
 * Quick board. Streaks are as of `dateKey`.
 */
export async function listHabitsForDay(dateKey: string): Promise<HabitDayItem[]> {
  const rows = await db
    .select()
    .from(habits)
    .where(isNull(habits.archivedAt))
    .orderBy(asc(habits.sortOrder), asc(habits.createdAt), asc(habits.id))
  if (rows.length === 0) return []
  const checkinsByHabit = await loadCheckins(rows.map((row) => row.id))
  const noGoals = new Map<string, string>()
  const items: HabitDayItem[] = []
  for (const row of rows) {
    const dto = toDto(row, noGoals)
    const checkins = checkinsByHabit.get(row.id) ?? new Map<string, number>()
    const state = dayState(dto, checkins, dateKey)
    if (!state.due && state.count === 0) continue
    items.push({
      id: dto.id,
      name: dto.name,
      icon: dto.icon,
      color: dto.color,
      cadence: dto.cadence,
      dailyTarget: dto.dailyTarget,
      streak: computeStreak(habitSchedule(dto), checkins, dateKey),
      ...state,
    })
  }
  return items
}
