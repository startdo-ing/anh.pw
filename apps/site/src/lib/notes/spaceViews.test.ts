import { describe, expect, test } from "bun:test"
import type { MemoFilterable } from "./listing"
import {
  applySpaceView,
  BUILTIN_SPACE_VIEW_GRID,
  BUILTIN_SPACE_VIEW_LIST,
  BUILTIN_SPACE_VIEW_NEW,
  BUILTIN_SPACE_VIEW_TABLE,
  calculateSpaceViewColumn,
  collectFractionalAmountKeys,
  collectLifecycleKeys,
  describeSpaceDate,
  formatSpaceCellText,
  formatSpaceDate,
  groupSpaceMemos,
  notePreview,
  noteTitle,
  resolveSpaceColumnTypes,
  resolveSpaceViewLayout,
  sameSpaceViewConfig,
  sanitizeSpaceViewLayout,
  sanitizeSpaceViewSort,
  sanitizeSpaceViewTotals,
  spaceChipHue,
  spaceUrlHost,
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

describe("space view presentation helpers", () => {
  const TODAY = "2026-12-25"

  function memo(
    id: string,
    content: string,
    custom: Record<string, unknown> = {},
    extra: Record<string, unknown> = {},
  ) {
    return {
      id,
      content,
      space: "Subscriptions",
      isPinned: false,
      createdAt: new Date("2026-12-01T00:00:00Z"),
      metadata: { custom, ...extra },
    }
  }

  test("noteTitle strips Markdown markers, links, refs and trailing tags", () => {
    expect(noteTitle("# Claude Max\n\nDaily driver")).toBe("Claude Max")
    expect(noteTitle("\n\n## **Bold** title #subscription")).toBe("Bold title")
    expect(noteTitle("- [ ] Renew passport\n- [x] Pay bill")).toBe("Renew passport")
    expect(noteTitle("> A [linked](https://example.com) quote")).toBe("A linked quote")
    expect(noteTitle("See [[note:0f1e2d3c-0000-4000-8000-000000000000|the plan]] first")).toBe(
      "See the plan first",
    )
    expect(noteTitle("#tagonly")).toBe("Untitled")
    expect(noteTitle("")).toBe("Untitled")
  })

  test("notePreview skips the title line and truncates on a budget", () => {
    expect(notePreview("# Title\n\nFirst line.\nSecond line. #tag")).toBe(
      "First line. Second line.",
    )
    expect(notePreview("Only a title")).toBe("")
    const long = notePreview(`# T\n${"word ".repeat(80)}`, 40)
    expect(long.length).toBeLessThanOrEqual(40)
    expect(long.endsWith("…")).toBe(true)
  })

  test("resolveSpaceColumnTypes prefers declared types and infers the rest", () => {
    const memos = [
      memo(
        "a",
        "A",
        { Cost: 19, Renews: "2027-01-04", Site: "https://a.example", Seats: "3", Mixed: "x" },
        { customTypes: { Cost: "currency" } },
      ),
      memo("b", "B", { Cost: 4.2, Renews: "2027-02-01", Site: "https://b.example", Mixed: 7 }),
      memo("c", "C", { Auto: true }),
    ]
    expect(
      resolveSpaceColumnTypes(memos, ["Cost", "Renews", "Site", "Seats", "Mixed", "Auto", "Nope"]),
    ).toEqual({
      Cost: "currency",
      Renews: "date",
      Site: "url",
      Seats: "number",
      Mixed: "text",
      Auto: "boolean",
      Nope: "text",
    })
  })

  test("formatSpaceCellText formats by type", () => {
    const opts = { locale: "en-US", todayKey: TODAY }
    expect(formatSpaceCellText(1234.5, "currency", opts)).toBe("1,234.50")
    expect(formatSpaceCellText(100, "currency", opts)).toBe("100")
    expect(formatSpaceCellText(100, "currency", { ...opts, alwaysCents: true })).toBe("100.00")
    expect(formatSpaceCellText("12000", "number", opts)).toBe("12,000")
    expect(formatSpaceCellText(0.333333, "number", opts)).toBe("0.33")
    expect(formatSpaceCellText("2027-01-04", "date", opts)).toBe("Jan 4, 2027")
    expect(formatSpaceCellText("2026-12-27", "date", opts)).toBe("Dec 27")
    expect(formatSpaceCellText(true, "boolean", opts)).toBe("Yes")
    expect(formatSpaceCellText(false, "boolean", opts)).toBe("No")
    expect(formatSpaceCellText("https://www.figma.com/files", "url", opts)).toBe("figma.com")
    expect(formatSpaceCellText("", "text", opts)).toBe("")
    expect(formatSpaceCellText(null, "date", opts)).toBe("")
    expect(formatSpaceCellText("not-a-date", "date", opts)).toBe("not-a-date")
  })

  test("formatSpaceDate does not drift across time zones", () => {
    expect(formatSpaceDate("2027-01-01", "en-US")).toBe("Jan 1, 2027")
    expect(formatSpaceDate("2026-12-31", "en-US", TODAY)).toBe("Dec 31")
  })

  test("describeSpaceDate words the distance and sets the tone", () => {
    expect(describeSpaceDate(TODAY, TODAY, true)).toEqual({
      days: 0,
      label: "today",
      tone: "today",
    })
    expect(describeSpaceDate("2026-12-26", TODAY, true).label).toBe("tomorrow")
    expect(describeSpaceDate("2026-12-27", TODAY, true)).toEqual({
      days: 2,
      label: "in 2 days",
      tone: "soon",
    })
    expect(describeSpaceDate("2027-01-04", TODAY, true)).toEqual({
      days: 10,
      label: "in 10 days",
      tone: "upcoming",
    })
    expect(describeSpaceDate("2026-11-30", TODAY, true)).toEqual({
      days: -25,
      label: "4 weeks ago",
      tone: "expired",
    })
    expect(describeSpaceDate("2027-06-21", TODAY, true).label).toBe("in 6 months")
    // A purchase date in the past is not "expired".
    expect(describeSpaceDate("2024-08-02", TODAY, false)).toEqual({
      days: -875,
      label: "2 years ago",
      tone: "past",
    })
    expect(describeSpaceDate("2026-12-24", TODAY, false).label).toBe("yesterday")
  })

  test("collectLifecycleKeys follows the reminder rules", () => {
    const withRoles = [
      memo(
        "a",
        "A",
        { Bought: "2025-03-12", Warranty: "2028-03-12" },
        {
          customTypes: { Bought: "date", Warranty: "date" },
          customRoles: { Warranty: "lifecycle" },
        },
      ),
    ]
    expect([...collectLifecycleKeys(withRoles)]).toEqual(["Warranty"])
    const withoutRoles = [memo("b", "B", { Renews: "2027-01-04", Cost: 3 })]
    expect([...collectLifecycleKeys(withoutRoles)]).toEqual(["Renews"])
  })

  test("groupSpaceMemos orders by declared options, keeps row order, puts empties last", () => {
    const options = { customOptions: { Status: ["Active", "Trial", "Cancelled"] } }
    const memos = [
      memo("1", "One", { Status: "Cancelled" }, options),
      memo("2", "Two", { Status: "Active" }, options),
      memo("3", "Three", {}, options),
      memo("4", "Four", { Status: "Active" }, options),
      memo("5", "Five", { Status: "Paused" }, options),
      memo("6", "Six", { Status: "Trial" }, options),
    ]
    const groups = groupSpaceMemos(memos, "Status", { type: "select" })
    expect(groups.map((g) => g.label)).toEqual([
      "Active",
      "Trial",
      "Cancelled",
      "Paused",
      "No Status",
    ])
    expect(groups[0]?.memos.map((m) => m.id)).toEqual(["2", "4"])
    expect(groups.at(-1)?.value).toBe("")
  })

  test("groupSpaceMemos sorts numbers numerically and labels booleans and dates", () => {
    const memos = [
      memo("1", "A", { Seats: 10 }),
      memo("2", "B", { Seats: 2 }),
      memo("3", "C", { Seats: 2 }),
    ]
    expect(groupSpaceMemos(memos, "Seats", { type: "number" }).map((g) => g.label)).toEqual([
      "2",
      "10",
    ])
    const flags = [memo("1", "A", { Auto: true }), memo("2", "B", { Auto: false })]
    expect(
      groupSpaceMemos(flags, "Auto", { type: "boolean" })
        .map((g) => g.label)
        .sort(),
    ).toEqual(["No", "Yes"])
    const dated = [memo("1", "A", { Renews: "2027-01-04" })]
    expect(
      groupSpaceMemos(dated, "Renews", { type: "date", locale: "en-US", todayKey: TODAY })[0]
        ?.label,
    ).toBe("Jan 4, 2027")
  })

  test("spaceChipHue is stable, case-insensitive and within the palette", () => {
    expect(spaceChipHue("Active")).toBe(spaceChipHue(" active "))
    for (const value of ["Active", "Trial", "Paused", "Cancelled", "AI", "Cloud", ""]) {
      const hue = spaceChipHue(value)
      expect(hue).toBeGreaterThanOrEqual(0)
      expect(hue).toBeLessThan(6)
    }
  })

  test("collectFractionalAmountKeys finds currency columns that need cents", () => {
    const memos = [
      memo("1", "A", { Cost: 100, Price: 20, Seats: 1.5 }),
      memo("2", "B", { Cost: 12.5, Price: 5 }),
    ]
    const types = { Cost: "currency", Price: "currency", Seats: "number" } as const
    expect([...collectFractionalAmountKeys(memos, types)]).toEqual(["Cost"])
  })

  test("calculateSpaceViewColumn can format money like the column", () => {
    const memos = [
      memo("1", "A", { Cost: 20 }),
      memo("2", "B", { Cost: 13.7 }),
      memo("3", "C", { Cost: 1200 }),
    ]
    expect(calculateSpaceViewColumn(memos, "Cost", "sum")).toBe("1,233.7")
    expect(
      calculateSpaceViewColumn(memos, "Cost", "sum", {
        amount: true,
        alwaysCents: true,
        locale: "en-US",
      }),
    ).toBe("1,233.70")
    expect(
      calculateSpaceViewColumn(memos.slice(0, 1), "Cost", "max", {
        amount: true,
        alwaysCents: true,
      }),
    ).toBe("20.00")
    expect(calculateSpaceViewColumn(memos, "Cost", "count", { amount: true })).toBe("3")
  })

  test("spaceChipHue can be limited to fewer slots", () => {
    for (const value of ["AI", "Cloud", "Media", "Design", "Dev", "Productivity"]) {
      expect(spaceChipHue(value, 4)).toBeLessThan(4)
    }
  })

  test("spaceUrlHost only accepts http(s) URLs", () => {
    expect(spaceUrlHost("https://www.notion.so/page")).toBe("notion.so")
    expect(spaceUrlHost("javascript:alert(1)")).toBeNull()
    expect(spaceUrlHost("notion.so")).toBeNull()
    expect(spaceUrlHost(42)).toBeNull()
  })

  test("sanitizeSpaceViewSort keeps an optional groupBy", () => {
    expect(sanitizeSpaceViewSort({ key: "Cost", dir: "asc", groupBy: " Status " })).toEqual({
      key: "Cost",
      dir: "asc",
      groupBy: "Status",
    })
    expect(sanitizeSpaceViewSort({ key: "Cost", dir: "asc", groupBy: 5 })).toEqual({
      key: "Cost",
      dir: "asc",
    })
  })

  test("sameSpaceViewConfig ignores ordering noise but sees real changes", () => {
    const base = {
      filter: {
        search: "",
        conditions: [{ key: "Status", op: "contains" as const, value: "act" }],
      },
      sort: { key: "createdAt", dir: "desc" as const },
      columns: ["Cost", "Status"],
      totals: { Cost: "sum" as const, Status: "none" as const },
    }
    expect(
      sameSpaceViewConfig(base, {
        ...base,
        filter: { conditions: [...base.filter.conditions] },
        totals: { Cost: "sum" },
      }),
    ).toBe(true)
    expect(sameSpaceViewConfig(base, { ...base, sort: { key: "Cost", dir: "desc" } })).toBe(false)
    expect(sameSpaceViewConfig(base, { ...base, sort: { ...base.sort, groupBy: "Status" } })).toBe(
      false,
    )
    expect(sameSpaceViewConfig(base, { ...base, columns: ["Status", "Cost"] })).toBe(false)
    expect(sameSpaceViewConfig(base, { ...base, filter: { search: "x", conditions: [] } })).toBe(
      false,
    )
  })
})
