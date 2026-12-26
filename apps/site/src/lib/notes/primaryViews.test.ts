import { describe, expect, test } from "bun:test"
import {
  isNotesMainView,
  isNotesOverflowView,
  NOTES_MAIN_VIEWS,
  NOTES_PRIMARY_VIEWS,
  visibleNotesPrimaryViews,
} from "./primaryViews"
import type { NotesPrimaryView } from "./urlState"

describe("notes primary view tabs", () => {
  test("keeps Timeline, Tasks, and Calendar as the always-visible main views", () => {
    expect([...NOTES_MAIN_VIEWS]).toEqual(["timeline", "tasks", "calendar"])
  })

  test("lists every tab view once (excluding assistant, which uses the floating button)", () => {
    expect([...NOTES_PRIMARY_VIEWS]).toEqual([
      "timeline",
      "journal",
      "people",
      "goals",
      "tasks",
      "calendar",
      "life",
      "inbox",
      "habits",
      "money",
      "attachments",
      "trash",
    ])
    expect(NOTES_PRIMARY_VIEWS).not.toContain("assistant")
    expect(new Set(NOTES_PRIMARY_VIEWS).size).toBe(NOTES_PRIMARY_VIEWS.length)
  })

  test("treats Journal, People, Goals, Life, Attachments, and Trash as overflow views", () => {
    const overflow: NotesPrimaryView[] = [
      "journal",
      "people",
      "goals",
      "life",
      "inbox",
      "assistant",
      "habits",
      "money",
      "attachments",
      "trash",
    ]
    for (const view of NOTES_MAIN_VIEWS) {
      expect(isNotesMainView(view)).toBe(true)
      expect(isNotesOverflowView(view)).toBe(false)
    }
    for (const view of overflow) {
      expect(isNotesMainView(view)).toBe(false)
      expect(isNotesOverflowView(view)).toBe(true)
    }
  })

  test("views switched off in settings are left out of the tabs, in the same order", () => {
    expect(visibleNotesPrimaryViews()).toBe(NOTES_PRIMARY_VIEWS)
    const visible = visibleNotesPrimaryViews(["inbox", "habits"])
    expect(visible).not.toContain("inbox")
    expect(visible).not.toContain("habits")
    expect(visible).toEqual(NOTES_PRIMARY_VIEWS.filter((v) => v !== "inbox" && v !== "habits"))
  })
})
