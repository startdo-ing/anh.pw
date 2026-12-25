import { describe, expect, test } from "bun:test"
import { shiftDateKey } from "../notes/zonedTime"
import {
  buildHabitGrid,
  completionRate,
  computeStreak,
  effectiveStartKey,
  type HabitSchedule,
  isDueOn,
  mondayOfDateKey,
  weekProgress,
} from "./streaks"

// 2026-12-21 is a Monday; 2026-12-25 is a Friday.
const MON = "2026-12-21"
const FRI = "2026-12-25"

function schedule(patch: Partial<HabitSchedule> = {}): HabitSchedule {
  return {
    cadence: "daily",
    weekdays: [],
    weeklyTarget: 3,
    dailyTarget: 1,
    startDateKey: "2026-11-01",
    endDateKey: null,
    ...patch,
  }
}

function days(...keys: string[]): Map<string, number> {
  return new Map(keys.map((key) => [key, 1]))
}

/** `count` consecutive days ending at `endKey`. */
function run(endKey: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => shiftDateKey(endKey, -index))
}

describe("mondayOfDateKey", () => {
  test("returns the Monday of the ISO week", () => {
    expect(mondayOfDateKey(FRI)).toBe(MON)
    expect(mondayOfDateKey(MON)).toBe(MON)
    expect(mondayOfDateKey("2026-12-27")).toBe(MON) // Sunday belongs to the same week
    expect(mondayOfDateKey("2027-01-01")).toBe("2026-12-28") // across the year
  })
})

describe("daily streaks", () => {
  test("no check-ins is a zero streak", () => {
    expect(computeStreak(schedule(), new Map(), FRI)).toEqual({ current: 0, best: 0, unit: "day" })
  })

  test("counts consecutive days ending today", () => {
    expect(computeStreak(schedule(), days(...run(FRI, 4)), FRI)).toMatchObject({
      current: 4,
      best: 4,
    })
  })

  test("today not done yet keeps the streak alive", () => {
    const streak = computeStreak(schedule(), days(...run(shiftDateKey(FRI, -1), 5)), FRI)
    expect(streak).toMatchObject({ current: 5, best: 5 })
  })

  test("a missed day yesterday resets the current streak but keeps the best", () => {
    const checkins = days(...run(shiftDateKey(FRI, -2), 6))
    expect(computeStreak(schedule(), checkins, FRI)).toMatchObject({ current: 0, best: 6 })
  })

  test("a gap splits the runs; a backfill joins them", () => {
    const gap = shiftDateKey(FRI, -3)
    const withGap = days(...run(FRI, 3), ...run(shiftDateKey(gap, -1), 4))
    expect(computeStreak(schedule(), withGap, FRI)).toMatchObject({ current: 3, best: 4 })
    const filled = new Map(withGap).set(gap, 1)
    expect(computeStreak(schedule(), filled, FRI)).toMatchObject({ current: 8, best: 8 })
  })

  test("a day below its target does not count", () => {
    const twice = schedule({ dailyTarget: 2 })
    const checkins = new Map([
      [shiftDateKey(FRI, -2), 2],
      [shiftDateKey(FRI, -1), 1],
      [FRI, 2],
    ])
    expect(computeStreak(twice, checkins, FRI)).toMatchObject({ current: 1, best: 1 })
  })

  test("check-ins in the future are ignored", () => {
    const checkins = days(FRI, shiftDateKey(FRI, 1), shiftDateKey(FRI, 2))
    expect(computeStreak(schedule(), checkins, FRI)).toMatchObject({ current: 1, best: 1 })
  })

  test("a complete day before the start date moves the start back", () => {
    const late = schedule({ startDateKey: FRI })
    const checkins = days(...run(FRI, 3))
    expect(effectiveStartKey(late, checkins)).toBe(shiftDateKey(FRI, -2))
    expect(computeStreak(late, checkins, FRI)).toMatchObject({ current: 3, best: 3 })
  })

  test("a streak runs across a month and a year boundary", () => {
    const checkins = days(...run("2027-01-02", 5))
    expect(computeStreak(schedule(), checkins, "2027-01-02")).toMatchObject({ current: 5 })
  })
})

describe("weekday streaks", () => {
  const mwf = schedule({ cadence: "weekdays", weekdays: [1, 3, 5] })

  test("rest days do not break the streak", () => {
    // Mon, Wed, Fri of this week plus Fri and Wed of the week before.
    const checkins = days(FRI, "2026-12-23", MON, "2026-12-18", "2026-12-16")
    expect(computeStreak(mwf, checkins, FRI)).toMatchObject({ current: 5, best: 5, unit: "day" })
  })

  test("a rest day today keeps yesterday's streak", () => {
    const checkins = days(FRI, "2026-12-23", MON)
    expect(computeStreak(mwf, checkins, "2026-12-26")).toMatchObject({ current: 3, best: 3 })
    expect(computeStreak(mwf, checkins, "2026-12-27")).toMatchObject({ current: 3, best: 3 })
  })

  test("a missed scheduled day breaks it", () => {
    const checkins = days(FRI, MON) // Wednesday missed
    expect(computeStreak(mwf, checkins, FRI)).toMatchObject({ current: 1, best: 1 })
  })

  test("a check-in on a rest day neither adds nor breaks", () => {
    const checkins = days(FRI, "2026-12-24", "2026-12-23", MON)
    expect(computeStreak(mwf, checkins, FRI)).toMatchObject({ current: 3, best: 3 })
  })

  test("the open scheduled day does not break it until the day is over", () => {
    const checkins = days("2026-12-23", MON)
    expect(computeStreak(mwf, checkins, FRI)).toMatchObject({ current: 2 })
    expect(computeStreak(mwf, checkins, "2026-12-26")).toMatchObject({ current: 0, best: 2 })
  })

  test("an empty weekday choice behaves like every day", () => {
    const none = schedule({ cadence: "weekdays", weekdays: [] })
    expect(computeStreak(none, days(...run(FRI, 3)), FRI)).toMatchObject({ current: 3 })
  })
})

describe("weekly streaks", () => {
  const thrice = schedule({ cadence: "weekly", weeklyTarget: 3 })

  test("counts weeks that reach the target, in weeks", () => {
    const checkins = days(
      // this week: Mon, Tue, Fri
      MON,
      "2026-12-22",
      FRI,
      // last week: Mon, Sat, Sun
      "2026-12-14",
      "2026-12-19",
      "2026-12-20",
    )
    expect(computeStreak(thrice, checkins, FRI)).toEqual({ current: 2, best: 2, unit: "week" })
  })

  test("the week in progress does not break the streak", () => {
    const checkins = days("2026-12-14", "2026-12-15", "2026-12-16", MON)
    expect(computeStreak(thrice, checkins, FRI)).toMatchObject({ current: 1, best: 1 })
  })

  test("a past week below the target breaks it", () => {
    const checkins = days(
      "2026-12-07",
      "2026-12-08",
      "2026-12-09", // week 50: done
      "2026-12-14", // week 51: one of three
      MON,
      "2026-12-22",
      "2026-12-23", // week 52: done
    )
    expect(computeStreak(thrice, checkins, FRI)).toMatchObject({ current: 1, best: 1 })
  })

  test("days are counted in their own ISO week, Sunday included", () => {
    // Sat + Sun of week 51 and Mon of week 52 are three days in a row but two weeks.
    const checkins = days("2026-12-19", "2026-12-20", MON)
    expect(computeStreak(thrice, checkins, FRI)).toMatchObject({ current: 0, best: 0 })
    // The same three days inside one week count.
    const sameWeek = days("2026-12-18", "2026-12-19", "2026-12-20")
    expect(computeStreak(thrice, sameWeek, FRI)).toMatchObject({ current: 1, best: 1 })
  })

  test("the ISO week that spans New Year is one week", () => {
    // 2026-12-28 (Mon) … 2027-01-03 (Sun) is 2026-W53.
    const checkins = days("2026-12-30", "2027-01-01", "2027-01-03")
    expect(computeStreak(thrice, checkins, "2027-01-05")).toMatchObject({ current: 1, best: 1 })
  })

  test("extra days in one week do not spill into the next", () => {
    const checkins = days(...run("2026-12-20", 7))
    expect(computeStreak(thrice, checkins, "2026-12-30")).toMatchObject({ current: 0, best: 1 })
  })
})

describe("archived habits", () => {
  test("the streak is frozen on the day the habit was archived", () => {
    const archived = schedule({ endDateKey: "2026-12-20" })
    const checkins = days(...run("2026-12-20", 5))
    expect(computeStreak(archived, checkins, FRI)).toMatchObject({ current: 5, best: 5 })
  })

  test("check-ins after the archive day are ignored", () => {
    const archived = schedule({ endDateKey: "2026-12-20" })
    const checkins = days(...run(FRI, 8))
    expect(computeStreak(archived, checkins, FRI)).toMatchObject({ current: 3, best: 3 })
  })

  test("a habit archived before it started has no streak", () => {
    const archived = schedule({ startDateKey: FRI, endDateKey: MON })
    expect(computeStreak(archived, new Map(), FRI)).toMatchObject({ current: 0, best: 0 })
  })
})

describe("completionRate", () => {
  test("daily: done over days in range", () => {
    const rate = completionRate(schedule(), days(MON, "2026-12-23"), MON, "2026-12-24")
    expect(rate).toEqual({ done: 2, expected: 4, rate: 0.5 })
  })

  test("the open day only counts once it is complete", () => {
    const checkins = days(MON, "2026-12-22")
    expect(
      completionRate(schedule(), checkins, MON, "2026-12-23", { openDayKey: "2026-12-23" }),
    ).toEqual({
      done: 2,
      expected: 2,
      rate: 1,
    })
    const withToday = new Map(checkins).set("2026-12-23", 1)
    expect(
      completionRate(schedule(), withToday, MON, "2026-12-23", { openDayKey: "2026-12-23" }),
    ).toMatchObject({ done: 3, expected: 3 })
  })

  test("weekdays: rest days are not expected", () => {
    const mwf = schedule({ cadence: "weekdays", weekdays: [1, 3, 5] })
    const rate = completionRate(mwf, days(MON, "2026-12-24"), MON, "2026-12-27")
    expect(rate).toEqual({ done: 1, expected: 3, rate: 1 / 3 })
  })

  test("weekly: capped at the target per week", () => {
    const twice = schedule({ cadence: "weekly", weeklyTarget: 2 })
    const checkins = days("2026-12-14", "2026-12-15", "2026-12-16", MON)
    const rate = completionRate(twice, checkins, "2026-12-14", "2026-12-27")
    expect(rate).toEqual({ done: 3, expected: 4, rate: 0.75 })
  })

  test("weekly: a partial week expects no more than its days", () => {
    const five = schedule({ cadence: "weekly", weeklyTarget: 5 })
    // Saturday and Sunday only.
    const rate = completionRate(five, days("2026-12-26"), "2026-12-26", "2026-12-27")
    expect(rate).toEqual({ done: 1, expected: 2, rate: 0.5 })
  })

  test("clamps to the habit's start and archive dates", () => {
    const short = schedule({ startDateKey: "2026-12-23", endDateKey: "2026-12-24" })
    const rate = completionRate(short, days("2026-12-23"), "2026-12-01", FRI)
    expect(rate).toEqual({ done: 1, expected: 2, rate: 0.5 })
  })

  test("nothing expected gives a null rate", () => {
    const later = schedule({ startDateKey: "2027-02-01" })
    expect(completionRate(later, new Map(), MON, FRI)).toEqual({ done: 0, expected: 0, rate: null })
  })
})

describe("buildHabitGrid", () => {
  test("twelve weeks of seven days ending with this week", () => {
    const grid = buildHabitGrid(schedule(), new Map(), FRI)
    expect(grid).toHaveLength(12)
    expect(grid.every((week) => week.days.length === 7)).toBe(true)
    expect(grid[11].startKey).toBe(MON)
    expect(grid[11].weekKey).toBe("2026-W52")
    expect(grid[0].startKey).toBe(shiftDateKey(MON, -77))
  })

  test("marks done, partial, missed, open, future and outside days", () => {
    const twice = schedule({ dailyTarget: 2, startDateKey: "2026-12-22" })
    const checkins = new Map([
      ["2026-12-22", 2],
      ["2026-12-23", 1],
    ])
    const week = buildHabitGrid(twice, checkins, FRI, 1)[0]
    expect(week.days.map((day) => day.state)).toEqual([
      "outside",
      "done",
      "partial",
      "missed",
      "open",
      "future",
      "future",
    ])
    expect(week.doneDays).toBe(1)
  })

  test("weekday habits show rest days; weekly habits show idle days", () => {
    const mwf = schedule({ cadence: "weekdays", weekdays: [1, 3, 5] })
    const states = buildHabitGrid(mwf, days(MON), FRI, 1)[0].days.map((day) => day.state)
    expect(states.slice(0, 5)).toEqual(["done", "rest", "missed", "rest", "open"])
    const weekly = schedule({ cadence: "weekly", weeklyTarget: 2 })
    const week = buildHabitGrid(weekly, days(MON), FRI, 1)[0]
    expect(week.days.slice(0, 5).map((day) => day.state)).toEqual([
      "done",
      "idle",
      "idle",
      "idle",
      "open",
    ])
    expect(week.target).toBe(2)
  })

  test("an archived habit shows later days as outside", () => {
    const archived = schedule({ endDateKey: "2026-12-22" })
    const states = buildHabitGrid(archived, new Map(), FRI, 1)[0].days.map((day) => day.state)
    expect(states.slice(0, 5)).toEqual(["missed", "missed", "outside", "outside", "outside"])
  })
})

describe("isDueOn and weekProgress", () => {
  test("daily habits are due every day from their start", () => {
    expect(isDueOn(schedule(), new Map(), FRI)).toBe(true)
    expect(isDueOn(schedule({ startDateKey: "2027-01-01" }), new Map(), FRI)).toBe(false)
    expect(isDueOn(schedule({ endDateKey: MON }), new Map(), FRI)).toBe(false)
  })

  test("weekday habits are due on their days only", () => {
    const mwf = schedule({ cadence: "weekdays", weekdays: [1, 3, 5] })
    expect(isDueOn(mwf, new Map(), FRI)).toBe(true)
    expect(isDueOn(mwf, new Map(), "2026-12-24")).toBe(false)
    expect(weekProgress(mwf, days(MON, "2026-12-22"), FRI)).toEqual({ done: 1, target: 3 })
  })

  test("weekly habits stop being due once the week is complete", () => {
    const twice = schedule({ cadence: "weekly", weeklyTarget: 2 })
    expect(isDueOn(twice, days(MON), FRI)).toBe(true)
    expect(isDueOn(twice, days(MON, "2026-12-22"), FRI)).toBe(false)
    // …but a day that was checked stays listed so it can be undone.
    expect(isDueOn(twice, days(MON, FRI), FRI)).toBe(true)
    expect(weekProgress(twice, days(MON, FRI), FRI)).toEqual({ done: 2, target: 2 })
  })
})
