import { describe, expect, test } from "bun:test"
import {
  aggregateSidebarStats,
  buildNotesQueryParams,
  createPendingSidebarStats,
  DEFAULT_UNSPACED_SPACE_ID,
  filterAndSortMemos,
  getMemoCalendarDateKeys,
  getSaigonDayBounds,
  getSaigonMonthBounds,
  getUnspacedNoteCount,
  hasTaskChecklist,
  isMemoContentOverflowing,
  isReservedSpaceName,
  type MemoFilterable,
  mergeAndSortMemos,
  mergeKnownSpaces,
  mergePreservingPagedTail,
  normalizeRegisteredSpaces,
  parseNotesQueryParams,
  parseRegisteredSpaces,
  partitionMobilePinnedMemos,
  resolveActiveSidebarStats,
  sortMemos,
  toLocalDateKey,
} from "./listing"

function makeMemo(overrides: Partial<MemoFilterable> & { id: string }): MemoFilterable {
  return {
    content: "note content",
    isPinned: false,
    space: null,
    metadata: null,
    createdAt: "2026-11-20T10:00:00.000Z",
    ...overrides,
  }
}

describe("notes listing helpers", () => {
  test("sortMemos places pinned memos before unpinned, each newest-first", () => {
    const olderUnpinned = makeMemo({ id: "a", createdAt: "2026-11-01T10:00:00.000Z" })
    const newerUnpinned = makeMemo({ id: "b", createdAt: "2026-11-10T10:00:00.000Z" })
    const olderPinned = makeMemo({
      id: "c",
      isPinned: true,
      createdAt: "2026-11-02T10:00:00.000Z",
    })
    const newerPinned = makeMemo({
      id: "d",
      isPinned: true,
      createdAt: "2026-11-08T10:00:00.000Z",
    })

    const sorted = sortMemos([olderUnpinned, newerUnpinned, olderPinned, newerPinned])
    expect(sorted.map((m) => m.id)).toEqual(["d", "c", "b", "a"])
  })

  test("reorders list immediately when a note is pinned or unpinned", () => {
    const list = sortMemos([
      makeMemo({ id: "newest", createdAt: "2026-11-12T10:00:00.000Z" }),
      makeMemo({ id: "middle", createdAt: "2026-11-06T10:00:00.000Z" }),
      makeMemo({ id: "oldest", createdAt: "2026-11-01T10:00:00.000Z" }),
    ])
    expect(list.map((m) => m.id)).toEqual(["newest", "middle", "oldest"])

    const afterPin = sortMemos(list.map((m) => (m.id === "oldest" ? { ...m, isPinned: true } : m)))
    expect(afterPin.map((m) => m.id)).toEqual(["oldest", "newest", "middle"])

    const afterUnpin = sortMemos(
      afterPin.map((m) => (m.id === "oldest" ? { ...m, isPinned: false } : m)),
    )
    expect(afterUnpin.map((m) => m.id)).toEqual(["newest", "middle", "oldest"])
  })

  test("filterAndSortMemos filters by tags, space, tasks, search, local date and keeps pin order", () => {
    const localMorning = new Date(2026, 10, 27, 0, 30, 0)
    const dateKey = toLocalDateKey(localMorning)

    const items: MemoFilterable[] = [
      makeMemo({
        id: "1",
        content: "- [ ] buy milk #daily",
        space: "life",
        metadata: { tags: ["daily"] },
        createdAt: localMorning,
      }),
      makeMemo({
        id: "2",
        content: "- [x] ship fix #daily",
        isPinned: true,
        space: "work",
        metadata: { tags: ["daily"] },
        createdAt: new Date(2026, 10, 26, 12, 0, 0),
      }),
      makeMemo({
        id: "3",
        content: "plain note #other",
        space: "life",
        metadata: { tags: ["other"] },
        createdAt: localMorning,
      }),
    ]

    expect(filterAndSortMemos(items, { tag: "daily" }).map((m) => m.id)).toEqual(["2", "1"])
    expect(filterAndSortMemos(items, { onlyPinned: true }).map((m) => m.id)).toEqual(["2"])
    expect(filterAndSortMemos(items, { onlyTasks: true }).map((m) => m.id)).toEqual(["2", "1"])
    expect(filterAndSortMemos(items, { space: "life", date: dateKey }).map((m) => m.id)).toEqual([
      "1",
      "3",
    ])
    expect(filterAndSortMemos(items, { searchQuery: "MILK" }).map((m) => m.id)).toEqual(["1"])
  })

  test("mergeAndSortMemos deduplicates by id and preserves pinned-first order", () => {
    const existing = [
      makeMemo({ id: "1", content: "old", isPinned: false, createdAt: "2026-11-10T10:00:00.000Z" }),
      makeMemo({ id: "2", content: "two", isPinned: false, createdAt: "2026-11-05T10:00:00.000Z" }),
    ]
    const incoming = [
      makeMemo({
        id: "1",
        content: "updated",
        isPinned: true,
        createdAt: "2026-11-10T10:00:00.000Z",
      }),
      makeMemo({
        id: "3",
        content: "three",
        isPinned: false,
        createdAt: "2026-11-08T10:00:00.000Z",
      }),
    ]

    const merged = mergeAndSortMemos(existing, incoming)
    expect(merged.map((m) => m.id)).toEqual(["1", "3", "2"])
    expect(merged[0]?.content).toBe("updated")
    expect(merged[0]?.isPinned).toBe(true)
  })

  test("hasTaskChecklist detects lowercase/uppercase and bullet variants", () => {
    expect(hasTaskChecklist("- [ ] buy milk")).toBe(true)
    expect(hasTaskChecklist("intro\n\n- [x] done\n- [X] also done")).toBe(true)
    expect(hasTaskChecklist("  * [ ] indented")).toBe(true)
    expect(hasTaskChecklist("- plain bullet")).toBe(false)
  })

  test("buildNotesQueryParams serializes active filters and pagination", () => {
    const params = buildNotesQueryParams(
      {
        onlyPinned: true,
        onlyTasks: true,
        hasGeo: true,
        tag: "work",
        space: "life",
        date: "2026-11-29",
        searchQuery: "  sugar  ",
      },
      { limit: 50, offset: 100 },
    )

    expect(params.get("limit")).toBe("50")
    expect(params.get("offset")).toBe("100")
    expect(params.get("filter")).toBe("pinned,tasks,geo")
    expect(params.get("tag")).toBe("work")
    expect(params.get("space")).toBe("life")
    expect(params.get("date")).toBe("2026-11-29")
    expect(params.get("search")).toBe("sugar")

    const minimal = buildNotesQueryParams({ searchQuery: "   " }, { limit: 50, offset: 0 })
    expect(minimal.toString()).toBe("limit=50")

    const timelineParams = buildNotesQueryParams({ excludeCompleted: true }, { limit: 50 })
    expect(timelineParams.get("excludeCompleted")).toBe("1")
    expect(parseNotesQueryParams(timelineParams).excludeCompleted).toBe(true)
  })

  test("parseNotesQueryParams parses filter list and clamps pagination bounds", () => {
    const parsed = parseNotesQueryParams(
      new URLSearchParams(
        "filter=pinned,tasks&tag=dev&space=notes&date=2026-11-29&search=%20task%20&limit=999&offset=-10",
      ),
    )

    expect(parsed).toEqual({
      tag: "dev",
      space: "notes",
      search: "task",
      date: "2026-11-29",
      month: undefined,
      onlyPinned: true,
      onlyTasks: true,
      onlyDeleted: false,
      excludeCompleted: false,
      includeContactNotes: false,
      taskScope: undefined,
      priority: undefined,
      hasGeo: false,
      limit: 200,
      offset: 0,
    })

    const monthQuery = parseNotesQueryParams(new URLSearchParams("month=2026-11&limit=500"))
    expect(monthQuery.month).toBe("2026-11")
    expect(monthQuery.limit).toBe(500)

    const tasksQuery = parseNotesQueryParams(
      new URLSearchParams("taskScope=today&priority=high&filter=geo&limit=500"),
    )
    expect(tasksQuery.onlyDeleted).toBe(false)

    const trashQuery = parseNotesQueryParams(new URLSearchParams("filter=trash&limit=50"))
    expect(trashQuery.onlyDeleted).toBe(true)
    expect(tasksQuery.taskScope).toBe("today")
    expect(tasksQuery.priority).toBe("high")
    expect(tasksQuery.hasGeo).toBe(true)
    expect(tasksQuery.limit).toBe(500)

    const legacyIgnored = parseNotesQueryParams(
      new URLSearchParams("onlyPinned=1&onlyTasks=true&hasGeo=1"),
    )
    expect(legacyIgnored.onlyPinned).toBe(false)
    expect(legacyIgnored.onlyTasks).toBe(false)
    expect(legacyIgnored.hasGeo).toBe(false)
  })

  test("getSaigonDayBounds and getSaigonMonthBounds compute exact +07:00 UTC ranges", () => {
    const day = getSaigonDayBounds("2026-11-29")
    expect(day?.start.toISOString()).toBe("2026-11-28T17:00:00.000Z")
    expect(day?.end.toISOString()).toBe("2026-11-29T17:00:00.000Z")

    const nov = getSaigonMonthBounds("2026-11")
    expect(nov?.start.toISOString()).toBe("2026-10-31T17:00:00.000Z")
    expect(nov?.end.toISOString()).toBe("2026-11-30T17:00:00.000Z")

    const dec = getSaigonMonthBounds("2026-12")
    expect(dec?.start.toISOString()).toBe("2026-11-30T17:00:00.000Z")
    expect(dec?.end.toISOString()).toBe("2026-12-31T17:00:00.000Z")

    expect(getSaigonMonthBounds("2026-13")).toBeNull()
    expect(getSaigonDayBounds("invalid")).toBeNull()
  })

  test("aggregateSidebarStats rebuilds counters, spaces, and tags for a given view scope", () => {
    const viewStats = aggregateSidebarStats(
      [
        { isPinned: true, hasTask: true, space: "work", tags: ["todo", "design"] },
        { isPinned: false, hasTask: false, space: "work", tags: ["design"] },
        { isPinned: false, hasTask: true, space: null, tags: [] },
      ],
      ["work", "life"],
    )

    expect(viewStats.total).toBe(3)
    expect(viewStats.pinnedCount).toBe(1)
    expect(viewStats.tasksCount).toBe(2)
    expect(viewStats.spaces).toEqual([
      { name: "work", count: 2, locked: false, defaultTemplateId: null },
      { name: "life", count: 0, locked: false, defaultTemplateId: null },
    ])
    expect(viewStats.tags).toEqual([
      { name: "design", count: 2 },
      { name: "todo", count: 1 },
    ])
    expect(getUnspacedNoteCount(viewStats.total, viewStats.spaces)).toBe(1)
  })

  test("locked spaces are excluded from All Spaces totals, tags, counters, and unfiltered lists", () => {
    const viewStats = aggregateSidebarStats(
      [
        { isPinned: true, hasTask: true, space: "work", tags: ["design"] },
        { isPinned: true, hasTask: true, space: "vault", tags: ["secret", "design"] },
        { isPinned: false, hasTask: false, space: "vault", tags: ["secret"] },
        { isPinned: false, hasTask: true, space: null, tags: [] },
      ],
      [
        { name: "work", locked: false },
        { name: "vault", locked: true },
        { name: "empty-vault", locked: true },
      ],
    )

    expect(viewStats.total).toBe(2)
    expect(viewStats.pinnedCount).toBe(1)
    expect(viewStats.tasksCount).toBe(2)
    expect(viewStats.tags).toEqual([{ name: "design", count: 1 }])
    expect(viewStats.spaces).toEqual([
      { name: "vault", count: 2, locked: true, defaultTemplateId: null },
      { name: "work", count: 1, locked: false, defaultTemplateId: null },
      { name: "empty-vault", count: 0, locked: true, defaultTemplateId: null },
    ])
    expect(getUnspacedNoteCount(viewStats.total, viewStats.spaces)).toBe(1)

    const items: MemoFilterable[] = [
      makeMemo({
        id: "w1",
        space: "work",
        metadata: { tags: ["design"] },
        createdAt: "2026-11-21T10:00:00.000Z",
      }),
      makeMemo({
        id: "v1",
        space: "vault",
        isPinned: true,
        metadata: { tags: ["secret"] },
        createdAt: "2026-11-22T10:00:00.000Z",
      }),
      makeMemo({ id: "u1", space: null, createdAt: "2026-11-20T10:00:00.000Z" }),
    ]

    expect(filterAndSortMemos(items, { lockedSpaces: ["vault"] }).map((m) => m.id)).toEqual([
      "w1",
      "u1",
    ])
    expect(
      filterAndSortMemos(items, { space: "vault", lockedSpaces: ["vault"] }).map((m) => m.id),
    ).toEqual(["v1"])
  })

  test("parseRegisteredSpaces and normalizeRegisteredSpaces support legacy strings and locked metadata", () => {
    expect(parseRegisteredSpaces(null)).toEqual([])
    expect(parseRegisteredSpaces("invalid json")).toEqual([])
    expect(parseRegisteredSpaces('["work", "life"]')).toEqual([
      { name: "work", locked: false, defaultTemplateId: null },
      { name: "life", locked: false, defaultTemplateId: null },
    ])
    expect(
      normalizeRegisteredSpaces([
        " work ",
        { name: "work", locked: true },
        { name: "vault", locked: true, defaultTemplateId: "tmpl-1" },
        { name: "__UNSPACED__", locked: true },
        { name: "No Space", locked: true },
        "",
      ]),
    ).toEqual([
      { name: "work", locked: true, defaultTemplateId: null },
      { name: "vault", locked: true, defaultTemplateId: "tmpl-1" },
    ])
  })

  test("getUnspacedNoteCount and isReservedSpaceName handle default unspaced bucket", () => {
    expect(getUnspacedNoteCount(5, [{ name: "work", count: 2, locked: false }])).toBe(3)
    expect(
      getUnspacedNoteCount(3, [
        { name: "work", count: 2, locked: false },
        { name: "vault", count: 5, locked: true },
      ]),
    ).toBe(1)
    expect(getUnspacedNoteCount(2, [{ name: "work", count: 5, locked: false }])).toBe(0)
    expect(getUnspacedNoteCount(4, [])).toBe(4)

    expect(isReservedSpaceName(DEFAULT_UNSPACED_SPACE_ID)).toBe(true)
    expect(isReservedSpaceName("no space")).toBe(true)
    expect(isReservedSpaceName(" No Space ")).toBe(true)
    expect(isReservedSpaceName("work")).toBe(false)
  })

  test("resolveActiveSidebarStats avoids leaking timeline tags while view stats are pending", () => {
    const timelineStats = {
      total: 12,
      pinnedCount: 2,
      tasksCount: 4,
      tags: [{ name: "journal", count: 8 }],
      spaces: [{ name: "work", count: 5, locked: false }],
    }
    const attachmentViewStats = {
      total: 2,
      pinnedCount: 0,
      tasksCount: 1,
      tags: [],
      spaces: [{ name: "work", count: 1, locked: false }],
    }
    const calendarStats = {
      total: 3,
      pinnedCount: 1,
      tasksCount: 1,
      tags: [{ name: "month-tag", count: 2 }],
      spaces: [{ name: "work", count: 2, locked: false }],
    }

    expect(
      resolveActiveSidebarStats({
        activeView: "attachments",
        timelineStats,
        calendarStats: null,
        attachmentViewStats: null,
      }),
    ).toEqual(createPendingSidebarStats(timelineStats.spaces))

    expect(
      resolveActiveSidebarStats({
        activeView: "attachments",
        timelineStats,
        calendarStats: null,
        attachmentViewStats,
      }),
    ).toBe(attachmentViewStats)

    expect(
      resolveActiveSidebarStats({
        activeView: "calendar",
        timelineStats,
        calendarStats: null,
        attachmentViewStats: null,
      }),
    ).toEqual({
      total: 0,
      pinnedCount: 0,
      tasksCount: 0,
      tags: [],
      spaces: [{ name: "work", count: 0, locked: false, defaultTemplateId: null }],
    })

    expect(
      resolveActiveSidebarStats({
        activeView: "calendar",
        timelineStats,
        calendarStats,
        attachmentViewStats: null,
      }),
    ).toBe(calendarStats)

    expect(
      resolveActiveSidebarStats({
        activeView: "trash",
        timelineStats,
        calendarStats: null,
        attachmentViewStats: null,
        trashStats: null,
      }),
    ).toEqual(createPendingSidebarStats(timelineStats.spaces))

    const trashStats = {
      total: 1,
      pinnedCount: 0,
      tasksCount: 0,
      tags: [],
      spaces: [{ name: "work", count: 0, locked: false, defaultTemplateId: null }],
    }

    expect(
      resolveActiveSidebarStats({
        activeView: "trash",
        timelineStats,
        calendarStats: null,
        attachmentViewStats: null,
        trashStats,
      }),
    ).toBe(trashStats)

    expect(
      resolveActiveSidebarStats({
        activeView: "timeline",
        timelineStats,
        calendarStats,
        attachmentViewStats,
      }),
    ).toBe(timelineStats)

    for (const nonMemoView of ["journal", "people", "goals"] as const) {
      expect(
        resolveActiveSidebarStats({
          activeView: nonMemoView,
          timelineStats,
          calendarStats,
          attachmentViewStats,
        }),
      ).toEqual(createPendingSidebarStats(timelineStats.spaces))
    }
  })

  test("mergePreservingPagedTail preserves paged notes beyond the refresh window while dropping deleted items inside it", () => {
    const existing = [
      makeMemo({ id: "1", createdAt: "2026-11-10T10:00:00.000Z" }),
      makeMemo({ id: "2-deleted", createdAt: "2026-11-09T10:00:00.000Z" }),
      makeMemo({ id: "3", createdAt: "2026-11-08T10:00:00.000Z" }),
      makeMemo({ id: "4-tail", createdAt: "2026-11-05T10:00:00.000Z" }),
    ]
    const refreshedTop = [
      makeMemo({ id: "1", content: "edited", createdAt: "2026-11-10T10:00:00.000Z" }),
      makeMemo({ id: "3", createdAt: "2026-11-08T10:00:00.000Z" }),
      makeMemo({ id: "3b", createdAt: "2026-11-07T10:00:00.000Z" }),
    ]

    const merged = mergePreservingPagedTail(existing, refreshedTop, 3)
    expect(merged.map((m) => m.id)).toEqual(["1", "3", "3b", "4-tail"])
    expect(merged[0]?.content).toBe("edited")

    // When server returned fewer than window limit, do not resurrect stale items
    expect(
      mergePreservingPagedTail(existing, refreshedTop.slice(0, 2), 3).map((m) => m.id),
    ).toEqual(["1", "3"])
  })

  test("partitionMobilePinnedMemos collapses pinned notes on mobile (< 680px) unless searching or filtering pinned", () => {
    const items = [
      makeMemo({ id: "p1", isPinned: true, createdAt: "2026-11-10T10:00:00.000Z" }),
      makeMemo({ id: "p2", isPinned: true, createdAt: "2026-11-09T10:00:00.000Z" }),
      makeMemo({ id: "r1", isPinned: false, createdAt: "2026-11-12T10:00:00.000Z" }),
    ]

    const mobileDefault = partitionMobilePinnedMemos({ memos: items, windowWidth: 390 })
    expect(mobileDefault.isGrouped).toBe(true)
    expect(mobileDefault.pinnedMemos.map((m) => m.id)).toEqual(["p1", "p2"])
    expect(mobileDefault.feedMemos.map((m) => m.id)).toEqual(["r1"])

    const desktop = partitionMobilePinnedMemos({ memos: items, windowWidth: 680 })
    expect(desktop.isGrouped).toBe(false)
    expect(desktop.pinnedMemos).toEqual([])
    expect(desktop.feedMemos.map((m) => m.id)).toEqual(["p1", "p2", "r1"])

    const mobilePinnedOnly = partitionMobilePinnedMemos({
      memos: items,
      windowWidth: 390,
      onlyPinned: true,
    })
    expect(mobilePinnedOnly.isGrouped).toBe(false)
    expect(mobilePinnedOnly.feedMemos.map((m) => m.id)).toEqual(["p1", "p2", "r1"])

    const mobileSearch = partitionMobilePinnedMemos({
      memos: items,
      windowWidth: 390,
      searchQuery: "note",
    })
    expect(mobileSearch.isGrouped).toBe(false)
    expect(mobileSearch.feedMemos.map((m) => m.id)).toEqual(["p1", "p2", "r1"])

    const mobileWhitespaceSearch = partitionMobilePinnedMemos({
      memos: items,
      windowWidth: 390,
      searchQuery: "   ",
    })
    expect(mobileWhitespaceSearch.isGrouped).toBe(true)

    const mobileNoPinned = partitionMobilePinnedMemos({
      memos: [makeMemo({ id: "r1", isPinned: false })],
      windowWidth: 390,
    })
    expect(mobileNoPinned.isGrouped).toBe(false)
    expect(mobileNoPinned.pinnedMemos).toEqual([])
    expect(mobileNoPinned.feedMemos.map((m) => m.id)).toEqual(["r1"])
  })

  test("isMemoContentOverflowing ignores subpixel/margin noise and detects clipped content", () => {
    expect(isMemoContentOverflowing(544, 544)).toBe(false)
    expect(isMemoContentOverflowing(552, 544)).toBe(false)
    expect(isMemoContentOverflowing(558, 544)).toBe(false)
    expect(isMemoContentOverflowing(559, 544)).toBe(true)
    expect(isMemoContentOverflowing(900, 544)).toBe(true)
    expect(isMemoContentOverflowing(300, 0)).toBe(false)
    expect(isMemoContentOverflowing(Number.NaN, 544)).toBe(false)
  })

  test("mergeKnownSpaces combines registered spaces with unregistered memo spaces", () => {
    expect(
      mergeKnownSpaces(
        [{ name: "Personal", locked: true }],
        ["one", null, "home-server", "Personal", "   ", "__UNSPACED__", "No Space", "one"],
      ),
    ).toEqual([
      { name: "Personal", locked: true, defaultTemplateId: null },
      { name: "one", locked: false, defaultTemplateId: null },
      { name: "home-server", locked: false, defaultTemplateId: null },
    ])
  })

  test("resolveActiveSidebarStats reconciles missing or updated spaces from timelineStats", () => {
    const timelineStats = {
      total: 202,
      pinnedCount: 3,
      tasksCount: 4,
      tags: [{ name: "journal", count: 8 }],
      spaces: [
        { name: "one", count: 3, locked: false },
        { name: "home-server", count: 1, locked: false },
        { name: "Personal", count: 1, locked: true },
      ],
    }
    const partialCalendarStats = {
      total: 2,
      pinnedCount: 0,
      tasksCount: 0,
      tags: [],
      spaces: [{ name: "Personal", count: 0, locked: true }],
    }

    expect(
      resolveActiveSidebarStats({
        activeView: "calendar",
        timelineStats,
        calendarStats: partialCalendarStats,
        attachmentViewStats: null,
      }),
    ).toEqual({
      total: 2,
      pinnedCount: 0,
      tasksCount: 0,
      tags: [],
      spaces: [
        { name: "home-server", count: 0, locked: false },
        { name: "one", count: 0, locked: false },
        { name: "Personal", count: 0, locked: true },
      ],
    })

    const attachmentsWithDifferentOrder = {
      total: 4,
      pinnedCount: 0,
      tasksCount: 1,
      tags: [],
      spaces: [
        { name: "Personal", count: 2, locked: true },
        { name: "home-server", count: 1, locked: false },
        { name: "one", count: 0, locked: false },
      ],
    }

    expect(
      resolveActiveSidebarStats({
        activeView: "attachments",
        timelineStats,
        calendarStats: null,
        attachmentViewStats: attachmentsWithDifferentOrder,
      }),
    ).toBe(attachmentsWithDifferentOrder)
  })

  test("getMemoCalendarDateKeys includes createdAt, dueDate, and scheduledDate without duplicates", () => {
    const reminder = makeMemo({
      id: "rem-1",
      createdAt: "2026-12-10T09:00:00.000Z",
      metadata: {
        task: {
          enabled: true,
          status: "todo",
          dueAt: "2027-01-30",
          scheduledAt: "2027-01-29",
        },
      },
    })
    expect(getMemoCalendarDateKeys(reminder, { timeZone: "Asia/Ho_Chi_Minh" })).toEqual([
      "2026-12-10",
      "2027-01-30",
      "2027-01-29",
    ])

    const subscription = makeMemo({
      id: "sub-1",
      createdAt: "2026-12-10T09:00:00.000Z",
      metadata: {
        custom: { renewsOn: "2026-12-25", cost: 12 },
      },
    })
    expect(getMemoCalendarDateKeys(subscription, { timeZone: "Asia/Ho_Chi_Minh" })).toEqual([
      "2026-12-10",
      "2026-12-25",
    ])

    const sameDay = makeMemo({
      id: "rem-2",
      createdAt: "2026-12-10T09:00:00.000Z",
      metadata: {
        task: {
          enabled: true,
          status: "todo",
          dueAt: "2026-12-10",
        },
      },
    })
    expect(getMemoCalendarDateKeys(sameDay, { timeZone: "Asia/Ho_Chi_Minh" })).toEqual([
      "2026-12-10",
    ])

    const filtered = filterAndSortMemos([reminder, sameDay], { date: "2027-01-30" })
    expect(filtered.map((m) => m.id)).toEqual(["rem-1"])
  })

  test("filterAndSortMemos excludes completed tasks when excludeCompleted is true", () => {
    const items = [
      {
        id: "note-1",
        isPinned: false,
        createdAt: "2026-11-29T10:00:00.000Z",
        content: "Regular note without tasks",
        space: null,
        metadata: null,
      },
      {
        id: "task-open",
        isPinned: false,
        createdAt: "2026-11-29T09:00:00.000Z",
        content: "- [ ] Open item",
        space: null,
        metadata: { task: { enabled: true, status: "todo" } },
      },
      {
        id: "task-done-meta",
        isPinned: false,
        createdAt: "2026-11-29T08:00:00.000Z",
        content: "- [ ] Unchecked item but explicitly done",
        space: null,
        metadata: { task: { enabled: true, status: "done" } },
      },
      {
        id: "task-cancelled-meta",
        isPinned: false,
        createdAt: "2026-11-29T07:00:00.000Z",
        content: "Cancelled task",
        space: null,
        metadata: { task: { enabled: true, status: "cancelled" } },
      },
      {
        id: "task-done-checklist",
        isPinned: false,
        createdAt: "2026-11-29T06:00:00.000Z",
        content: "- [x] All checked",
        space: null,
        metadata: null,
      },
    ]

    expect(filterAndSortMemos(items, { excludeCompleted: true }).map((m) => m.id)).toEqual([
      "note-1",
      "task-open",
    ])
    expect(filterAndSortMemos(items, {}).map((m) => m.id)).toEqual([
      "note-1",
      "task-open",
      "task-done-meta",
      "task-cancelled-meta",
      "task-done-checklist",
    ])
  })
})
