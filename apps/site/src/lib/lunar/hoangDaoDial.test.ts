import { describe, expect, test } from "bun:test"
import {
  buildHoangDaoDialSegments,
  chiIconForLocale,
  chiIndexForHour,
  DIAL_CENTER,
  INNER_RING,
  OUTER_RING,
} from "./hoangDaoDial"
import { getDayChiHoursForJd, getHoangDaoHoursForJd, solarToLunar } from "./vietnameseLunar"

describe("hoangDaoDial 24h dual-ring geometry", () => {
  const sampleJd = solarToLunar(2026, 12, 26).jd

  test("splits 12 two-hour branches into 6 Day (outer) and 6 Night (inner) segments with 6 auspicious slots matching getHoangDaoHoursForJd", () => {
    const slots = getDayChiHoursForJd(sampleJd)
    const legacy = getHoangDaoHoursForJd(sampleJd)
    expect(slots).toHaveLength(12)
    expect(slots.filter((s) => s.ring === "day")).toHaveLength(6)
    expect(slots.filter((s) => s.ring === "night")).toHaveLength(6)

    const auspiciousChis = slots.filter((s) => s.isAuspicious).map((s) => s.chi)
    expect(auspiciousChis).toEqual(legacy.map((s) => s.chi))
    expect(auspiciousChis).toHaveLength(6)
  })

  test("places Noon (Ngọ) at 12 o'clock on the outer ring and Midnight (Tý) at 12 o'clock on the inner ring", () => {
    const segments = buildHoangDaoDialSegments(sampleJd, "en")
    const byChi = new Map(segments.map((s) => [s.chi, s]))
    const ngo = byChi.get("Ngọ")
    const ty = byChi.get("Tý")
    const mao = byChi.get("Mão")
    const dau = byChi.get("Dậu")

    expect(ngo).toBeDefined()
    expect(ty).toBeDefined()
    expect(mao).toBeDefined()
    expect(dau).toBeDefined()
    if (!ngo || !ty || !mao || !dau) return

    expect(ngo.ring).toBe("day")
    expect(ngo.midAngleDeg).toBe(-90)
    expect(ngo.iconX).toBe(DIAL_CENTER)
    expect(ngo.iconY).toBe(DIAL_CENTER - (OUTER_RING.innerR + OUTER_RING.outerR) / 2)

    expect(ty.ring).toBe("night")
    expect(ty.midAngleDeg).toBe(-90)
    expect(ty.iconX).toBe(DIAL_CENTER)
    expect(ty.iconY).toBe(DIAL_CENTER - (INNER_RING.innerR + INNER_RING.outerR) / 2)

    expect(mao.ring).toBe("day")
    expect(mao.midAngleDeg).toBe(90)
    expect(dau.ring).toBe("night")
    expect(dau.midAngleDeg).toBe(90)
  })

  test("maps 24h clock hours to the correct Earthly Branch index", () => {
    expect(chiIndexForHour(23)).toBe(0) // Tý 23-01
    expect(chiIndexForHour(0)).toBe(0) // Tý 23-01
    expect(chiIndexForHour(1)).toBe(1) // Sửu 01-03
    expect(chiIndexForHour(5)).toBe(3) // Mão 05-07
    expect(chiIndexForHour(12)).toBe(6) // Ngọ 11-13
    expect(chiIndexForHour(17)).toBe(9) // Dậu 17-19
    expect(chiIndexForHour(22)).toBe(11) // Hợi 21-23
  })

  test("adapts Mão icon for Vietnamese Cat vs English/Chinese Rabbit", () => {
    expect(chiIconForLocale("Mão", "vi")).toBe("🐱")
    expect(chiIconForLocale("Mão", "en")).toBe("🐰")
    expect(chiIconForLocale("Mão", "zh")).toBe("🐰")
  })
})
