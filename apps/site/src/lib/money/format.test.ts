import { describe, expect, test } from "bun:test"
import {
  formatDateKeyShort,
  formatMoney,
  formatMonthKey,
  formatMonthKeyAxis,
  humanizePropertyKey,
  niceTicks,
} from "./format"

describe("money formatting", () => {
  test("money uses the currency's own digits and never fails on an unknown code", () => {
    expect(formatMoney(19, "USD", "en-US")).toBe("$19.00")
    expect(formatMoney(59000, "VND", "vi-VN").replace(/\s/g, " ")).toBe("59.000 ₫")
    expect(formatMoney(12.5, "not-a-code", "en-US")).toBe("12.5 not-a-code")
  })

  test("dates and months", () => {
    expect(formatDateKeyShort("2026-12-27", "en-GB")).toBe("27 Dec 2026")
    expect(formatDateKeyShort("2026-12-27", "en-GB", "2026")).toBe("27 Dec")
    expect(formatMonthKey("2027-01", "en-GB")).toBe("Jan")
    expect(formatMonthKey("2027-01", "en-GB", true)).toBe("Jan 2027")
    expect(formatMonthKeyAxis("2027-01", "en-GB")).toBe("Jan")
    // Vietnamese short months are long ("thg 12" / "Tháng 12"): the axis shows the number.
    expect(formatMonthKeyAxis("2026-12", "vi-VN")).toBe("12")
  })

  test("property names read as words", () => {
    expect(humanizePropertyKey("renewsOn")).toBe("Renews on")
    expect(humanizePropertyKey("warranty_until")).toBe("Warranty until")
    expect(humanizePropertyKey("Renews")).toBe("Renews")
    expect(humanizePropertyKey("Auto-renew")).toBe("Auto renew")
  })

  test("ticks are round and cover the maximum", () => {
    expect(niceTicks(0)).toEqual([0])
    expect(niceTicks(100)).toEqual([0, 50, 100])
    expect(niceTicks(219.58)).toEqual([0, 100, 200, 300])
    expect(niceTicks(59000)).toEqual([0, 20000, 40000, 60000])
    expect(niceTicks(7)).toEqual([0, 2.5, 5, 7.5])
    const ticks = niceTicks(1234567)
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(1234567)
    expect(ticks.length).toBeLessThanOrEqual(5)
  })
})
