import { describe, expect, test } from "bun:test"
import {
  isNotesMainView,
  isNotesOverflowView,
  NOTES_MAIN_VIEWS,
  NOTES_PRIMARY_VIEWS,
} from "./primaryViews"
import type { NotesPrimaryView } from "./urlState"

describe("notes primary view tabs", () => {
  test("keeps Timeline, Tasks, and Calendar as the always-visible main views", () => {
    expect([...NOTES_MAIN_VIEWS]).toEqual(["timeline", "tasks", "calendar"])
  })

  test("lists every primary view once, with overflow views after the main set", () => {
    expect([...NOTES_PRIMARY_VIEWS]).toEqual([
      "timeline",
      "journal",
      "people",
      "goals",
      "tasks",
      "calendar",
      "life",
      "attachments",
      "trash",
    ])
    expect(new Set(NOTES_PRIMARY_VIEWS).size).toBe(NOTES_PRIMARY_VIEWS.length)
  })

  test("treats Journal, People, Goals, Life, Attachments, and Trash as overflow views", () => {
    const overflow: NotesPrimaryView[] = [
      "journal",
      "people",
      "goals",
      "life",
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
})
