import { describe, expect, test } from "bun:test"
import {
  buildPrefixOffsets,
  columnCountFromWidth,
  computeInitialRange,
  computeVirtualRange,
  distributeLeftToRight,
  gridRowCount,
  measuredOrEstimate,
} from "./virtualWindow"

describe("virtual window math", () => {
  test("measuredOrEstimate prefers a positive measured size", () => {
    expect(measuredOrEstimate(180, 220)).toBe(180)
    expect(measuredOrEstimate(0, 220)).toBe(220)
    expect(measuredOrEstimate(undefined, 220)).toBe(220)
  })

  test("buildPrefixOffsets includes gaps between items only", () => {
    const { offsets, totalSize } = buildPrefixOffsets(3, () => 100, 10)
    expect(offsets).toEqual([0, 110, 220, 320])
    expect(totalSize).toBe(320)
  })

  test("computeVirtualRange windows items around the viewport with overscan", () => {
    const { offsets } = buildPrefixOffsets(20, () => 100, 0)
    const range = computeVirtualRange({
      count: 20,
      offsets,
      scrollOffset: 450,
      viewportSize: 200,
      overscanPx: 50,
    })
    expect(range.start).toBe(4)
    expect(range.end).toBe(7)
    expect(range.padStart).toBe(400)
    expect(range.padEnd).toBe(1300)
    expect(range.totalSize).toBe(2000)
  })

  test("computeVirtualRange keeps a spacer when scrolled past the list", () => {
    const { offsets, totalSize } = buildPrefixOffsets(5, () => 80, 0)
    const range = computeVirtualRange({
      count: 5,
      offsets,
      scrollOffset: 900,
      viewportSize: 200,
      overscanPx: 0,
    })
    expect(range.start).toBe(5)
    expect(range.end).toBe(5)
    expect(range.padStart).toBe(totalSize)
    expect(range.padEnd).toBe(0)
  })

  test("computeInitialRange renders a prefix and estimates the rest", () => {
    const range = computeInitialRange(10, 50, 10, 4)
    expect(range.start).toBe(0)
    expect(range.end).toBe(4)
    expect(range.padStart).toBe(0)
    expect(range.totalSize).toBe(10 * 50 + 9 * 10)
    expect(range.padEnd).toBe(350)
  })

  test("distributeLeftToRight fills columns in reading order", () => {
    expect(distributeLeftToRight(["a", "b", "c", "d", "e"], 2)).toEqual([
      ["a", "c", "e"],
      ["b", "d"],
    ])
  })

  test("columnCountFromWidth and gridRowCount cover auto-fill grids", () => {
    expect(columnCountFromWidth(640, 200, 16)).toBe(3)
    expect(gridRowCount(10, 3)).toBe(4)
    expect(gridRowCount(0, 3)).toBe(0)
  })
})
