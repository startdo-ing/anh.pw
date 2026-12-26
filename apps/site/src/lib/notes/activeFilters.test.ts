import { describe, expect, test } from "bun:test"
import {
  type NotesActiveFilterInput,
  resolveVisibleActiveFilters,
  viewSupportsNotesFilters,
} from "./activeFilters"
import type { NotesPrimaryView } from "./urlState"

const EMPTY_FILTERS: NotesActiveFilterInput = {
  onlyPinned: false,
  onlyTasks: false,
  includeContactNotes: false,
  tag: null,
  space: null,
  date: null,
  searchQuery: "",
}

describe("notes active filter bar visibility", () => {
  test("hides the bar when no filters are active or search is whitespace only", () => {
    expect(resolveVisibleActiveFilters("timeline", EMPTY_FILTERS).hasAny).toBe(false)
    expect(
      resolveVisibleActiveFilters("timeline", { ...EMPTY_FILTERS, searchQuery: "   " }).hasAny,
    ).toBe(false)
  })

  test("shows a chip for includeContactNotes on timeline/calendar/attachments but hides it on tasks/trash", () => {
    const withContacts = { ...EMPTY_FILTERS, includeContactNotes: true }
    expect(resolveVisibleActiveFilters("timeline", withContacts)).toMatchObject({
      includeContactNotes: true,
      hasAny: true,
    })
    expect(resolveVisibleActiveFilters("calendar", withContacts)).toMatchObject({
      includeContactNotes: true,
      hasAny: true,
    })
    expect(resolveVisibleActiveFilters("attachments", withContacts)).toMatchObject({
      includeContactNotes: true,
      hasAny: true,
    })
    expect(resolveVisibleActiveFilters("tasks", withContacts)).toMatchObject({
      includeContactNotes: false,
      hasAny: false,
    })
    expect(resolveVisibleActiveFilters("trash", withContacts)).toMatchObject({
      includeContactNotes: false,
      hasAny: false,
    })
  })

  test("hides redundant onlyTasks on tasks view and date filter on calendar view", () => {
    expect(resolveVisibleActiveFilters("tasks", { ...EMPTY_FILTERS, onlyTasks: true }).hasAny).toBe(
      false,
    )
    expect(
      resolveVisibleActiveFilters("calendar", { ...EMPTY_FILTERS, date: "2026-12-26" }).hasAny,
    ).toBe(false)
    expect(
      resolveVisibleActiveFilters("timeline", { ...EMPTY_FILTERS, date: "2026-12-26" }),
    ).toMatchObject({
      date: true,
      hasAny: true,
    })
  })

  test("hides the filter bar on views that do not consume global note filters", () => {
    const allSet: NotesActiveFilterInput = {
      onlyPinned: true,
      onlyTasks: true,
      includeContactNotes: true,
      tag: "design",
      space: "Work",
      date: "2026-12-26",
      searchQuery: "hello",
    }
    const nonFilterableViews: NotesPrimaryView[] = [
      "journal",
      "people",
      "goals",
      "life",
      "assistant",
      "inbox",
      "habits",
      "money",
    ]
    for (const view of nonFilterableViews) {
      expect(viewSupportsNotesFilters(view)).toBe(false)
      expect(resolveVisibleActiveFilters(view, allSet).hasAny).toBe(false)
    }
  })

  test("shows relevant filters on tasks view when pinned/space/tag/date/search are set", () => {
    const res = resolveVisibleActiveFilters("tasks", {
      ...EMPTY_FILTERS,
      space: "Work",
      searchQuery: "deploy",
    })
    expect(res).toMatchObject({
      space: true,
      searchQuery: true,
      hasAny: true,
    })
  })
})
