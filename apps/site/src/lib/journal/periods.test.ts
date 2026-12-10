import { describe, expect, test } from "bun:test"
import {
  convertHorizonPreservingContext,
  getPastEchoTargets,
  periodKeyForDate,
  resolveJournalPeriod,
  stepPeriodKey,
} from "./periods"

describe("journal horizon period helpers", () => {
  test("computes accurate ISO-8601 week keys including year-boundary 53-week years", () => {
    expect(periodKeyForDate("week", "2026-12-10")).toBe("2026-W50")
    expect(periodKeyForDate("week", "2026-12-31")).toBe("2026-W53")
    expect(periodKeyForDate("week", "2027-01-01")).toBe("2026-W53")
    expect(periodKeyForDate("week", "2027-01-04")).toBe("2027-W01")

    const w50 = resolveJournalPeriod("week", "2026-W50")
    expect(w50?.startDateStr).toBe("2026-12-07")
    expect(w50?.endDateStr).toBe("2026-12-13")
    expect(w50?.parentPeriodKey).toBe("2026-12")

    const w53 = resolveJournalPeriod("week", "2026-W53")
    expect(w53?.startDateStr).toBe("2026-12-28")
    expect(w53?.endDateStr).toBe("2027-01-03")

    // 2025 only has 52 ISO weeks
    expect(resolveJournalPeriod("week", "2025-W53")).toBeNull()
    expect(resolveJournalPeriod("week", "2026-W54")).toBeNull()
  })

  test("resolves day, month, quarter, and year bounds with parent/child hierarchy", () => {
    const day = resolveJournalPeriod("day", "2026-12-10")
    expect(day?.startDateStr).toBe("2026-12-10")
    expect(day?.parentHorizon).toBe("week")
    expect(day?.parentPeriodKey).toBe("2026-W50")

    const month = resolveJournalPeriod("month", "2026-02")
    expect(month?.startDateStr).toBe("2026-02-01")
    expect(month?.endDateStr).toBe("2026-02-28")
    expect(month?.parentPeriodKey).toBe("2026-Q1")

    const q4 = resolveJournalPeriod("quarter", "2026-Q4")
    expect(q4?.startDateStr).toBe("2026-10-01")
    expect(q4?.endDateStr).toBe("2026-12-31")
    expect(q4?.parentPeriodKey).toBe("2026")
    expect(q4?.childHorizon).toBe("month")

    const y = resolveJournalPeriod("year", "2026")
    expect(y?.startDateStr).toBe("2026-01-01")
    expect(y?.endDateStr).toBe("2026-12-31")
    expect(y?.parentHorizon).toBeNull()
    expect(y?.childHorizon).toBe("quarter")
  })

  test("steps period keys cleanly across year boundaries", () => {
    expect(stepPeriodKey("day", "2026-12-31", 1)).toBe("2027-01-01")
    expect(stepPeriodKey("week", "2026-W53", 1)).toBe("2027-W01")
    expect(stepPeriodKey("week", "2027-W01", -1)).toBe("2026-W53")
    expect(stepPeriodKey("month", "2026-12", 1)).toBe("2027-01")
    expect(stepPeriodKey("month", "2026-01", -1)).toBe("2025-12")
    expect(stepPeriodKey("quarter", "2026-Q4", 1)).toBe("2027-Q1")
    expect(stepPeriodKey("quarter", "2026-Q1", -1)).toBe("2025-Q4")
    expect(stepPeriodKey("year", "2026", 1)).toBe("2027")
  })

  test("converts horizons preserving context and handles leap-day past echoes", () => {
    const q4 = resolveJournalPeriod("quarter", "2026-Q4")
    expect(q4).not.toBeNull()
    if (!q4) return
    expect(convertHorizonPreservingContext("day", q4, "2026-12-10")).toBe("2026-12-10")
    expect(convertHorizonPreservingContext("month", q4, "2025-05-01")).toBe("2026-10")

    const leapEchoes = getPastEchoTargets("day", "2024-02-29")
    expect(leapEchoes).toEqual([
      { label: "1 Year Ago", horizon: "day", periodKey: "2023-02-28" },
      { label: "1 Month Ago", horizon: "day", periodKey: "2024-01-29" },
    ])
  })
})
