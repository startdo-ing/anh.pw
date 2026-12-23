import { describe, expect, test } from "bun:test"
import {
  formatCountdown,
  getChinaPublicHoliday,
  getDeepSeekPriceSnapshot,
  getZonedDateTimeParts,
} from "./pricingSchedule"

describe("DeepSeek peak / off-peak schedule", () => {
  test("reads Vietnam and Beijing wall clocks from the same instant", () => {
    const now = new Date("2026-12-23T10:19:00+07:00")
    expect(getZonedDateTimeParts(now, "Asia/Ho_Chi_Minh").timeStr).toBe("10:19")
    expect(getZonedDateTimeParts(now, "Asia/Shanghai").timeStr).toBe("11:19")
  })

  test("marks weekday morning peak and the lunch gap in Vietnam time", () => {
    const peak = getDeepSeekPriceSnapshot(new Date("2026-12-23T10:19:00+07:00"))
    expect(peak.kind).toBe("peak")
    expect(peak.reason).toBe("peak-window")
    expect(peak.todayPeakWindowsVietnam).toEqual([
      { start: "08:00", end: "11:00" },
      { start: "13:00", end: "17:00" },
    ])
    expect(peak.nextChangeAt.toISOString()).toBe("2026-12-23T04:00:00.000Z")

    const lunch = getDeepSeekPriceSnapshot(new Date("2026-12-23T11:00:00+07:00"))
    expect(lunch.kind).toBe("offpeak")
    expect(lunch.reason).toBe("outside-peak-hours")
    expect(lunch.nextChangeAt.toISOString()).toBe("2026-12-23T06:00:00.000Z")
  })

  test("treats peak windows as left-closed and right-open", () => {
    expect(getDeepSeekPriceSnapshot(new Date("2026-12-23T08:00:00+07:00")).kind).toBe("peak")
    expect(getDeepSeekPriceSnapshot(new Date("2026-12-23T10:59:00+07:00")).kind).toBe("peak")
    expect(getDeepSeekPriceSnapshot(new Date("2026-12-23T13:00:00+07:00")).kind).toBe("peak")
    expect(getDeepSeekPriceSnapshot(new Date("2026-12-23T16:59:00+07:00")).kind).toBe("peak")
    expect(getDeepSeekPriceSnapshot(new Date("2026-12-23T17:00:00+07:00")).kind).toBe("offpeak")
  })

  test("keeps weekends off-peak, including China makeup work Saturdays", () => {
    const saturday = getDeepSeekPriceSnapshot(new Date("2026-12-26T10:00:00+07:00"))
    expect(saturday.kind).toBe("offpeak")
    expect(saturday.reason).toBe("weekend")
    expect(saturday.todayPeakWindowsVietnam).toEqual([])
    expect(saturday.nextChangeAt.toISOString()).toBe("2026-12-28T01:00:00.000Z")

    const makeupSaturday = getDeepSeekPriceSnapshot(new Date("2026-02-14T10:00:00+07:00"))
    expect(makeupSaturday.kind).toBe("offpeak")
    expect(makeupSaturday.reason).toBe("weekend")
  })

  test("bills Chinese public holidays off-peak for the full Beijing day", () => {
    expect(getChinaPublicHoliday("2026-10-01")).toBe("nationalDay")
    const holidayPeakHour = getDeepSeekPriceSnapshot(new Date("2026-10-01T10:00:00+07:00"))
    expect(holidayPeakHour.kind).toBe("offpeak")
    expect(holidayPeakHour.reason).toBe("holiday")
    expect(holidayPeakHour.holidayId).toBe("nationalDay")
    expect(holidayPeakHour.todayPeakWindowsVietnam).toEqual([])
    expect(holidayPeakHour.nextChangeAt.toISOString()).toBe("2026-10-08T01:00:00.000Z")
  })

  test("skips holiday stretches when finding the next peak start", () => {
    const newYear = getDeepSeekPriceSnapshot(new Date("2027-01-01T10:00:00+07:00"))
    expect(newYear.kind).toBe("offpeak")
    expect(newYear.reason).toBe("holiday")
    expect(newYear.nextChangeAt.toISOString()).toBe("2027-01-04T01:00:00.000Z")
  })

  test("formats remaining time with a ceiling minute", () => {
    expect(formatCountdown(1_000)).toBe("1m")
    expect(formatCountdown(41 * 60_000)).toBe("41m")
    expect(formatCountdown(60 * 60_000)).toBe("1h")
    expect(formatCountdown(102 * 60_000)).toBe("1h 42m")
  })
})
