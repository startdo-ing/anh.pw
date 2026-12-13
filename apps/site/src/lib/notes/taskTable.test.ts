import { describe, expect, test } from "bun:test"
import type { MemoItem } from "../models/memos"
import { resolveMemoTaskSummary } from "./metadata"
import { analyzeTaskContent } from "./taskList"
import {
  type EnrichedTask,
  extractMemoTags,
  extractTaskTitle,
  filterTaskTableItems,
  sortTaskTableItems,
  type TaskTableFilterState,
} from "./taskTable"

function makeEnrichedTask(overrides: {
  id: string
  content: string
  space?: string | null
  isPinned?: boolean
  createdAt?: string
  updatedAt?: string
  metadata?: Record<string, unknown>
}): EnrichedTask {
  const now = new Date("2026-12-08T10:00:00+07:00")
  const memo: MemoItem = {
    id: overrides.id,
    content: overrides.content,
    visibility: "private",
    maturity: "seedling",
    space: overrides.space ?? null,
    streamScope: "main",
    passwordHash: null,
    isPinned: overrides.isPinned ?? false,
    isArchived: false,
    deletedAt: null,
    metadata: overrides.metadata ?? { task: { enabled: true } },
    createdAt: new Date(overrides.createdAt ?? "2026-12-01T09:00:00Z"),
    updatedAt: new Date(overrides.updatedAt ?? "2026-12-02T09:00:00Z"),
  }
  return {
    memo,
    summary: resolveMemoTaskSummary(memo, { now, timeZone: "Asia/Ho_Chi_Minh" }),
    contentAnalysis: analyzeTaskContent(memo.content),
    geo: null,
    geoDisplay: (overrides.metadata?.geo as { label?: string } | undefined)?.label ?? "",
    geoMapUrl: null,
    customEntries: [],
  }
}

const DEFAULT_FILTERS: TaskTableFilterState = {
  search: "",
  status: "all",
  priority: "all",
  due: "all",
  space: "all",
  tag: "all",
  onlyPinned: false,
  onlyWithGeo: false,
}

describe("taskTable helpers", () => {
  test("extractTaskTitle strips markdown prefixes cleanly", () => {
    expect(extractTaskTitle("# Ship table view")).toBe("Ship table view")
    expect(extractTaskTitle("- [ ] Buy **milk** and [bread](https://example.com)")).toBe(
      "Buy milk and bread",
    )
    expect(extractTaskTitle("\n\n   - [x] Done item")).toBe("Done item")
    expect(extractTaskTitle("   ")).toBe("Untitled task")
  })

  test("extractMemoTags deduplicates valid tag strings", () => {
    expect(extractMemoTags({ tags: ["work", "urgent", "work", ""] })).toEqual(["work", "urgent"])
    expect(extractMemoTags(null)).toEqual([])
  })

  test("filterTaskTableItems filters by search, status, priority, due, space, tag, pinned, geo", () => {
    const items = [
      makeEnrichedTask({
        id: "t1",
        content: "- [ ] Prepare Q4 roadmap\n- [x] Draft outline",
        space: "Work",
        isPinned: true,
        metadata: {
          tags: ["planning", "q4"],
          task: { enabled: true, status: "in_progress", priority: "urgent", dueAt: "2026-12-07" },
          geo: { label: "HQ Office" },
        },
      }),
      makeEnrichedTask({
        id: "t2",
        content: "Buy groceries",
        space: "Personal",
        metadata: {
          tags: ["errands"],
          task: { enabled: true, status: "todo", priority: "low", dueAt: "2026-12-08" },
        },
      }),
      makeEnrichedTask({
        id: "t3",
        content: "Archive old docs",
        space: null,
        metadata: {
          tags: ["cleanup"],
          task: { enabled: true, status: "done", priority: null },
        },
      }),
    ]

    expect(
      filterTaskTableItems(items, { ...DEFAULT_FILTERS, search: "roadmap" }).map((i) => i.memo.id),
    ).toEqual(["t1"])

    expect(
      filterTaskTableItems(items, { ...DEFAULT_FILTERS, status: "in_progress" }).map(
        (i) => i.memo.id,
      ),
    ).toEqual(["t1"])

    expect(
      filterTaskTableItems(items, { ...DEFAULT_FILTERS, priority: "none" }).map((i) => i.memo.id),
    ).toEqual(["t3"])

    expect(
      filterTaskTableItems(items, { ...DEFAULT_FILTERS, due: "overdue" }).map((i) => i.memo.id),
    ).toEqual(["t1"])

    expect(
      filterTaskTableItems(items, { ...DEFAULT_FILTERS, due: "no_due" }).map((i) => i.memo.id),
    ).toEqual(["t3"])

    expect(
      filterTaskTableItems(items, { ...DEFAULT_FILTERS, space: "__none__" }).map((i) => i.memo.id),
    ).toEqual(["t3"])

    expect(
      filterTaskTableItems(items, { ...DEFAULT_FILTERS, tag: "errands" }).map((i) => i.memo.id),
    ).toEqual(["t2"])

    expect(
      filterTaskTableItems(items, { ...DEFAULT_FILTERS, onlyPinned: true, onlyWithGeo: true }).map(
        (i) => i.memo.id,
      ),
    ).toEqual(["t1"])
  })

  test("sortTaskTableItems sorts by priority, due, title, and checklist", () => {
    const tLow = makeEnrichedTask({
      id: "a",
      content: "Alpha task",
      metadata: { task: { enabled: true, priority: "low", dueAt: "2026-12-12" } },
    })
    const tUrgent = makeEnrichedTask({
      id: "b",
      content: "Zebra task",
      metadata: { task: { enabled: true, priority: "urgent", dueAt: "2026-12-09" } },
    })
    const tNone = makeEnrichedTask({
      id: "c",
      content: "- [x] One\n- [ ] Two",
      metadata: { task: { enabled: true, priority: null } },
    })

    const byPrioDesc = sortTaskTableItems([tLow, tUrgent, tNone], "priority", "desc")
    expect(byPrioDesc.map((i) => i.memo.id)).toEqual(["b", "a", "c"])

    const byDueAsc = sortTaskTableItems([tNone, tLow, tUrgent], "due", "asc")
    expect(byDueAsc.map((i) => i.memo.id)).toEqual(["b", "a", "c"])

    const byTitleAsc = sortTaskTableItems([tUrgent, tLow], "title", "asc")
    expect(byTitleAsc.map((i) => i.memo.id)).toEqual(["a", "b"])

    const byChecklistDesc = sortTaskTableItems([tLow, tNone], "checklist", "desc")
    expect(byChecklistDesc.map((i) => i.memo.id)).toEqual(["c", "a"])
  })
})
