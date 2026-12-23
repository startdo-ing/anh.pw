import { describe, expect, test } from "bun:test"
import type { MemoFilterable } from "./listing"
import { classifyPulseBucket, collectPulseItems } from "./pulse"

describe("note pulse", () => {
  test("classifies lifecycle buckets from today", () => {
    expect(classifyPulseBucket("2026-12-20", "2026-12-23")).toBe("expired")
    expect(classifyPulseBucket("2026-12-23", "2026-12-23")).toBe("this_week")
    expect(classifyPulseBucket("2026-12-29", "2026-12-23")).toBe("next_week")
    expect(classifyPulseBucket("2026-12-31", "2026-12-23")).toBe("next_week")
    expect(classifyPulseBucket("2026-12-20", "2026-12-02")).toBe("this_month")
    expect(classifyPulseBucket("2027-01-10", "2026-12-23")).toBeNull()
  })

  test("collects lifecycle dates from templated notes", () => {
    const memo: MemoFilterable = {
      id: "n1",
      content: "Figma",
      isPinned: false,
      space: "Subscriptions",
      createdAt: "2026-12-01T00:00:00.000Z",
      metadata: {
        custom: { renewsOn: "2026-12-25", cost: 12 },
        customRoles: { renewsOn: "lifecycle" },
        customTypes: { renewsOn: "date", cost: "currency" },
      } as MemoFilterable["metadata"],
    }
    const items = collectPulseItems([memo], "2026-12-23")
    expect(items).toEqual([
      {
        memoId: "n1",
        title: "Figma",
        space: "Subscriptions",
        propertyKey: "renewsOn",
        dateKey: "2026-12-25",
        bucket: "this_week",
      },
    ])
  })

  test("ignores non-lifecycle dates when roles are present", () => {
    const memo: MemoFilterable = {
      id: "n2",
      content: "Laptop",
      isPinned: false,
      space: "Devices",
      createdAt: "2026-12-01T00:00:00.000Z",
      metadata: {
        custom: { purchasedOn: "2026-12-01", warrantyUntil: "2026-12-24" },
        customRoles: { warrantyUntil: "lifecycle" },
        customTypes: { purchasedOn: "date", warrantyUntil: "date" },
      } as MemoFilterable["metadata"],
    }
    expect(collectPulseItems([memo], "2026-12-23").map((item) => item.propertyKey)).toEqual([
      "warrantyUntil",
    ])
  })
})
