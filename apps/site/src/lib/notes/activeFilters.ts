import type { NotesPrimaryView } from "./urlState"

export interface NotesActiveFilterInput {
  onlyPinned: boolean
  onlyTasks: boolean
  includeContactNotes: boolean
  tag: string | null
  space: string | null
  date: string | null
  searchQuery: string
}

export interface VisibleActiveFilters {
  onlyPinned: boolean
  onlyTasks: boolean
  includeContactNotes: boolean
  tag: boolean
  space: boolean
  date: boolean
  searchQuery: boolean
  hasAny: boolean
}

const FILTERABLE_VIEWS = new Set<NotesPrimaryView>([
  "timeline",
  "tasks",
  "calendar",
  "attachments",
  "trash",
])

export function viewSupportsNotesFilters(view: NotesPrimaryView): boolean {
  return FILTERABLE_VIEWS.has(view)
}

export function resolveVisibleActiveFilters(
  view: NotesPrimaryView,
  input: NotesActiveFilterInput,
): VisibleActiveFilters {
  if (!viewSupportsNotesFilters(view)) {
    return {
      onlyPinned: false,
      onlyTasks: false,
      includeContactNotes: false,
      tag: false,
      space: false,
      date: false,
      searchQuery: false,
      hasAny: false,
    }
  }

  const onlyPinned = Boolean(input.onlyPinned)
  const onlyTasks = Boolean(input.onlyTasks) && view !== "tasks"
  const includeContactNotes =
    Boolean(input.includeContactNotes) && view !== "tasks" && view !== "trash"
  const tag = Boolean(input.tag)
  const space = Boolean(input.space)
  const date = Boolean(input.date) && view !== "calendar"
  const searchQuery = Boolean(input.searchQuery.trim())

  return {
    onlyPinned,
    onlyTasks,
    includeContactNotes,
    tag,
    space,
    date,
    searchQuery,
    hasAny: onlyPinned || onlyTasks || includeContactNotes || tag || space || date || searchQuery,
  }
}
