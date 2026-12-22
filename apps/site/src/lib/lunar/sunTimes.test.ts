import { describe, expect, test } from "bun:test"
import { getHoChiMinhSunTimes, getSunriseSunset } from "./sunTimes"

function minutesOf(hhmm: string): number {
  const [hours, minutes] = hhmm.split(":").map(Number)
  return hours * 60 + minutes
}

function expectNear(actual: string | null, expected: string, toleranceMinutes = 2) {
  expect(actual).not.toBeNull()
  expect(Math.abs(minutesOf(actual ?? "") - minutesOf(expected))).toBeLessThanOrEqual(
    toleranceMinutes,
  )
}

describe("sunrise and sunset", () => {
  test("matches Ho Chi Minh City on the December 2026 solstice", () => {
    const times = getHoChiMinhSunTimes(2026, 12, 22)
    expectNear(times.sunrise, "06:06")
    expectNear(times.sunset, "17:36")
  })

  test("matches Hanoi on the June 2026 solstice", () => {
    const times = getSunriseSunset(2026, 6, 21, 21.0285, 105.8542)
    expectNear(times.sunrise, "05:15")
    expectNear(times.sunset, "18:40")
  })

  test("matches Hanoi on 22 December 2026", () => {
    const times = getSunriseSunset(2026, 12, 22, 21.0285, 105.8542)
    expectNear(times.sunrise, "06:29")
    expectNear(times.sunset, "17:20")
  })
})
