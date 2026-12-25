import { describe, expect, it } from "bun:test"
import { bucketByWeek, siteToday, weekStartOf } from "./activityBuckets"

describe("weekStartOf", () => {
  it("returns the Monday of the week", () => {
    expect(weekStartOf("2026-12-25")).toBe("2026-12-21") // Friday
    expect(weekStartOf("2026-12-21")).toBe("2026-12-21") // Monday
    expect(weekStartOf("2026-12-27")).toBe("2026-12-21") // Sunday
    expect(weekStartOf("2027-01-01")).toBe("2026-12-28") // crosses the year
  })
})

describe("bucketByWeek", () => {
  it("builds consecutive weeks ending with the current one", () => {
    const activity = bucketByWeek([], 4, "2026-12-25")
    expect(activity.weeks.map((w) => w.start)).toEqual([
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
      "2026-12-21",
    ])
    expect(activity.total).toBe(0)
    expect(activity.lastDate).toBeNull()
  })

  it("sums days into their week and tracks the latest day", () => {
    const activity = bucketByWeek(
      [
        { date: "2026-12-21", count: 2 },
        { date: "2026-12-24", count: 1 },
        { date: "2026-12-08", count: 3 },
      ],
      4,
      "2026-12-25",
    )
    expect(activity.weeks.map((w) => w.count)).toEqual([0, 3, 0, 3])
    expect(activity.total).toBe(6)
    expect(activity.lastDate).toBe("2026-12-24")
  })

  it("ignores days outside the window, future days and bad rows", () => {
    const activity = bucketByWeek(
      [
        { date: "2026-10-01", count: 9 },
        { date: "2026-12-30", count: 9 },
        { date: "not-a-date", count: 9 },
        { date: "2026-12-22", count: 0 },
        { date: "2026-12-22", count: -4 },
      ],
      2,
      "2026-12-25",
    )
    expect(activity.total).toBe(0)
    expect(activity.weeks.every((w) => w.count === 0)).toBe(true)
  })
})

describe("siteToday", () => {
  it("uses the site timezone, not UTC", () => {
    // 18:30 UTC is already the next day in Ho Chi Minh City (UTC+7).
    expect(siteToday(new Date("2026-12-24T18:30:00Z"))).toBe("2026-12-25")
    expect(siteToday(new Date("2026-12-24T10:00:00Z"))).toBe("2026-12-24")
  })
})
