import { describe, expect, test } from "bun:test"
import {
  buildModuleViewHref,
  disabledModuleViews,
  isModuleViewEnabled,
  isNotesModuleView,
  MODULE_PARAM_MAX_KEYS,
  MODULE_PARAM_MAX_VALUE_LENGTH,
  MODULE_SETTINGS_SECTION,
  moduleParamsEqual,
  NOTES_MODULE_VIEWS,
  parseModuleParams,
  sanitizeModuleParams,
  writeModuleParams,
} from "./modules"
import { NOTES_PRIMARY_VIEWS } from "./primaryViews"
import { DEFAULT_NOTES_SETTINGS, NOTES_SETTINGS_KEYS, parseNotesSettings } from "./settings/schema"
import {
  buildNotesUrlSearchParams,
  type NotesUrlSerializableState,
  parseNotesUrlState,
} from "./urlState"

const REFERENCE = new Date(2026, 11, 25)

function serializable(overrides: Partial<NotesUrlSerializableState>): NotesUrlSerializableState {
  return {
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
    calendarYear: REFERENCE.getFullYear(),
    calendarMonth: REFERENCE.getMonth(),
    day: null,
    att: "all",
    preview: null,
    noteId: null,
    dialog: null,
    editId: null,
    sidebarCollapsed: false,
    ...overrides,
  }
}

describe("notes module views", () => {
  test("every module view is a valid /notes view with a settings section", () => {
    expect([...NOTES_MODULE_VIEWS]).toEqual(["assistant", "inbox", "habits", "money"])
    for (const view of NOTES_MODULE_VIEWS) {
      expect(isNotesModuleView(view)).toBe(true)
      if (view === "assistant") {
        // Assistant is opened via the floating quick-access button, not listed in main view tabs.
        expect(NOTES_PRIMARY_VIEWS).not.toContain(view)
      } else {
        expect(NOTES_PRIMARY_VIEWS).toContain(view)
      }
      expect(NOTES_SETTINGS_KEYS).toContain(MODULE_SETTINGS_SECTION[view])
      expect(parseNotesUrlState(`?view=${view}`).view).toBe(view)
    }
    for (const view of ["timeline", "tasks", "bogus", "", null, undefined]) {
      expect(isNotesModuleView(view)).toBe(false)
    }
  })

  test("a view is hidden when its feature is switched off", () => {
    expect(disabledModuleViews(DEFAULT_NOTES_SETTINGS)).toEqual([])
    const off = parseNotesSettings({ inbox: { enabled: false }, habits: { enabled: false } })
    expect(disabledModuleViews(off)).toEqual(["inbox", "habits"])
    expect(isModuleViewEnabled("assistant", off)).toBe(true)
    expect(isModuleViewEnabled("money", off)).toBe(true)
  })
})

describe("module URL parameters", () => {
  test("parse reads m_* parameters and ignores everything else", () => {
    expect(parseModuleParams("?view=inbox&m_status=new&m_q=tax%20receipt&space=Work&mq=1")).toEqual(
      {
        q: "tax receipt",
        status: "new",
      },
    )
    expect(parseModuleParams(new URLSearchParams("m_a=1&m_a=2&m_b="))).toEqual({ a: "1" })
    expect(parseModuleParams("")).toEqual({})
  })

  test("parse → write → parse is a round trip, also for unicode and reserved characters", () => {
    const bag = {
      q: "hoá đơn & thuế = 50%",
      status: "new",
      sel: "a1b2c3",
      "date-from": "2026-12-01",
      zh: "收据 #1?",
    }
    const search = writeModuleParams(new URLSearchParams("view=inbox"), bag).toString()
    expect(parseModuleParams(search)).toEqual(sanitizeModuleParams(bag))
    // Through a real address as well.
    const url = new URL(`https://example.test/notes?${search}`)
    expect(parseModuleParams(url.searchParams)).toEqual(sanitizeModuleParams(bag))
    // Keys are written in a stable order, so the same state always gives the same address.
    const shuffled = writeModuleParams(new URLSearchParams("view=inbox"), {
      zh: bag.zh,
      status: bag.status,
      sel: bag.sel,
      q: bag.q,
      "date-from": bag["date-from"],
    }).toString()
    expect(shuffled).toBe(search)
  })

  test("write replaces earlier module parameters and leaves the others", () => {
    const params = new URLSearchParams("view=money&m_old=1&m_range=30&space=Work")
    writeModuleParams(params, { range: "90" })
    expect(params.toString()).toBe("view=money&space=Work&m_range=90")
    writeModuleParams(params, {})
    expect(params.toString()).toBe("view=money&space=Work")
  })

  test("sanitize drops bad keys, empty and non-string values, and clamps size", () => {
    expect(
      sanitizeModuleParams({
        ok: " yes ",
        "": "x",
        "bad key": "x",
        "1st": "x",
        __proto__x: "x",
        empty: "  ",
        num: 5,
        nested: { a: 1 },
        long: "x".repeat(MODULE_PARAM_MAX_VALUE_LENGTH + 50),
      }),
    ).toEqual({ ok: "yes", long: "x".repeat(MODULE_PARAM_MAX_VALUE_LENGTH) })
    for (const garbage of [null, undefined, "x", 3, ["a"]]) {
      expect(sanitizeModuleParams(garbage)).toEqual({})
    }
    const many = Object.fromEntries(
      Array.from({ length: 60 }, (_, i) => [`k${String(i).padStart(2, "0")}`, "v"]),
    )
    expect(Object.keys(sanitizeModuleParams(many)).length).toBe(MODULE_PARAM_MAX_KEYS)
  })

  test("equality ignores key order and invalid entries", () => {
    expect(moduleParamsEqual({ a: "1", b: "2" }, { b: "2", a: "1" })).toBe(true)
    expect(moduleParamsEqual({ a: "1" }, { a: "1", b: "" })).toBe(true)
    expect(moduleParamsEqual({ a: "1" }, { a: "2" })).toBe(false)
    expect(moduleParamsEqual({ a: "1" }, {})).toBe(false)
  })

  test("builds a link to a module view", () => {
    expect(buildModuleViewHref("inbox")).toBe("/notes?view=inbox")
    expect(buildModuleViewHref("money", { range: "90", cat: "Phần mềm" })).toBe(
      "/notes?view=money&m_cat=Ph%E1%BA%A7n+m%E1%BB%81m&m_range=90",
    )
  })
})

describe("module parameters in the /notes URL state", () => {
  test("are parsed only for module views", () => {
    expect(parseNotesUrlState("?view=inbox&m_status=new&m_q=tax").moduleParams).toEqual({
      q: "tax",
      status: "new",
    })
    expect(parseNotesUrlState("?view=tasks&m_status=new").moduleParams).toEqual({})
    expect(parseNotesUrlState("?m_status=new").moduleParams).toEqual({})
  })

  test("survive a serialise → parse round trip together with the other state", () => {
    const state = serializable({
      view: "money",
      q: "netflix",
      sidebarCollapsed: true,
      noteId: "abc",
      moduleParams: { range: "90", cat: "Software & tools", sel: "x1" },
    })
    const search = buildNotesUrlSearchParams(state, REFERENCE).toString()
    const parsed = parseNotesUrlState(search)
    expect(parsed.view).toBe("money")
    expect(parsed.q).toBe("netflix")
    expect(parsed.noteId).toBe("abc")
    expect(parsed.sidebarCollapsed).toBe(true)
    expect(parsed.moduleParams).toEqual({ cat: "Software & tools", range: "90", sel: "x1" })
    // Serialising what was parsed gives the same address again.
    expect(
      buildNotesUrlSearchParams(
        serializable({ ...state, moduleParams: parsed.moduleParams }),
        REFERENCE,
      ).toString(),
    ).toBe(search)
  })

  test("are cleared from the address when the view is not a module view", () => {
    const search = buildNotesUrlSearchParams(
      serializable({ view: "tasks", moduleParams: { status: "new" } }),
      REFERENCE,
    ).toString()
    expect(search).toBe("view=tasks")
    expect(
      buildNotesUrlSearchParams(
        serializable({ view: "inbox", moduleParams: {} }),
        REFERENCE,
      ).toString(),
    ).toBe("view=inbox")
  })
})
