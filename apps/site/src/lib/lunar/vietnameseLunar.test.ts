import { describe, expect, test } from "bun:test"
import {
  formatCompactLunarCell,
  formatIsoDateParts,
  getDayLunarAlmanac,
  getLeapMonthOfLunarYear,
  getLunarMonthLength,
  getUpcomingLunarMilestones,
  jdFromDate,
  jdToDate,
  lunarToSolar,
  resolveNextLunarOccurrences,
  solarToLunar,
} from "./vietnameseLunar"

describe("Vietnamese Lunar Calendar engine (UTC+7)", () => {
  test("matches verified Vietnamese Tết Nguyên Đán dates and Can Chi benchmarks", () => {
    const tet2024 = getDayLunarAlmanac("2024-02-10")
    expect(tet2024).not.toBeNull()
    expect(tet2024?.lunarYear).toBe(2024)
    expect(tet2024?.lunarMonth).toBe(1)
    expect(tet2024?.lunarDay).toBe(1)
    expect(tet2024?.isLeapMonth).toBe(false)
    expect(tet2024?.canChiYear).toBe("Giáp Thìn")
    expect(tet2024?.canChiMonth).toBe("Bính Dần")
    expect(tet2024?.canChiDay).toBe("Giáp Thìn")
    expect(tet2024?.lunarHoliday).toBe("Mùng 1 Tết Nguyên Đán")
    expect(tet2024?.hoangDaoHours).toHaveLength(6)

    const tet2025 = getDayLunarAlmanac("2025-01-29")
    expect(tet2025?.lunarYear).toBe(2025)
    expect(tet2025?.lunarMonth).toBe(1)
    expect(tet2025?.lunarDay).toBe(1)
    expect(tet2025?.canChiYear).toBe("Ất Tỵ")

    const tet2026 = getDayLunarAlmanac("2026-02-17")
    expect(tet2026?.lunarYear).toBe(2026)
    expect(tet2026?.lunarMonth).toBe(1)
    expect(tet2026?.lunarDay).toBe(1)
    expect(tet2026?.canChiYear).toBe("Bính Ngọ")

    const tet2027 = getDayLunarAlmanac("2027-02-06")
    expect(tet2027?.lunarYear).toBe(2027)
    expect(tet2027?.lunarMonth).toBe(1)
    expect(tet2027?.lunarDay).toBe(1)
    expect(tet2027?.canChiYear).toBe("Đinh Mùi")
  })

  test("identifies Vietnamese leap months accurately", () => {
    expect(getLeapMonthOfLunarYear(2023)).toBe(2)
    expect(getLeapMonthOfLunarYear(2024)).toBeNull()
    expect(getLeapMonthOfLunarYear(2025)).toBe(6)
    expect(getLeapMonthOfLunarYear(2026)).toBeNull()
    expect(getLeapMonthOfLunarYear(2028)).toBe(5)

    // 2025 leap month 6 day 1 should exist and round-trip cleanly
    const leap6 = lunarToSolar(2025, 6, 1, true)
    expect(leap6).not.toBeNull()
    if (leap6) {
      const back = solarToLunar(leap6.year, leap6.month, leap6.day)
      expect(back.lunarYear).toBe(2025)
      expect(back.lunarMonth).toBe(6)
      expect(back.lunarDay).toBe(1)
      expect(back.isLeapMonth).toBe(true)
    }
  })

  test("round-trips solarToLunar and lunarToSolar for every day from 2020-01-01 to 2035-12-31", () => {
    const startJd = jdFromDate(1, 1, 2020)
    const endJd = jdFromDate(31, 12, 2035)
    let count = 0

    for (let jd = startJd; jd <= endJd; jd += 1) {
      const solar = jdToDate(jd)
      const lunar = solarToLunar(solar.year, solar.month, solar.day)
      expect(lunar.jd).toBe(jd)
      expect(lunar.lunarDay).toBeGreaterThanOrEqual(1)
      expect(lunar.lunarDay).toBeLessThanOrEqual(lunar.monthLength)

      const back = lunarToSolar(
        lunar.lunarYear,
        lunar.lunarMonth,
        lunar.lunarDay,
        lunar.isLeapMonth,
      )
      expect(back).not.toBeNull()
      expect(back?.jd).toBe(jd)
      expect(back?.dateStr).toBe(formatIsoDateParts(solar.year, solar.month, solar.day))
      count += 1
    }

    expect(count).toBe(5844)
  })

  test("rejects non-existent leap months and day 30 in 29-day short months (tháng thiếu)", () => {
    // 2026 has no leap month
    expect(lunarToSolar(2026, 6, 1, true)).toBeNull()
    expect(getLunarMonthLength(2026, 6, true)).toBeNull()

    // Find a 29-day month in 2026 and verify day 30 is strictly rejected
    let shortMonth: number | null = null
    for (let m = 1; m <= 12; m += 1) {
      if (getLunarMonthLength(2026, m, false) === 29) {
        shortMonth = m
        break
      }
    }
    expect(shortMonth).not.toBeNull()
    if (shortMonth !== null) {
      expect(lunarToSolar(2026, shortMonth, 29, false)).not.toBeNull()
      expect(lunarToSolar(2026, shortMonth, 30, false)).toBeNull()
    }
  })

  test("resolveNextLunarOccurrences falls back day 30 to day 29 on tháng thiếu", () => {
    // Month 12 of lunar year 2024..2030 includes multiple 29-day Chạp months (e.g. 2024, 2025, 2026)
    const occurrences = resolveNextLunarOccurrences({
      lunarMonth: 12,
      lunarDay: 30,
      fromSolarYear: 2025,
      count: 6,
      shortMonthFallback: "last_day",
    })
    expect(occurrences).toHaveLength(6)
    for (const occ of occurrences) {
      expect(occ.solarYear).toBeGreaterThanOrEqual(2025)
      if (occ.adjustedTo29) {
        expect(occ.resolvedLunarDay).toBe(29)
      } else {
        expect(occ.resolvedLunarDay).toBe(30)
      }
    }
    expect(occurrences.some((occ) => occ.adjustedTo29)).toBe(true)
  })

  test("getUpcomingLunarMilestones returns sorted upcoming Rằm, Mùng 1, and holidays", () => {
    const milestones = getUpcomingLunarMilestones("2026-12-10", 6)
    expect(milestones).toHaveLength(6)
    for (let i = 0; i < milestones.length; i += 1) {
      expect(milestones[i].daysUntil).toBeGreaterThanOrEqual(0)
      if (i > 0) {
        expect(milestones[i].daysUntil).toBeGreaterThanOrEqual(milestones[i - 1].daysUntil)
      }
    }
    expect(milestones.some((m) => m.kind === "ram")).toBe(true)
    expect(milestones.some((m) => m.kind === "mung1")).toBe(true)
    expect(milestones.some((m) => m.title.includes("Tết"))).toBe(true)
  })

  test("formatCompactLunarCell marks Mùng 1, Rằm, and 1st solar day cleanly", () => {
    const tet = solarToLunar(2026, 2, 17)
    const tetCell = formatCompactLunarCell(tet, false)
    expect(tetCell.label).toBe("1/1")
    expect(tetCell.isMung1).toBe(true)
    expect(tetCell.isRam).toBe(false)
    expect(tetCell.holiday).toBe("Mùng 1 Tết Nguyên Đán")

    const ramThangGieng = lunarToSolar(2026, 1, 15, false)
    expect(ramThangGieng).not.toBeNull()
    if (ramThangGieng) {
      const ramLunar = solarToLunar(ramThangGieng.year, ramThangGieng.month, ramThangGieng.day)
      const ramCell = formatCompactLunarCell(ramLunar, false)
      expect(ramCell.isRam).toBe(true)
      expect(ramCell.holiday).toBe("Tết Nguyên Tiêu (Rằm tháng Giêng)")
    }
  })
})
