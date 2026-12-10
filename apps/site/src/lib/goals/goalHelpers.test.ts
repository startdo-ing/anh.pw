import { describe, expect, test } from "bun:test"
import {
  buildGoalSlugKey,
  computeGoalProgressPercent,
  computeGoalStaleness,
  extractGoalMentionSlugs,
} from "./goalHelpers"

describe("goalHelpers", () => {
  test("buildGoalSlugKey folds Vietnamese diacritics and symbols cleanly", () => {
    expect(buildGoalSlugKey("Đọc 12 cuốn sách 2027!")).toBe("doc-12-cuon-sach-2027")
    expect(buildGoalSlugKey("^Run sub-55m 10K")).toBe("run-sub-55m-10k")
    expect(buildGoalSlugKey("   ")).toBe("goal")
  })

  test("computeGoalProgressPercent handles ratios, clamping, and milestone fallback", () => {
    expect(computeGoalProgressPercent({ currentValue: 9, targetValue: 12 })).toBe(75)
    expect(computeGoalProgressPercent({ currentValue: 15, targetValue: 12 })).toBe(100)
    expect(computeGoalProgressPercent({ currentValue: -3, targetValue: 10 })).toBe(0)
    expect(
      computeGoalProgressPercent({
        currentValue: 0,
        targetValue: 0,
        milestones: [
          { id: "1", title: "A", done: true },
          { id: "2", title: "B", done: false },
        ],
      }),
    ).toBe(50)
  })

  test("computeGoalStaleness flags active goals untouched for 14+ days and ignores completed ones", () => {
    expect(
      computeGoalStaleness(
        {
          status: "on_track",
          updatedAt: "2026-11-20T04:00:00Z",
          lastCheckinAt: null,
        },
        "2026-12-10",
      ),
    ).toEqual({
      isStale: true,
      daysSinceTouch: 20,
      label: "No check-in in 20d",
    })

    expect(
      computeGoalStaleness(
        {
          status: "on_track",
          updatedAt: "2026-11-20T04:00:00Z",
          lastCheckinAt: "2026-12-05T04:00:00Z",
        },
        "2026-12-10",
      ).isStale,
    ).toBe(false)

    expect(
      computeGoalStaleness(
        {
          status: "achieved",
          updatedAt: "2026-10-01T04:00:00Z",
          lastCheckinAt: null,
        },
        "2026-12-10",
      ).isStale,
    ).toBe(false)
  })

  test("extractGoalMentionSlugs extracts ^tokens while ignoring exponents like 2^10", () => {
    const md =
      "- [x] Tempo run ^run-10k\nComplexity is 2^10 ops.\nRead chapter 3 (^doc-12-sach) and ^run-10k!"
    expect(extractGoalMentionSlugs(md)).toEqual(["run-10k", "doc-12-sach"])
  })
})
