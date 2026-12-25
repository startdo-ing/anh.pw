import { describe, expect, test } from "bun:test"
import {
  backfillDays,
  type HabitSummary,
  habitHue,
  habitRangeView,
  nextCheckinCount,
  parseHabitRange,
  sanitizeCheckinInput,
  sanitizeHabitInput,
  sanitizeWeekdays,
} from "./habits"

const TODAY = "2026-12-25"

describe("sanitizeHabitInput", () => {
  test("needs a name", () => {
    expect(sanitizeHabitInput({})).toEqual({ ok: false, code: "name" })
    expect(sanitizeHabitInput({ name: "   " })).toEqual({ ok: false, code: "name" })
    expect(sanitizeHabitInput("Read")).toEqual({ ok: false, code: "name" })
  })

  test("defaults to a daily habit, once a day", () => {
    expect(sanitizeHabitInput({ name: "  Đọc   sách  " })).toEqual({
      ok: true,
      value: {
        name: "Đọc sách",
        icon: "",
        color: null,
        cadence: "daily",
        weekdays: [],
        weeklyTarget: 3,
        dailyTarget: 1,
        goalId: null,
      },
    })
  })

  test("a weekday habit needs at least one weekday", () => {
    expect(sanitizeHabitInput({ name: "Gym", cadence: "weekdays", weekdays: [] })).toEqual({
      ok: false,
      code: "weekdays",
    })
    const result = sanitizeHabitInput({
      name: "Gym",
      cadence: "weekdays",
      weekdays: [5, 1, 1, 9, 3],
    })
    expect(result).toMatchObject({ ok: true, value: { weekdays: [1, 3, 5] } })
  })

  test("weekdays are dropped for other cadences; numbers are clamped", () => {
    const result = sanitizeHabitInput({
      name: "x".repeat(200),
      cadence: "weekly",
      weekdays: [1, 2],
      weeklyTarget: 12,
      dailyTarget: 0,
      color: 99,
      icon: "<svg onload=alert(1)>",
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value).toMatchObject({
      cadence: "weekly",
      weekdays: [],
      weeklyTarget: 7,
      dailyTarget: 1,
      color: null,
      icon: "",
    })
    expect(result.value.name.length).toBe(80)
  })

  test("a goal link must be an id", () => {
    expect(sanitizeHabitInput({ name: "Run", goalId: "'; drop table habits" })).toEqual({
      ok: false,
      code: "goal",
    })
    const id = "5B2F1C1E-0000-4000-8000-000000000001"
    expect(sanitizeHabitInput({ name: "Run", goalId: id })).toMatchObject({
      ok: true,
      value: { goalId: id.toLowerCase() },
    })
  })
})

describe("sanitizeCheckinInput", () => {
  test("today and the seven days before it are allowed", () => {
    expect(sanitizeCheckinInput({ dateKey: TODAY, count: 1 }, TODAY)).toEqual({
      ok: true,
      dateKey: TODAY,
      count: 1,
    })
    expect(sanitizeCheckinInput({ dateKey: "2026-12-18", count: 0 }, TODAY)).toMatchObject({
      ok: true,
    })
  })

  test("the future and anything older are refused", () => {
    expect(sanitizeCheckinInput({ dateKey: "2026-12-26", count: 1 }, TODAY)).toEqual({
      ok: false,
      code: "out_of_range",
    })
    expect(sanitizeCheckinInput({ dateKey: "2026-12-17", count: 1 }, TODAY)).toEqual({
      ok: false,
      code: "out_of_range",
    })
  })

  test("bad dates and counts are invalid", () => {
    for (const body of [
      { dateKey: "yesterday", count: 1 },
      { dateKey: "2026-13-40", count: 1 },
      { dateKey: TODAY, count: -1 },
      { dateKey: TODAY, count: 1.5 },
      { dateKey: TODAY, count: "1" },
      { dateKey: TODAY, count: 100 },
      { dateKey: TODAY },
      null,
    ]) {
      expect(sanitizeCheckinInput(body, TODAY)).toEqual({ ok: false, code: "invalid" })
    }
  })
})

describe("helpers", () => {
  test("weekdays, range and backfill days", () => {
    expect(sanitizeWeekdays([7, "1", 0, 8, 2, 2])).toEqual([2, 7])
    expect(sanitizeWeekdays("1,2")).toEqual([])
    expect(parseHabitRange("26")).toBe("26")
    expect(parseHabitRange("4")).toBe("12")
    expect(parseHabitRange(undefined)).toBe("12")
    const days = backfillDays(TODAY)
    expect(days).toHaveLength(8)
    expect(days[0]).toBe("2026-12-18")
    expect(days[7]).toBe(TODAY)
  })

  test("one tap adds a check-in until the target, then undoes the day", () => {
    expect(nextCheckinCount(0, 1)).toBe(1)
    expect(nextCheckinCount(1, 1)).toBe(0)
    expect(nextCheckinCount(0, 3)).toBe(1)
    expect(nextCheckinCount(2, 3)).toBe(3)
    expect(nextCheckinCount(3, 3)).toBe(0)
    expect(nextCheckinCount(5, 3)).toBe(0)
    expect(nextCheckinCount(0, 0)).toBe(1)
  })

  test("a habit's hue is its colour, or stable for its name", () => {
    expect(habitHue({ color: 1, name: "x" })).toBe(150)
    expect(habitHue({ color: null, name: "Đọc sách" })).toBe(
      habitHue({ color: null, name: "Đọc sách" }),
    )
    expect(habitHue({ color: 42, name: "x" })).toBe(habitHue({ color: null, name: "x" }))
  })

  test("the range view builds the grid and the rate for the chosen weeks", () => {
    const habit: HabitSummary = {
      id: "h",
      name: "Read",
      icon: "",
      color: null,
      cadence: "daily",
      weekdays: [],
      weeklyTarget: 3,
      dailyTarget: 1,
      goalId: null,
      goalTitle: null,
      startDateKey: "2026-12-21",
      archived: false,
      archivedDateKey: null,
      createdAt: "2026-12-21T00:00:00.000Z",
      checkins: { "2026-12-21": 1, "2026-12-22": 1, "2026-12-24": 1 },
      streak: { current: 1, best: 2, unit: "day" },
      today: { count: 0, target: 1, done: false, due: true, weekDone: 3, weekTarget: 7 },
    }
    const view = habitRangeView(habit, TODAY, 12)
    expect(view.grid).toHaveLength(12)
    // Mon–Thu count (3 of 4 done); today is still open.
    expect(view.rate).toEqual({ done: 3, expected: 4, rate: 0.75 })
    expect(habitRangeView(habit, TODAY, 26).grid).toHaveLength(26)
  })
})
