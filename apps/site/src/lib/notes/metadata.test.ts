import { describe, expect, test } from "bun:test"
import {
  addDaysToDateKey,
  buildGeoMapUrl,
  buildMemoExportFrontmatter,
  compareTaskMemos,
  createCustomPropertyEntry,
  createEmptyNoteDialogMetadata,
  extractNoteDialogMetadata,
  formatDateKey,
  formatDueBadgeLabel,
  formatGeoDisplay,
  getCustomMetadataEntries,
  isTaskMemo,
  matchesTaskScope,
  mergeIncomingMemoMetadata,
  mergeNoteDialogMetadata,
  parseGeoLocationInput,
  resolveMemoTaskSummary,
  serializeDialogMetadataState,
  toMemoMetadataPatch,
} from "./metadata"

describe("note metadata split/merge & task agenda helpers", () => {
  test("splits saved metadata into dialog UI controls and merges back cleanly", () => {
    const existing = {
      tags: ["work", "roadmap"],
      links: [{ url: "https://example.com", title: "Example" }],
      task: {
        enabled: true,
        status: "in_progress",
        dueAt: "2026-12-05",
        dueHasTime: false,
        scheduledAt: "2026-12-04",
        priority: "high",
      },
      geo: {
        lat: 10.7769,
        lng: 106.7009,
        label: "District 1",
        address: "Ho Chi Minh City",
      },
      custom: {
        effort: "2h",
        points: 5,
        billable: true,
      },
    }

    const split = extractNoteDialogMetadata(existing, { timeZone: "Asia/Ho_Chi_Minh" })
    expect(split.taskEnabled).toBe(true)
    expect(split.taskStatus).toBe("in_progress")
    expect(split.dueDate).toBe("2026-12-05")
    expect(split.dueTime).toBe("")
    expect(split.scheduledDate).toBe("2026-12-04")
    expect(split.priority).toBe("high")
    expect(split.geoLabel).toBe("District 1")
    expect(split.geoLat).toBe("10.7769")
    expect(split.geoLng).toBe("106.7009")
    expect(split.customEntries.map((e) => [e.key, e.type, e.value])).toEqual([
      ["effort", "text", "2h"],
      ["points", "number", "5"],
      ["billable", "boolean", "true"],
    ])

    // Mark task done and clear geo on save
    split.taskStatus = "done"
    split.geoLat = ""
    split.geoLng = ""
    split.geoLabel = ""
    split.geoAddress = ""

    const fixedNow = new Date("2026-12-03T10:00:00.000Z")
    const merged = mergeNoteDialogMetadata(existing, split, {
      now: fixedNow,
      timeZoneOffset: "+07:00",
    })

    expect(merged.tags).toEqual(["work", "roadmap"])
    expect(merged.links).toEqual(existing.links)
    expect(merged.task).toEqual({
      enabled: true,
      status: "done",
      dueAt: "2026-12-05",
      dueHasTime: false,
      scheduledAt: "2026-12-04",
      priority: "high",
      completedAt: "2026-12-03T10:00:00.000Z",
    })
    expect(merged.geo).toBeUndefined()
    expect(merged.custom).toEqual({
      effort: "2h",
      points: 5,
      billable: true,
    })

    // Clearing geo in dialog must emit explicit null in PATCH payload and strip geo on server merge
    const patchJson = JSON.parse(JSON.stringify(toMemoMetadataPatch(merged)))
    expect(patchJson.geo).toBeNull()
    const serverUpdated = mergeIncomingMemoMetadata(existing, patchJson)
    expect(serverUpdated.geo).toBeUndefined()
    expect(serverUpdated.task?.status).toBe("done")
  })

  test("disabling taskEnabled clears stale task metadata while keeping other fields", () => {
    const form = createEmptyNoteDialogMetadata({
      taskEnabled: true,
      dueDate: "2026-12-05",
      priority: "urgent",
    })
    form.taskEnabled = false
    form.customEntries.push(
      createCustomPropertyEntry({ key: "source", type: "text", value: "meeting" }),
    )

    const merged = mergeNoteDialogMetadata({ tags: ["notes"] }, form)
    expect(merged.task).toBeUndefined()
    expect(merged.custom).toEqual({ source: "meeting" })
    expect(merged.tags).toEqual(["notes"])
  })

  test("mergeIncomingMemoMetadata preserves existing metadata on partial updates and removes cleared keys", () => {
    const existing = {
      tags: ["dev"],
      task: { enabled: true, status: "todo", dueAt: "2026-12-06" },
      geo: { lat: 10.77, lng: 106.7, label: "Office" },
      custom: { mood: "focused" },
    }

    // Partial update (e.g. toggling checklist) omits task/geo/custom -> must preserve
    const partial = mergeIncomingMemoMetadata(existing, { tags: ["dev", "ship"] })
    expect(partial.task).toBeDefined()
    expect(partial.geo).toBeDefined()
    expect(partial.custom).toEqual({ mood: "focused" })

    // Explicit null clears geo while preserving task
    const clearedGeo = mergeIncomingMemoMetadata(existing, { geo: null })
    expect(clearedGeo.geo).toBeUndefined()
    expect(clearedGeo.task).toBeDefined()
  })

  test("parses coordinates from strings, Google Maps URLs, and OpenStreetMap URLs", () => {
    expect(parseGeoLocationInput("10.7769, 106.7009")).toEqual({ lat: 10.7769, lng: 106.7009 })
    expect(
      parseGeoLocationInput("https://www.google.com/maps/@10.7769123,106.7009456,17z"),
    ).toEqual({ lat: 10.776912, lng: 106.700946 })
    expect(parseGeoLocationInput("https://maps.google.com/?q=21.0285,105.8542")).toEqual({
      lat: 21.0285,
      lng: 105.8542,
    })
    expect(parseGeoLocationInput("https://www.openstreetmap.org/#map=16/10.7769/106.7009")).toEqual(
      { lat: 10.7769, lng: 106.7009 },
    )
    expect(parseGeoLocationInput("95.0, 200.0")).toBeNull()

    expect(buildGeoMapUrl({ lat: 10.7769, lng: 106.7009 })).toBe(
      "https://www.openstreetmap.org/?mlat=10.7769&mlon=106.7009#map=16/10.7769/106.7009",
    )
    expect(formatGeoDisplay({ lat: 10.7769, lng: 106.7009, label: "Cafe" })).toBe("Cafe")
  })

  test("classifies task buckets (overdue, today, week, month, upcoming, unscheduled, completed)", () => {
    const now = new Date("2026-12-03T14:00:00+07:00")
    const tz = "Asia/Ho_Chi_Minh"

    const overdue = resolveMemoTaskSummary(
      {
        content: "Pay electricity bill",
        metadata: { task: { dueAt: "2026-12-02", status: "todo" } },
      },
      { now, timeZone: tz },
    )
    expect(overdue.isTask).toBe(true)
    expect(overdue.isOverdue).toBe(true)
    expect(overdue.bucket).toBe("overdue")

    const dueToday = resolveMemoTaskSummary(
      { content: "Finish PR review", metadata: { task: { dueAt: "2026-12-03" } } },
      { now, timeZone: tz },
    )
    expect(dueToday.bucket).toBe("today")
    expect(dueToday.isOverdue).toBe(false)

    const dueTodayPastTime = resolveMemoTaskSummary(
      {
        content: "Morning standup",
        metadata: { task: { dueAt: "2026-12-03T09:00:00+07:00", dueHasTime: true } },
      },
      { now, timeZone: tz },
    )
    expect(dueTodayPastTime.isOverdue).toBe(true)
    expect(dueTodayPastTime.bucket).toBe("overdue")
    expect(dueTodayPastTime.dueTimeLabel).toBe("09:00")

    const dueWeek = resolveMemoTaskSummary(
      { content: "Weekend errand", metadata: { task: { dueAt: "2026-12-07" } } },
      { now, timeZone: tz },
    )
    expect(dueWeek.bucket).toBe("week")

    const dueMonth = resolveMemoTaskSummary(
      { content: "Year-end wrap", metadata: { task: { dueAt: "2026-12-20" } } },
      { now, timeZone: tz },
    )
    expect(dueMonth.bucket).toBe("month")

    const dueNextMonth = resolveMemoTaskSummary(
      { content: "Jan kick-off", metadata: { task: { dueAt: "2027-01-05" } } },
      { now, timeZone: tz },
    )
    expect(dueNextMonth.bucket).toBe("upcoming")

    const checklistDone = resolveMemoTaskSummary(
      { content: "- [x] Step 1\n- [x] Step 2", metadata: null },
      { now, timeZone: tz },
    )
    expect(checklistDone.isTask).toBe(true)
    expect(checklistDone.isCompleted).toBe(true)
    expect(checklistDone.bucket).toBe("completed")

    expect(matchesTaskScope(overdue, "today", { now, timeZone: tz })).toBe(true)
    expect(matchesTaskScope(dueWeek, "today", { now, timeZone: tz })).toBe(false)
    expect(matchesTaskScope(dueWeek, "week", { now, timeZone: tz })).toBe(true)
    expect(matchesTaskScope(dueMonth, "month", { now, timeZone: tz })).toBe(true)
    expect(matchesTaskScope(checklistDone, "completed", { now, timeZone: tz })).toBe(true)
    expect(matchesTaskScope(checklistDone, "agenda", { now, timeZone: tz })).toBe(false)
  })

  test("isTaskMemo recognizes both checklist notes and metadata-only tasks", () => {
    expect(isTaskMemo({ content: "Plain note", metadata: null })).toBe(false)
    expect(isTaskMemo({ content: "- [ ] Milk", metadata: null })).toBe(true)
    expect(isTaskMemo({ content: "Call client", metadata: { task: { enabled: true } } })).toBe(true)
    expect(isTaskMemo({ content: "Dentist", metadata: { task: { dueAt: "2026-12-10" } } })).toBe(
      true,
    )
  })

  test("sorts tasks canonically with due date, priority, and completion", () => {
    const now = new Date("2026-12-03T12:00:00+07:00")
    const tz = "Asia/Ho_Chi_Minh"
    const tasks = [
      {
        id: "3",
        content: "Unscheduled low",
        isPinned: false,
        metadata: { task: { enabled: true, priority: "low" } },
        createdAt: "2026-12-01T00:00:00Z",
      },
      {
        id: "2",
        content: "Due later",
        isPinned: false,
        metadata: { task: { dueAt: "2026-12-06", priority: "high" } },
        createdAt: "2026-12-01T00:00:00Z",
      },
      {
        id: "1",
        content: "Due today",
        isPinned: false,
        metadata: { task: { dueAt: "2026-12-03", priority: "medium" } },
        createdAt: "2026-12-01T00:00:00Z",
      },
      {
        id: "4",
        content: "Already done",
        isPinned: true,
        metadata: { task: { dueAt: "2026-12-01", status: "done" } },
        createdAt: "2026-12-01T00:00:00Z",
      },
    ]

    const sorted = [...tasks].sort((a, b) => compareTaskMemos(a, b, { now, timeZone: tz }))
    expect(sorted.map((t) => t.id)).toEqual(["1", "2", "3", "4"])
  })

  test("formats due badges, custom entries, dirty-check serialization, and frontmatter export", () => {
    const now = new Date("2026-12-03T10:00:00+07:00")
    const tz = "Asia/Ho_Chi_Minh"
    const summary = resolveMemoTaskSummary(
      {
        content: "Ship",
        metadata: { task: { dueAt: addDaysToDateKey(formatDateKey(now, tz), 1) } },
      },
      { now, timeZone: tz },
    )
    expect(formatDueBadgeLabel(summary, { now, timeZone: tz })).toBe("Tomorrow")

    const entries = getCustomMetadataEntries({ custom: { mood: "happy", empty: "" } })
    expect(entries).toEqual([{ key: "mood", value: "happy" }])

    const form = createEmptyNoteDialogMetadata()
    const snap1 = serializeDialogMetadataState(form)
    form.geoLabel = "Cafe"
    const snap2 = serializeDialogMetadataState(form)
    expect(snap1).not.toBe(snap2)

    const fm = buildMemoExportFrontmatter(
      {
        id: "memo-1",
        visibility: "public",
        space: "Work",
        isPinned: false,
        metadata: {
          tags: ["roadmap"],
          task: { enabled: true, status: "todo", dueAt: "2026-12-05" },
          geo: { lat: 10.77, lng: 106.7, label: "Office" },
          custom: { effort: "1h" },
        },
        createdAt: "2026-12-03T00:00:00.000Z",
        updatedAt: "2026-12-03T01:00:00.000Z",
      },
      "Roadmap item",
      "https://anh.pw/notes/memo-1",
    )
    expect(fm.task).toEqual({
      enabled: true,
      status: "todo",
      dueAt: "2026-12-05",
      dueHasTime: false,
    })
    expect(fm.geo).toEqual({ lat: 10.77, lng: 106.7, label: "Office" })
    expect(fm.custom).toEqual({ effort: "1h" })
  })
})
