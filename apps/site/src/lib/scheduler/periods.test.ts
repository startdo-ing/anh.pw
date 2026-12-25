import { describe, expect, test } from "bun:test"
import { isoWeekKey, isWithinDailyWindow, zonedNow } from "../notes/zonedTime"
import { dailyPeriodDue, intervalPeriodDue, weeklyPeriodDue } from "./periods"

/** A UTC instant from a wall-clock time in Asia/Ho_Chi_Minh (UTC+7, no DST). */
function saigon(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+07:00`)
}

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7]

describe("zoned time", () => {
  test("reads the wall clock in the notes timezone", () => {
    // 2026-12-25 is a Friday. 23:30 UTC on the 24th is 06:30 on the 25th in Saigon.
    expect(zonedNow(new Date("2026-12-24T23:30:00Z"))).toEqual({
      dateKey: "2026-12-25",
      minutes: 390,
      isoWeekday: 5,
    })
    expect(zonedNow(saigon("2026-12-27", "00:00"))).toEqual({
      dateKey: "2026-12-27",
      minutes: 0,
      isoWeekday: 7,
    })
  })

  test("ISO week keys follow the Thursday rule across year boundaries", () => {
    expect(isoWeekKey("2026-12-25")).toBe("2026-W52")
    expect(isoWeekKey("2027-01-01")).toBe("2026-W53")
    expect(isoWeekKey("2027-01-04")).toBe("2027-W01")
    expect(isoWeekKey("2024-12-30")).toBe("2025-W01")
  })

  test("daily windows can wrap past midnight", () => {
    expect(isWithinDailyWindow(23 * 60, 22 * 60, 7 * 60)).toBe(true)
    expect(isWithinDailyWindow(3 * 60, 22 * 60, 7 * 60)).toBe(true)
    expect(isWithinDailyWindow(7 * 60, 22 * 60, 7 * 60)).toBe(false)
    expect(isWithinDailyWindow(12 * 60, 9 * 60, 17 * 60)).toBe(true)
    expect(isWithinDailyWindow(17 * 60, 9 * 60, 17 * 60)).toBe(false)
    expect(isWithinDailyWindow(5, 600, 600)).toBe(false)
  })
})

describe("dailyPeriodDue", () => {
  const window = { time: "07:00", days: EVERY_DAY, graceMinutes: 240 }

  test("is due from the chosen time until the grace period ends", () => {
    expect(dailyPeriodDue(saigon("2026-12-25", "06:59"), window)).toBeNull()
    expect(dailyPeriodDue(saigon("2026-12-25", "07:00"), window)).toBe("2026-12-25")
    expect(dailyPeriodDue(saigon("2026-12-25", "10:59"), window)).toBe("2026-12-25")
    expect(dailyPeriodDue(saigon("2026-12-25", "11:00"), window)).toBeNull()
    expect(dailyPeriodDue(saigon("2026-12-25", "15:00"), window)).toBeNull()
  })

  test("uses the date in the notes timezone, not UTC", () => {
    // 00:30 UTC on the 25th is 07:30 in Saigon on the 25th; 23:30 UTC on the 25th is the 26th there.
    expect(dailyPeriodDue(new Date("2026-12-25T00:30:00Z"), window)).toBe("2026-12-25")
    expect(dailyPeriodDue(new Date("2026-12-25T23:30:00Z"), { ...window, time: "06:00" })).toBe(
      "2026-12-26",
    )
  })

  test("honours the chosen weekdays", () => {
    const weekdays = { ...window, days: [1, 2, 3, 4, 5] }
    expect(dailyPeriodDue(saigon("2026-12-25", "07:10"), weekdays)).toBe("2026-12-25") // Friday
    expect(dailyPeriodDue(saigon("2026-12-26", "07:10"), weekdays)).toBeNull() // Saturday
    expect(dailyPeriodDue(saigon("2026-12-27", "07:10"), weekdays)).toBeNull() // Sunday
    expect(dailyPeriodDue(saigon("2026-12-28", "07:10"), weekdays)).toBe("2026-12-28") // Monday
  })

  test("a window that runs past midnight belongs to the day it started on", () => {
    const late = { time: "23:00", days: [5], graceMinutes: 240 } // Fridays only
    expect(dailyPeriodDue(saigon("2026-12-25", "23:30"), late)).toBe("2026-12-25")
    expect(dailyPeriodDue(saigon("2026-12-26", "01:30"), late)).toBe("2026-12-25")
    expect(dailyPeriodDue(saigon("2026-12-26", "03:00"), late)).toBeNull()
    // Saturday 23:30 is not a Friday window, and Sunday 01:30 is not either.
    expect(dailyPeriodDue(saigon("2026-12-26", "23:30"), late)).toBeNull()
    expect(dailyPeriodDue(saigon("2026-12-27", "01:30"), late)).toBeNull()
  })

  test("an invalid time is never due", () => {
    expect(dailyPeriodDue(saigon("2026-12-25", "07:00"), { ...window, time: "7am" })).toBeNull()
  })
})

describe("weeklyPeriodDue", () => {
  test("returns the ISO week on the chosen weekday inside the window", () => {
    const window = { day: 7, time: "18:00" }
    expect(weeklyPeriodDue(saigon("2026-12-27", "18:05"), window)).toBe("2026-W52") // Sunday
    expect(weeklyPeriodDue(saigon("2026-12-27", "17:59"), window)).toBeNull()
    expect(weeklyPeriodDue(saigon("2026-12-27", "22:00"), window)).toBeNull() // grace over
    expect(weeklyPeriodDue(saigon("2026-12-26", "18:05"), window)).toBeNull() // Saturday
    expect(weeklyPeriodDue(saigon("2026-12-27", "22:00"), { ...window, graceMinutes: 300 })).toBe(
      "2026-W52",
    )
  })
})

describe("intervalPeriodDue", () => {
  test("names the bucket that contains now", () => {
    expect(intervalPeriodDue(new Date("2026-12-25T10:44:59Z"), 15)).toBe("2026-12-25T10:30Z")
    expect(intervalPeriodDue(new Date("2026-12-25T10:45:00Z"), 15)).toBe("2026-12-25T10:45Z")
    expect(intervalPeriodDue(new Date("2026-12-25T10:45:00Z"), 60)).toBe("2026-12-25T10:00Z")
    expect(intervalPeriodDue(new Date("2026-12-25T10:45:00Z"), 0)).toBe("2026-12-25T10:45Z")
  })
})
