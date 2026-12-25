import { describe, expect, it } from "bun:test"
import { bucketByWeek, niceMax, startOfWeek } from "./activity"

// Friday 25 December 2026, 10:00 in Asia/Ho_Chi_Minh (UTC+7).
const NOW = new Date("2026-12-25T03:00:00Z")

describe("startOfWeek", () => {
  it("returns Monday 00:00 in the owner's zone", () => {
    expect(startOfWeek(NOW).toISOString()).toBe("2026-12-20T17:00:00.000Z")
  })

  it("treats late Sunday UTC as Monday in UTC+7", () => {
    expect(startOfWeek(new Date("2026-12-20T18:00:00Z")).toISOString()).toBe(
      "2026-12-20T17:00:00.000Z",
    )
    expect(startOfWeek(new Date("2026-12-20T16:59:00Z")).toISOString()).toBe(
      "2026-12-13T17:00:00.000Z",
    )
  })

  it("honours another offset", () => {
    expect(startOfWeek(NOW, 0).toISOString()).toBe("2026-12-21T00:00:00.000Z")
  })
})

describe("bucketByWeek", () => {
  it("returns the requested number of weeks, oldest first, ending with the current week", () => {
    const weeks = bucketByWeek([], NOW, { weeks: 12 })
    expect(weeks).toHaveLength(12)
    expect(weeks.at(-1)).toMatchObject({
      label: "21 Dec",
      rangeLabel: "21–27 Dec",
      isCurrent: true,
      count: 0,
    })
    expect(weeks[0]).toMatchObject({ label: "5 Oct", isCurrent: false })
    expect(weeks.filter((week) => week.isCurrent)).toHaveLength(1)
  })

  it("counts dates in the right week and ignores dates outside the range", () => {
    const weeks = bucketByWeek(
      [
        new Date("2026-12-25T02:00:00Z"), // this week
        new Date("2026-12-20T17:00:00Z"), // this week, first instant
        new Date("2026-12-20T16:59:59Z"), // last week, last instant
        new Date("2026-12-14T09:00:00Z"), // last week
        new Date("2025-01-01T00:00:00Z"), // too old
        new Date("2027-02-01T00:00:00Z"), // future
        new Date("not a date"),
      ],
      NOW,
      { weeks: 4 },
    )
    expect(weeks.map((week) => week.count)).toEqual([0, 0, 2, 2])
  })

  it("labels a week that crosses a month boundary", () => {
    const weeks = bucketByWeek([], new Date("2027-01-01T03:00:00Z"), { weeks: 1 })
    expect(weeks[0]?.rangeLabel).toBe("28 Dec – 3 Jan")
  })
})

describe("niceMax", () => {
  it("never goes below 4 and rounds up to a tidy step", () => {
    expect(niceMax(0)).toBe(4)
    expect(niceMax(3)).toBe(4)
    expect(niceMax(5)).toBe(5)
    expect(niceMax(7)).toBe(8)
    expect(niceMax(13)).toBe(20)
    expect(niceMax(45)).toBe(50)
    expect(niceMax(Number.NaN)).toBe(4)
  })
})
