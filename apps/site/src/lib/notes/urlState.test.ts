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
      taskView: "blocks",
      taskPriority: null,
      space: null,
      spaceView: null,
      tag: null,
      date: null,
      q: "",
      page: 1,
      monthYear: null,
      monthZero: null,
      day: null,
      att: "all",
      preview: null,
      noteId: null,
      personId: null,
      goalId: null,
      journalHorizon: "day",
      journalPeriod: null,
      dialog: null,
      editId: null,
      sidebarCollapsed: null,
      moduleParams: {},
    })
  })

  test("parses calendar, day modal, nested edit dialog, and comma-separated filters", () => {
    const parsed = parseNotesUrlState(
      "?view=calendar&layout=2-col&filter=pinned,tasks&space=Work&tag=roadmap&month=2026-11&day=2026-11-11&dialog=edit&id=memo-42&sidebar=collapsed",
    )
    expect(parsed).toEqual({
      view: "calendar",
      layout: "2-col",
      onlyPinned: true,
      onlyTasks: true,
      taskScope: "agenda",
      taskView: "blocks",
      taskPriority: null,
      space: "Work",
      spaceView: null,
      tag: "roadmap",
      date: null,
      q: "",
      page: 1,
      monthYear: 2026,
      monthZero: 10,
      day: "2026-11-11",
      att: "all",
      preview: null,
      noteId: null,
      personId: null,
      goalId: null,
      journalHorizon: "day",
      journalPeriod: null,
      dialog: "edit",
      editId: "memo-42",
      sidebarCollapsed: true,
      moduleParams: {},
    })
  })

  test("ignores invalid view/layout/month/day/att/dialog and legacy params", () => {
    const parsed = parseNotesUrlState(
      "?view=bogus&layout=9-col&month=2026-13&day=2026-11-11&att=unknown&preview=att-1&dialog=edit&new=1&onlyPinned=1&q=hello",
    )
    expect(parsed.view).toBe("timeline")
    expect(parsed.layout).toBeNull()
    expect(parsed.monthYear).toBeNull()
    expect(parsed.monthZero).toBeNull()
    expect(parsed.day).toBeNull()
    expect(parsed.att).toBe("all")
    expect(parsed.preview).toBeNull()
    expect(parsed.dialog).toBeNull()
    expect(parsed.editId).toBeNull()
    expect(parsed.onlyPinned).toBe(false)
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
        dialog: null,
        editId: null,
        sidebarCollapsed: false,
      },
      refDate,
    )
    expect(defaultParams.toString()).toBe("")

    const activeParams = buildNotesUrlSearchParams(
      {
        view: "attachments",
        layout: "single",
        onlyPinned: true,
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
        dialog: "new",
        editId: null,
        sidebarCollapsed: true,
      },
      refDate,
    )
    expect(activeParams.toString()).toBe(
      "view=attachments&layout=single&filter=pinned%2Ctasks&space=__UNSPACED__&tag=ai&date=2026-11-15&q=diagram&month=2026-10&att=media&preview=att-99&note=memo-7&dialog=new&sidebar=collapsed",
    )

    const reparsed = parseNotesUrlState(activeParams)
    expect(reparsed.view).toBe("attachments")
    expect(reparsed.layout).toBe("single")
    expect(reparsed.onlyPinned).toBe(true)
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
    expect(reparsed.dialog).toBe("new")
    expect(reparsed.editId).toBeNull()
    expect(reparsed.sidebarCollapsed).toBe(true)
  })

  test("parses and serializes space views with grid as the default", () => {
    const parsedDefault = parseNotesUrlState("?space=Work")
    expect(parsedDefault.space).toBe("Work")
    expect(parsedDefault.spaceView).toBeNull()

    const parsedList = parseNotesUrlState("?space=Work&spaceView=list")
    expect(parsedList.spaceView).toBe("list")

    const serializedGrid = buildNotesUrlSearchParams(
      {
        view: "timeline",
        layout: "auto",
        onlyPinned: false,
        onlyTasks: false,
        taskScope: "agenda",
        taskPriority: null,
        space: "Work",
        spaceView: "grid",
        tag: null,
        date: null,
        q: "",
        calendarYear: 2026,
        calendarMonth: 10,
        day: null,
        att: "all",
        preview: null,
        noteId: null,
        dialog: null,
        editId: null,
        sidebarCollapsed: false,
      },
      new Date("2026-11-30T00:00:00+07:00"),
    )
    expect(serializedGrid.toString()).toBe("space=Work")

    const serializedList = buildNotesUrlSearchParams(
      {
        view: "timeline",
        layout: "auto",
        onlyPinned: false,
        onlyTasks: false,
        taskScope: "agenda",
        taskPriority: null,
        space: "Work",
        spaceView: "list",
        tag: null,
        date: null,
        q: "",
        calendarYear: 2026,
        calendarMonth: 10,
        day: null,
        att: "all",
        preview: null,
        noteId: null,
        dialog: null,
        editId: null,
        sidebarCollapsed: false,
      },
      new Date("2026-11-30T00:00:00+07:00"),
    )
    expect(serializedList.toString()).toBe("space=Work&spaceView=list")
  })

  test("parses and serializes dialog=spaces", () => {
    const parsed = parseNotesUrlState("?dialog=spaces")
    expect(parsed.dialog).toBe("spaces")
    expect(parsed.editId).toBeNull()

    const serialized = buildNotesUrlSearchParams(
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
        q: "",
        calendarYear: 2026,
        calendarMonth: 10,
        day: null,
        att: "all",
        preview: null,
        noteId: null,
        dialog: "spaces",
        editId: null,
        sidebarCollapsed: false,
      },
      new Date("2026-11-30T00:00:00+07:00"),
    )
    expect(serialized.toString()).toBe("dialog=spaces")
  })

  test("parses link-previews attachment filter cleanly", () => {
    const parsed = parseNotesUrlState("?view=attachments&att=link-previews")
    expect(parsed.view).toBe("attachments")
    expect(parsed.att).toBe("link-previews")
  })

  test("parses and serializes tasks view with scope and priority", () => {
    const parsed = parseNotesUrlState(
      "?view=tasks&taskScope=today&taskView=table&priority=high&space=Work",
    )
    expect(parsed.view).toBe("tasks")
    expect(parsed.taskScope).toBe("today")
    expect(parsed.taskView).toBe("table")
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
        taskView: "table",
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
        dialog: null,
        editId: null,
        sidebarCollapsed: false,
      },
      refDate,
    )
    expect(serialized.toString()).toBe("view=tasks&taskScope=week&taskView=table&priority=urgent")
  })

  test("parses and serializes dialog=lunar", () => {
    const parsed = parseNotesUrlState("?dialog=lunar")
    expect(parsed.dialog).toBe("lunar")

    const serialized = buildNotesUrlSearchParams(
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
        q: "",
        calendarYear: 2026,
        calendarMonth: 10,
        day: null,
        att: "all",
        preview: null,
        noteId: null,
        dialog: "lunar",
        editId: null,
        sidebarCollapsed: false,
      },
      new Date("2026-11-30T00:00:00+07:00"),
    )
    expect(serialized.toString()).toBe("dialog=lunar")
  })

  test("parses and serializes dialog=quick", () => {
    const parsed = parseNotesUrlState("?dialog=quick")
    expect(parsed.dialog).toBe("quick")

    const serialized = buildNotesUrlSearchParams(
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
        q: "",
        calendarYear: 2026,
        calendarMonth: 10,
        day: null,
        att: "all",
        preview: null,
        noteId: null,
        dialog: "quick",
        editId: null,
        sidebarCollapsed: false,
      },
      new Date("2026-11-30T00:00:00+07:00"),
    )
    expect(serialized.toString()).toBe("dialog=quick")
  })

  test("parses and serializes people view with selected personId", () => {
    const parsed = parseNotesUrlState("?view=people&person=person-123")
    expect(parsed.view).toBe("people")
    expect(parsed.personId).toBe("person-123")

    const ignoredOutsidePeople = parseNotesUrlState("?view=timeline&person=person-123")
    expect(ignoredOutsidePeople.personId).toBeNull()

    const serialized = buildNotesUrlSearchParams(
      {
        view: "people",
        layout: "auto",
        onlyPinned: false,
        onlyTasks: false,
        taskScope: "agenda",
        taskPriority: null,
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
        personId: "person-123",
        dialog: null,
        editId: null,
        sidebarCollapsed: false,
      },
      new Date("2026-11-30T00:00:00+07:00"),
    )
    expect(serialized.toString()).toBe("view=people&person=person-123")
  })

  test("parses and serializes journal view with horizon and period", () => {
    const parsed = parseNotesUrlState("?view=journal&horizon=week&period=2026-W50")
    expect(parsed.view).toBe("journal")
    expect(parsed.journalHorizon).toBe("week")
    expect(parsed.journalPeriod).toBe("2026-W50")

    const badPeriod = parseNotesUrlState("?view=journal&horizon=week&period=2025-W53")
    expect(badPeriod.journalPeriod).toBeNull()

    const serialized = buildNotesUrlSearchParams(
      {
        view: "journal",
        layout: "auto",
        onlyPinned: false,
        onlyTasks: false,
        taskScope: "agenda",
        taskPriority: null,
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
        journalHorizon: "quarter",
        journalPeriod: "2026-Q3",
        dialog: null,
        editId: null,
        sidebarCollapsed: false,
      },
      new Date("2026-11-30T00:00:00+07:00"),
    )
    expect(serialized.toString()).toBe("view=journal&horizon=quarter&period=2026-Q3")
  })

  test("parses and serializes goals view with selected goalId", () => {
    const parsed = parseNotesUrlState("?view=goals&goal=goal-42")
    expect(parsed.view).toBe("goals")
    expect(parsed.goalId).toBe("goal-42")

    const ignored = parseNotesUrlState("?view=timeline&goal=goal-42")
    expect(ignored.goalId).toBeNull()

    const serialized = buildNotesUrlSearchParams(
      {
        view: "goals",
        layout: "auto",
        onlyPinned: false,
        onlyTasks: false,
        taskScope: "agenda",
        taskPriority: null,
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
        goalId: "goal-42",
        dialog: null,
        editId: null,
        sidebarCollapsed: false,
      },
      new Date("2026-11-30T00:00:00+07:00"),
    )
    expect(serialized.toString()).toBe("view=goals&goal=goal-42")
  })

  test("parses and serializes timeline page parameter cleanly", () => {
    expect(parseNotesUrlState("?page=3").page).toBe(3)
    expect(parseNotesUrlState("?view=timeline&page=5").page).toBe(5)
    expect(parseNotesUrlState("?view=calendar&page=3").page).toBe(1)
    expect(parseNotesUrlState("?page=0").page).toBe(1)
    expect(parseNotesUrlState("?page=-2").page).toBe(1)
    expect(parseNotesUrlState("?page=abc").page).toBe(1)
    expect(parseNotesUrlState("?page=2.5").page).toBe(1)
    expect(parseNotesUrlState("?page=999999").page).toBe(10_000)

    const refDate = new Date("2026-11-30T00:00:00+07:00")
    const baseState = {
      view: "timeline" as const,
      layout: "auto" as const,
      onlyPinned: false,
      onlyTasks: false,
      taskScope: "agenda" as const,
      taskPriority: null,
      space: null,
      tag: null,
      date: null,
      q: "",
      calendarYear: 2026,
      calendarMonth: 10,
      day: null,
      att: "all" as const,
      preview: null,
      noteId: null,
      dialog: null,
      editId: null,
      sidebarCollapsed: false,
    }

    expect(buildNotesUrlSearchParams({ ...baseState, page: 1 }, refDate).toString()).toBe("")
    expect(buildNotesUrlSearchParams({ ...baseState, page: 4 }, refDate).toString()).toBe("page=4")
    expect(
      buildNotesUrlSearchParams({ ...baseState, view: "calendar", page: 4 }, refDate).toString(),
    ).toBe("view=calendar")
    expect(
      parseNotesUrlState(buildNotesUrlSearchParams({ ...baseState, page: 4 }, refDate)).page,
    ).toBe(4)
  })
})
