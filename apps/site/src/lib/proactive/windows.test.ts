import { describe, expect, test } from "bun:test"
import {
  applyNotesSettingsPatch,
  DEFAULT_NOTES_SETTINGS,
  type NotesSettingsPatch,
} from "../notes/settings/schema"
import { nextDailyRun } from "./schedule"
import { dailyBriefDue, nextDailyBrief, nextWeeklyReview, weeklyReviewDue } from "./windows"

function settings(patch: NotesSettingsPatch = {}) {
  return applyNotesSettingsPatch(DEFAULT_NOTES_SETTINGS, patch)
}

/** A moment given as Vietnam wall-clock time (UTC+7, no daylight saving). */
function vn(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+07:00`)
}

const on = settings({ brief: { enabled: true } })

describe("daily brief: when it is due", () => {
  test("off until switched on", () => {
    expect(DEFAULT_NOTES_SETTINGS.brief.enabled).toBe(false)
    expect(dailyBriefDue(vn("2026-12-25", "07:00"), DEFAULT_NOTES_SETTINGS)).toBeNull()
    expect(dailyBriefDue(vn("2026-12-25", "07:00"), on)).toBe("2026-12-25")
  })

  test("the defaults are 07:00 Vietnam time, every day, a 4-hour cut-off", () => {
    expect(on.brief).toMatchObject({
      time: "07:00",
      days: [1, 2, 3, 4, 5, 6, 7],
      graceMinutes: 240,
    })
  })

  test("before the time: not due", () => {
    expect(dailyBriefDue(vn("2026-12-25", "06:59"), on)).toBeNull()
    expect(dailyBriefDue(vn("2026-12-25", "00:00"), on)).toBeNull()
  })

  test("at the time and inside the cut-off: due for that day", () => {
    expect(dailyBriefDue(vn("2026-12-25", "07:00"), on)).toBe("2026-12-25")
    // The server was down at 07:00 and came back at 09:30: still sent.
    expect(dailyBriefDue(vn("2026-12-25", "09:30"), on)).toBe("2026-12-25")
    expect(dailyBriefDue(vn("2026-12-25", "10:59"), on)).toBe("2026-12-25")
  })

  test("after the cut-off: the day is skipped", () => {
    expect(dailyBriefDue(vn("2026-12-25", "11:00"), on)).toBeNull()
    expect(dailyBriefDue(vn("2026-12-25", "23:59"), on)).toBeNull()
  })

  test("the owner's time and cut-off are honoured", () => {
    const custom = settings({ brief: { enabled: true, time: "21:30", graceMinutes: 60 } })
    expect(dailyBriefDue(vn("2026-12-25", "21:29"), custom)).toBeNull()
    expect(dailyBriefDue(vn("2026-12-25", "21:30"), custom)).toBe("2026-12-25")
    expect(dailyBriefDue(vn("2026-12-25", "22:29"), custom)).toBe("2026-12-25")
    expect(dailyBriefDue(vn("2026-12-25", "22:30"), custom)).toBeNull()
  })

  test("a late-evening brief that runs past midnight still belongs to its own day", () => {
    const late = settings({ brief: { enabled: true, time: "23:00", graceMinutes: 240 } })
    expect(dailyBriefDue(vn("2026-12-26", "01:30"), late)).toBe("2026-12-25")
    expect(dailyBriefDue(vn("2026-12-26", "03:00"), late)).toBeNull()
  })

  test("a day that is not chosen is never due", () => {
    // 25 December 2026 is a Friday (5), the 26th a Saturday (6).
    const weekdays = settings({ brief: { enabled: true, days: [1, 2, 3, 4, 5] } })
    expect(dailyBriefDue(vn("2026-12-25", "07:10"), weekdays)).toBe("2026-12-25")
    expect(dailyBriefDue(vn("2026-12-26", "07:10"), weekdays)).toBeNull()
    expect(dailyBriefDue(vn("2026-12-27", "07:10"), weekdays)).toBeNull()
    expect(dailyBriefDue(vn("2026-12-28", "07:10"), weekdays)).toBe("2026-12-28")
  })

  test("the day is the Vietnam day whatever the server's clock zone", () => {
    // 00:10 UTC on the 25th is 07:10 in Vietnam on the 25th.
    expect(dailyBriefDue(new Date("2026-12-25T00:10:00Z"), on)).toBe("2026-12-25")
    // 23:50 UTC on the 24th is 06:50 in Vietnam on the 25th: not yet.
    expect(dailyBriefDue(new Date("2026-12-24T23:50:00Z"), on)).toBeNull()
  })
})

describe("next brief", () => {
  test("off", () => {
    expect(nextDailyBrief(vn("2026-12-25", "06:00"), DEFAULT_NOTES_SETTINGS)).toEqual({
      state: "off",
    })
  })

  test("before the time: today at the time", () => {
    expect(nextDailyBrief(vn("2026-12-25", "06:00"), on)).toEqual({
      state: "scheduled",
      dateKey: "2026-12-25",
      time: "07:00",
    })
  })

  test("inside the cut-off and not sent yet: due now", () => {
    expect(nextDailyBrief(vn("2026-12-25", "08:15"), on)).toEqual({
      state: "due_now",
      dateKey: "2026-12-25",
      time: "07:00",
    })
  })

  test("already sent today: tomorrow, never a second time today", () => {
    const claimed = new Set(["2026-12-25"])
    expect(nextDailyBrief(vn("2026-12-25", "08:15"), on, claimed)).toEqual({
      state: "scheduled",
      dateKey: "2026-12-26",
      time: "07:00",
    })
    // Moving the time later the same day does not earn a second brief.
    const moved = settings({ brief: { enabled: true, time: "09:00" } })
    expect(nextDailyBrief(vn("2026-12-25", "08:15"), moved, claimed)).toEqual({
      state: "scheduled",
      dateKey: "2026-12-26",
      time: "09:00",
    })
  })

  test("after the cut-off: the next chosen day", () => {
    expect(nextDailyBrief(vn("2026-12-25", "12:00"), on)).toMatchObject({ dateKey: "2026-12-26" })
    const weekdays = settings({ brief: { enabled: true, days: [1, 3] } })
    // Friday afternoon → Monday.
    expect(nextDailyBrief(vn("2026-12-25", "12:00"), weekdays)).toEqual({
      state: "scheduled",
      dateKey: "2026-12-28",
      time: "07:00",
    })
  })

  test("a single chosen day that has passed comes round next week", () => {
    const fridays = { time: "07:00", days: [5], graceMinutes: 240 }
    expect(nextDailyRun(vn("2026-12-25", "12:00"), fridays)).toEqual({
      state: "scheduled",
      dateKey: "2027-01-01",
      time: "07:00",
    })
    expect(nextDailyRun(vn("2026-12-25", "12:00"), { ...fridays, days: [] })).toEqual({
      state: "off",
    })
  })
})

describe("weekly review: when it is due", () => {
  const weekly = settings({ weeklyReview: { enabled: true } })

  test("off until switched on; default Sunday 18:00", () => {
    // 27 December 2026 is a Sunday.
    expect(weeklyReviewDue(vn("2026-12-27", "18:00"), DEFAULT_NOTES_SETTINGS)).toBeNull()
    expect(weeklyReviewDue(vn("2026-12-27", "18:00"), weekly)).toBe("2026-W52")
  })

  test("before the time, another day, and more than 4 hours late: not due", () => {
    expect(weeklyReviewDue(vn("2026-12-27", "17:59"), weekly)).toBeNull()
    expect(weeklyReviewDue(vn("2026-12-26", "18:30"), weekly)).toBeNull()
    expect(weeklyReviewDue(vn("2026-12-27", "21:59"), weekly)).toBe("2026-W52")
    expect(weeklyReviewDue(vn("2026-12-27", "22:00"), weekly)).toBeNull()
  })

  test("next review, and not twice in one week", () => {
    expect(nextWeeklyReview(vn("2026-12-25", "09:00"), weekly)).toEqual({
      state: "scheduled",
      dateKey: "2026-12-27",
      time: "18:00",
    })
    expect(nextWeeklyReview(vn("2026-12-27", "18:30"), weekly)).toMatchObject({ state: "due_now" })
    expect(nextWeeklyReview(vn("2026-12-27", "18:30"), weekly, new Set(["2026-W52"]))).toEqual({
      state: "scheduled",
      dateKey: "2027-01-03",
      time: "18:00",
    })
  })
})
