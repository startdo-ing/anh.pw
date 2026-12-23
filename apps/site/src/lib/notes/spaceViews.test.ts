import { describe, expect, test } from "bun:test"
import type { MemoFilterable } from "./listing"
import {
  applySpaceView,
  BUILTIN_SPACE_VIEW_GRID,
  BUILTIN_SPACE_VIEW_LIST,
  BUILTIN_SPACE_VIEW_NEW,
  BUILTIN_SPACE_VIEW_TABLE,
  calculateSpaceViewColumn,
  resolveSpaceViewLayout,
  sanitizeSpaceViewLayout,
  sanitizeSpaceViewTotals,
  sumSpaceViewTotals,
} from "./spaceViews"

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

  test("calculates table footer actions and reads legacy sum columns", () => {
    expect(sanitizeSpaceViewTotals(["cost"])).toEqual({ cost: "sum" })
    expect(sanitizeSpaceViewTotals({ cost: "avg", status: "unique", bad: "nope" })).toEqual({
      cost: "avg",
      status: "unique",
    })
    expect(calculateSpaceViewColumn(items, "cost", "sum")).toBe("40")
    expect(calculateSpaceViewColumn(items, "cost", "avg")).toBe("13.33")
    expect(calculateSpaceViewColumn(items, "status", "unique")).toBe("2")
    expect(calculateSpaceViewColumn(items, "status", "count")).toBe("3")
  })

  test("resolves builtin and saved layouts including grid", () => {
    expect(sanitizeSpaceViewLayout("grid")).toBe("grid")
    expect(sanitizeSpaceViewLayout("nope")).toBe("list")
    expect(sanitizeSpaceViewLayout(undefined, "grid")).toBe("grid")
    expect(resolveSpaceViewLayout(BUILTIN_SPACE_VIEW_GRID)).toBe("grid")
    expect(resolveSpaceViewLayout(BUILTIN_SPACE_VIEW_LIST)).toBe("list")
    expect(resolveSpaceViewLayout(BUILTIN_SPACE_VIEW_TABLE)).toBe("table")
    expect(resolveSpaceViewLayout(BUILTIN_SPACE_VIEW_NEW, null, "table")).toBe("table")
    expect(
      resolveSpaceViewLayout("saved-1", {
        layout: "grid",
      }),
    ).toBe("grid")
  })
})
