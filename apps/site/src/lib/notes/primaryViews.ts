import type { NotesPrimaryView } from "./urlState"

export const NOTES_PRIMARY_VIEWS = [
  "timeline",
  "journal",
  "people",
  "goals",
  "tasks",
  "calendar",
  "life",
  "inbox",
  "assistant",
  "habits",
  "money",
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

/** The tabs to show: every primary view except the ones switched off in settings. */
export function visibleNotesPrimaryViews(
  hidden: readonly NotesPrimaryView[] = [],
): readonly NotesPrimaryView[] {
  if (hidden.length === 0) return NOTES_PRIMARY_VIEWS
  const hiddenSet = new Set<NotesPrimaryView>(hidden)
  return NOTES_PRIMARY_VIEWS.filter((view) => !hiddenSet.has(view))
}
