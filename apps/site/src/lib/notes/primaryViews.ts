import type { NotesPrimaryView } from "./urlState"

export const NOTES_PRIMARY_VIEWS = [
  "timeline",
  "journal",
  "people",
  "goals",
  "tasks",
  "calendar",
  "life",
  "attachments",
  "trash",
] as const satisfies readonly NotesPrimaryView[]

export const NOTES_MAIN_VIEWS = ["timeline", "tasks", "calendar"] as const

export type NotesMainView = (typeof NOTES_MAIN_VIEWS)[number]

const MAIN_VIEW_SET = new Set<string>(NOTES_MAIN_VIEWS)

export function isNotesMainView(view: NotesPrimaryView): view is NotesMainView {
  return MAIN_VIEW_SET.has(view)
}

export function isNotesOverflowView(view: NotesPrimaryView): boolean {
  return !isNotesMainView(view)
}
