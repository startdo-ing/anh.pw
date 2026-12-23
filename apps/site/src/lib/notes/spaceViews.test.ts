import { describe, expect, test } from "bun:test"
import type { MemoFilterable } from "./listing"
import { applySpaceView, sumSpaceViewTotals } from "./spaceViews"

function memo(
  id: string,
  custom: Record<string, string | number | boolean | null>,
  createdAt = "2026-12-01T00:00:00.000Z",
): MemoFilterable {
  return {
    id,
    content: id,
    isPinned: false,
    space: "Subscriptions",
    metadata: { custom },
    createdAt,
  }
}

describe("space views", () => {
  const today = "2026-12-23"
  const items = [
    memo("a", { cost: 10, renewsOn: "2026-12-20", status: "active" }),
    memo("b", { cost: 25, renewsOn: "2026-12-25", status: "active" }),
    memo("c", { cost: 5, renewsOn: "2027-01-10", status: "paused" }),
  ]

  test("filters this month and expired lifecycle dates", () => {
    const thisMonth = applySpaceView(
      items,
      {
        filter: { conditions: [{ key: "renewsOn", op: "this_month" }] },
        sort: { key: "createdAt", dir: "desc" },
      },
      today,
    )
    expect(thisMonth.map((m) => m.id)).toEqual(["a", "b"])

    const expired = applySpaceView(
      items,
      {
        filter: { conditions: [{ key: "renewsOn", op: "expired" }] },
        sort: { key: "createdAt", dir: "desc" },
      },
      today,
    )
    expect(expired.map((m) => m.id)).toEqual(["a"])
  })

  test("sorts by property and sums the current filter", () => {
    const sorted = applySpaceView(
      items,
      {
        filter: { conditions: [{ key: "status", op: "eq", value: "active" }] },
        sort: { key: "cost", dir: "desc" },
      },
      today,
    )
    expect(sorted.map((m) => m.id)).toEqual(["b", "a"])
    expect(sumSpaceViewTotals(sorted, ["cost"])).toEqual({ cost: 35 })
  })
})
