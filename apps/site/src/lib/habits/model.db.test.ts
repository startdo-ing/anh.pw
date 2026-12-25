import { afterAll, describe, expect, test } from "bun:test"
import { db } from "@anh-pw/db"
import { habitCheckins, habits } from "@anh-pw/db/schema"
import { eq, like } from "drizzle-orm"
import { createGoal, deleteGoal } from "../models/goals"
import { shiftDateKey } from "../notes/zonedTime"
import type { HabitInput } from "./habits"
import {
  createHabit,
  deleteHabit,
  getHabitSummary,
  listHabitSummaries,
  listHabitsForDay,
  setHabitArchived,
  setHabitCheckin,
  updateHabit,
} from "./model"

const RUN = `habittest${Date.now()}`
// A fixed "today" (a Friday) keeps the streak maths independent of the clock.
const TODAY = "2026-12-25"
const goalIds: string[] = []

function input(name: string, patch: Partial<HabitInput> = {}): HabitInput {
  return {
    name: `${name} ${RUN}`,
    icon: "",
    color: null,
    cadence: "daily",
    weekdays: [],
    weeklyTarget: 3,
    dailyTarget: 1,
    goalId: null,
    ...patch,
  }
}

async function make(name: string, patch: Partial<HabitInput> = {}) {
  const result = await createHabit(input(name, patch), TODAY)
  if (!result.ok) throw new Error(`createHabit failed: ${result.code}`)
  return result.habit
}

afterAll(async () => {
  await db.delete(habits).where(like(habits.name, `%${RUN}%`))
  for (const id of goalIds) await deleteGoal(id)
})

describe("habits in the database", () => {
  test("create, read and update", async () => {
    const habit = await make("Đọc sách", { icon: "read", color: 2 })
    expect(habit).toMatchObject({
      icon: "read",
      color: 2,
      cadence: "daily",
      startDateKey: TODAY,
      archived: false,
      checkins: {},
      streak: { current: 0, best: 0, unit: "day" },
      today: { count: 0, target: 1, done: false, due: true },
    })

    const updated = await updateHabit(
      habit.id,
      input("Đọc sách", { cadence: "weekdays", weekdays: [1, 3, 5], dailyTarget: 2 }),
      TODAY,
    )
    expect(updated).toMatchObject({
      ok: true,
      habit: { cadence: "weekdays", weekdays: [1, 3, 5], dailyTarget: 2 },
    })
    expect(await getHabitSummary(habit.id, TODAY)).toMatchObject({ dailyTarget: 2 })
    expect(await getHabitSummary("not-an-id", TODAY)).toBeNull()
    expect(await updateHabit(crypto.randomUUID(), input("Nobody"), TODAY)).toEqual({
      ok: false,
      code: "not_found",
    })
  })

  test("check in, repeat, undo", async () => {
    const habit = await make("Run")
    const first = await setHabitCheckin(habit.id, TODAY, 1, TODAY)
    expect(first).toMatchObject({
      ok: true,
      habit: { checkins: { [TODAY]: 1 }, streak: { current: 1 }, today: { done: true, count: 1 } },
    })

    // The same request again changes nothing: one row, the same count.
    await setHabitCheckin(habit.id, TODAY, 1, TODAY)
    const rows = await db.select().from(habitCheckins).where(eq(habitCheckins.habitId, habit.id))
    expect(rows).toHaveLength(1)
    expect(rows[0].count).toBe(1)

    // Undo removes the row and the streak.
    const undone = await setHabitCheckin(habit.id, TODAY, 0, TODAY)
    expect(undone).toMatchObject({
      ok: true,
      habit: { checkins: {}, streak: { current: 0, best: 0 }, today: { done: false, count: 0 } },
    })
    expect(
      await db.select().from(habitCheckins).where(eq(habitCheckins.habitId, habit.id)),
    ).toHaveLength(0)
    // Undoing twice is harmless.
    expect(await setHabitCheckin(habit.id, TODAY, 0, TODAY)).toMatchObject({ ok: true })
  })

  test("backfilled days extend the streak, also before the habit was created", async () => {
    const habit = await make("Meditate")
    await setHabitCheckin(habit.id, TODAY, 1, TODAY)
    await setHabitCheckin(habit.id, shiftDateKey(TODAY, -2), 1, TODAY)
    expect(await getHabitSummary(habit.id, TODAY)).toMatchObject({
      streak: { current: 1, best: 1 },
    })
    await setHabitCheckin(habit.id, shiftDateKey(TODAY, -1), 1, TODAY)
    expect(await getHabitSummary(habit.id, TODAY)).toMatchObject({
      streak: { current: 3, best: 3 },
    })
  })

  test("a day with a target counts once the target is reached", async () => {
    const habit = await make("Water", { dailyTarget: 3 })
    const partial = await setHabitCheckin(habit.id, TODAY, 2, TODAY)
    expect(partial).toMatchObject({
      ok: true,
      habit: { today: { done: false, count: 2, target: 3 } },
    })
    const done = await setHabitCheckin(habit.id, TODAY, 3, TODAY)
    expect(done).toMatchObject({
      ok: true,
      habit: { today: { done: true }, streak: { current: 1 } },
    })
  })

  test("a weekly habit counts per ISO week", async () => {
    const habit = await make("Swim", { cadence: "weekly", weeklyTarget: 2 })
    await setHabitCheckin(habit.id, "2026-12-21", 1, TODAY)
    const one = await getHabitSummary(habit.id, TODAY)
    expect(one).toMatchObject({
      streak: { current: 0, unit: "week" },
      today: { weekDone: 1, weekTarget: 2, due: true },
    })
    await setHabitCheckin(habit.id, "2026-12-23", 1, TODAY)
    const two = await getHabitSummary(habit.id, TODAY)
    expect(two).toMatchObject({
      streak: { current: 1, best: 1, unit: "week" },
      today: { weekDone: 2, weekTarget: 2, due: false },
    })
  })

  test("archived habits refuse check-ins and keep their streak; restoring works", async () => {
    const habit = await make("Journal")
    await setHabitCheckin(habit.id, TODAY, 1, TODAY)
    const archived = await setHabitArchived(habit.id, true, TODAY)
    expect(archived).toMatchObject({
      ok: true,
      habit: { archived: true, archivedDateKey: TODAY, today: { due: false } },
    })
    expect(await setHabitCheckin(habit.id, TODAY, 0, TODAY)).toEqual({
      ok: false,
      code: "archived",
    })

    // Ten days later the streak is still the one it had when archived.
    const later = await getHabitSummary(habit.id, shiftDateKey(TODAY, 10))
    expect(later?.streak).toMatchObject({ current: 1, best: 1 })

    const active = (await listHabitSummaries({ todayKey: TODAY })).map((item) => item.id)
    expect(active).not.toContain(habit.id)
    const all = (await listHabitSummaries({ todayKey: TODAY, includeArchived: true })).map(
      (item) => item.id,
    )
    expect(all).toContain(habit.id)

    const restored = await setHabitArchived(habit.id, false, TODAY)
    expect(restored).toMatchObject({ ok: true, habit: { archived: false, archivedDateKey: null } })
    expect(await setHabitCheckin(habit.id, TODAY, 1, TODAY)).toMatchObject({ ok: true })
  })

  test("listHabitsForDay returns what is due or already done that day", async () => {
    const daily = await make("Stretch")
    const restDay = await make("Gym", { cadence: "weekdays", weekdays: [1, 3] }) // Friday is a rest day
    const weeklyDone = await make("Call home", { cadence: "weekly", weeklyTarget: 1 })
    await setHabitCheckin(weeklyDone.id, "2026-12-22", 1, TODAY)
    const archived = await make("Old habit")
    await setHabitArchived(archived.id, true, TODAY)
    await setHabitCheckin(daily.id, TODAY, 1, TODAY)

    const mine = (await listHabitsForDay(TODAY)).filter((item) => item.name.includes(RUN))
    const ids = mine.map((item) => item.id)
    expect(ids).toContain(daily.id)
    expect(ids).not.toContain(restDay.id)
    expect(ids).not.toContain(weeklyDone.id)
    expect(ids).not.toContain(archived.id)
    expect(mine.find((item) => item.id === daily.id)).toMatchObject({
      done: true,
      count: 1,
      target: 1,
      due: true,
      streak: { current: 1, unit: "day" },
    })

    // On Monday the weekday habit is due.
    const monday = (await listHabitsForDay("2026-12-28")).map((item) => item.id)
    expect(monday).toContain(restDay.id)
  })

  test("a habit links to a rhythm goal only", async () => {
    const rhythm = await createGoal({
      title: `Rhythm ${RUN}`,
      kind: "rhythm",
      horizon: "quarter",
      periodKey: "2026-Q4",
    })
    const outcome = await createGoal({
      title: `Outcome ${RUN}`,
      kind: "outcome",
      horizon: "quarter",
      periodKey: "2026-Q4",
    })
    goalIds.push(rhythm.id, outcome.id)

    expect(await createHabit(input("Linked wrong", { goalId: outcome.id }), TODAY)).toEqual({
      ok: false,
      code: "goal",
    })
    expect(
      await createHabit(input("Linked nowhere", { goalId: crypto.randomUUID() }), TODAY),
    ).toEqual({ ok: false, code: "goal" })
    const linked = await make("Linked", { goalId: rhythm.id })
    expect(linked).toMatchObject({ goalId: rhythm.id, goalTitle: `Rhythm ${RUN}` })

    // Deleting the goal unlinks the habit instead of deleting it.
    await deleteGoal(rhythm.id)
    expect(await getHabitSummary(linked.id, TODAY)).toMatchObject({ goalId: null, goalTitle: null })
  })

  test("deleting a habit removes its check-ins", async () => {
    const habit = await make("Temporary")
    await setHabitCheckin(habit.id, TODAY, 1, TODAY)
    expect(await deleteHabit(habit.id)).toBe(true)
    expect(await getHabitSummary(habit.id, TODAY)).toBeNull()
    expect(
      await db.select().from(habitCheckins).where(eq(habitCheckins.habitId, habit.id)),
    ).toHaveLength(0)
    expect(await deleteHabit(habit.id)).toBe(false)
    expect(await setHabitCheckin(habit.id, TODAY, 1, TODAY)).toEqual({
      ok: false,
      code: "not_found",
    })
  })
})
