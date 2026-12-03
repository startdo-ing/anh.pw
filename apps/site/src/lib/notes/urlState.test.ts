import { describe, expect, test } from "bun:test"
import { buildNotesUrlSearchParams, parseNotesUrlState } from "./urlState"

describe("notes URL view-state helpers", () => {
  test("parses defaults cleanly from empty query", () => {
    const parsed = parseNotesUrlState("")
    expect(parsed).toEqual({
      view: "timeline",
      layout: null,
      onlyPinned: false,
      onlyTasks: false,
      taskScope: "agenda",
      taskPriority: null,
      space: null,
      tag: null,
      date: null,
      q: "",
      monthYear: null,
      monthZero: null,
      day: null,
      att: "all",
      preview: null,
      noteId: null,
      editId: null,
      isNewModal: false,
      spaces: false,
      sidebarCollapsed: null,
    })
  })

  test("parses calendar, day modal, nested edit modal, and filters", () => {
    const parsed = parseNotesUrlState(
      "?view=calendar&layout=2-col&onlyPinned=1&space=Work&tag=roadmap&month=2026-11&day=2026-11-11&edit=memo-42&sidebar=collapsed",
    )
    expect(parsed).toEqual({
      view: "calendar",
      layout: "2-col",
      onlyPinned: true,
      onlyTasks: false,
      taskScope: "agenda",
      taskPriority: null,
      space: "Work",
      tag: "roadmap",
      date: null,
      q: "",
      monthYear: 2026,
      monthZero: 10,
      day: "2026-11-11",
      att: "all",
      preview: null,
      noteId: null,
      editId: "memo-42",
      isNewModal: false,
      spaces: false,
      sidebarCollapsed: true,
    })
  })

  test("ignores invalid view/layout/month/day/att and view-scoped params", () => {
    const parsed = parseNotesUrlState(
      "?view=bogus&layout=9-col&month=2026-13&day=2026-11-11&att=unknown&preview=att-1&search=hello",
    )
    expect(parsed.view).toBe("timeline")
    expect(parsed.layout).toBeNull()
    expect(parsed.monthYear).toBeNull()
    expect(parsed.monthZero).toBeNull()
    expect(parsed.day).toBeNull()
    expect(parsed.att).toBe("all")
    expect(parsed.preview).toBeNull()
    expect(parsed.q).toBe("hello")
  })

  test("serializes only non-default values and round-trips", () => {
    const refDate = new Date("2026-11-30T00:00:00+07:00")
    const defaultParams = buildNotesUrlSearchParams(
      {
        view: "timeline",
        layout: "auto",
        onlyPinned: false,
        onlyTasks: false,
        taskScope: "agenda",
        taskPriority: null,
        space: null,
        tag: null,
        date: null,
        q: "   ",
        calendarYear: 2026,
        calendarMonth: 10,
        day: null,
        att: "all",
        preview: null,
        noteId: null,
        editId: null,
        isNewModal: false,
        spaces: false,
        sidebarCollapsed: false,
      },
      refDate,
    )
    expect(defaultParams.toString()).toBe("")

    const activeParams = buildNotesUrlSearchParams(
      {
        view: "attachments",
        layout: "single",
        onlyPinned: false,
        onlyTasks: true,
        taskScope: "agenda",
        taskPriority: null,
        space: "__UNSPACED__",
        tag: "ai",
        date: "2026-11-15",
        q: "diagram",
        calendarYear: 2026,
        calendarMonth: 9,
        day: "2026-10-01",
        att: "media",
        preview: "att-99",
        noteId: "memo-7",
        editId: null,
        isNewModal: true,
        spaces: true,
        sidebarCollapsed: true,
      },
      refDate,
    )
    expect(activeParams.toString()).toBe(
      "view=attachments&layout=single&onlyTasks=1&space=__UNSPACED__&tag=ai&date=2026-11-15&q=diagram&month=2026-10&att=media&preview=att-99&note=memo-7&new=1&spaces=1&sidebar=collapsed",
    )

    const reparsed = parseNotesUrlState(activeParams)
    expect(reparsed.view).toBe("attachments")
    expect(reparsed.layout).toBe("single")
    expect(reparsed.onlyTasks).toBe(true)
    expect(reparsed.space).toBe("__UNSPACED__")
    expect(reparsed.tag).toBe("ai")
    expect(reparsed.date).toBe("2026-11-15")
    expect(reparsed.q).toBe("diagram")
    expect(reparsed.monthYear).toBe(2026)
    expect(reparsed.monthZero).toBe(9)
    expect(reparsed.day).toBeNull()
    expect(reparsed.att).toBe("media")
    expect(reparsed.preview).toBe("att-99")
    expect(reparsed.noteId).toBe("memo-7")
    expect(reparsed.isNewModal).toBe(true)
    expect(reparsed.spaces).toBe(true)
    expect(reparsed.sidebarCollapsed).toBe(true)
  })

  test("parses link-previews attachment filter cleanly", () => {
    const parsed = parseNotesUrlState("?view=attachments&att=link-previews")
    expect(parsed.view).toBe("attachments")
    expect(parsed.att).toBe("link-previews")
  })

  test("parses and serializes tasks view with scope and priority", () => {
    const parsed = parseNotesUrlState("?view=tasks&taskScope=today&priority=high&space=Work")
    expect(parsed.view).toBe("tasks")
    expect(parsed.taskScope).toBe("today")
    expect(parsed.taskPriority).toBe("high")
    expect(parsed.space).toBe("Work")

    const refDate = new Date("2026-11-30T00:00:00+07:00")
    const serialized = buildNotesUrlSearchParams(
      {
        view: "tasks",
        layout: "auto",
        onlyPinned: false,
        onlyTasks: false,
        taskScope: "week",
        taskPriority: "urgent",
        space: null,
        tag: null,
        date: null,
        q: "",
        calendarYear: 2026,
        calendarMonth: 10,
        day: null,
        att: "all",
        preview: null,
        noteId: null,
        editId: null,
        isNewModal: false,
        spaces: false,
        sidebarCollapsed: false,
      },
      refDate,
    )
    expect(serialized.toString()).toBe("view=tasks&taskScope=week&priority=urgent")
  })
})
