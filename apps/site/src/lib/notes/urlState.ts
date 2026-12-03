import type { AttachmentFilter } from "./attachments"
import type { TaskPriority, TaskScope } from "./metadata"

export type NotesPrimaryView = "timeline" | "tasks" | "calendar" | "attachments"
export type NotesViewMode = "single" | "2-col" | "3-col" | "auto"

export interface NotesUrlState {
  view: NotesPrimaryView
  layout: NotesViewMode | null
  onlyPinned: boolean
  onlyTasks: boolean
  taskScope: TaskScope
  taskPriority: TaskPriority | null
  space: string | null
  tag: string | null
  date: string | null
  q: string
  monthYear: number | null
  monthZero: number | null
  day: string | null
  att: AttachmentFilter
  preview: string | null
  noteId: string | null
  editId: string | null
  isNewModal: boolean
  spaces: boolean
  sidebarCollapsed: boolean | null
}

export interface NotesUrlSerializableState {
  view: NotesPrimaryView
  layout: NotesViewMode
  onlyPinned: boolean
  onlyTasks: boolean
  taskScope: TaskScope
  taskPriority: TaskPriority | null
  space: string | null
  tag: string | null
  date: string | null
  q: string
  calendarYear: number
  calendarMonth: number
  day: string | null
  att: AttachmentFilter
  preview: string | null
  noteId: string | null
  editId: string | null
  isNewModal: boolean
  spaces: boolean
  sidebarCollapsed: boolean
}

const VALID_VIEWS = new Set<NotesPrimaryView>(["timeline", "tasks", "calendar", "attachments"])
const VALID_LAYOUTS = new Set<NotesViewMode>(["single", "2-col", "3-col", "auto"])
const VALID_TASK_SCOPES = new Set<TaskScope>([
  "agenda",
  "today",
  "week",
  "month",
  "completed",
  "all",
])
const VALID_TASK_PRIORITIES = new Set<TaskPriority>(["low", "medium", "high", "urgent"])
const VALID_ATT_FILTERS = new Set<AttachmentFilter>([
  "all",
  "media",
  "audio",
  "documents",
  "link-previews",
  "unused",
])
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MONTH_RE = /^(\d{4})-(\d{2})$/

function isTruthyParam(value: string | null): boolean {
  return value === "1" || value === "true"
}

/** Parse `/notes` view-state parameters from a query string or URLSearchParams. */
export function parseNotesUrlState(input: string | URLSearchParams): NotesUrlState {
  const params =
    typeof input === "string"
      ? new URLSearchParams(input.startsWith("?") ? input.slice(1) : input)
      : input

  const rawView = params.get("view") as NotesPrimaryView | null
  const view: NotesPrimaryView = rawView && VALID_VIEWS.has(rawView) ? rawView : "timeline"

  const rawLayout = params.get("layout") as NotesViewMode | null
  const layout: NotesViewMode | null = rawLayout && VALID_LAYOUTS.has(rawLayout) ? rawLayout : null

  const onlyPinned = isTruthyParam(params.get("onlyPinned"))
  const onlyTasks = !onlyPinned && isTruthyParam(params.get("onlyTasks"))

  const rawTaskScope = params.get("taskScope") as TaskScope | null
  const taskScope: TaskScope =
    rawTaskScope && VALID_TASK_SCOPES.has(rawTaskScope) ? rawTaskScope : "agenda"

  const rawTaskPriority = params.get("priority") as TaskPriority | null
  const taskPriority: TaskPriority | null =
    rawTaskPriority && VALID_TASK_PRIORITIES.has(rawTaskPriority) ? rawTaskPriority : null

  const space = params.get("space")?.trim() || null
  const tag = params.get("tag")?.trim() || null

  const rawDate = params.get("date")?.trim() || null
  const date = rawDate && DATE_RE.test(rawDate) ? rawDate : null

  const q = (params.get("q") ?? params.get("search") ?? "").trim()

  const rawMonth = params.get("month")?.trim() || null
  let monthYear: number | null = null
  let monthZero: number | null = null
  if (rawMonth) {
    const match = MONTH_RE.exec(rawMonth)
    if (match) {
      const y = Number(match[1])
      const m = Number(match[2])
      if (y >= 1970 && y <= 2100 && m >= 1 && m <= 12) {
        monthYear = y
        monthZero = m - 1
      }
    }
  }

  const rawDay = params.get("day")?.trim() || null
  const day = view === "calendar" && rawDay && DATE_RE.test(rawDay) ? rawDay : null

  const rawAtt = params.get("att") as AttachmentFilter | null
  const att: AttachmentFilter = rawAtt && VALID_ATT_FILTERS.has(rawAtt) ? rawAtt : "all"

  const rawPreview = params.get("preview")?.trim() || null
  const preview = view === "attachments" ? rawPreview : null

  const noteId = params.get("note")?.trim() || null
  const editId = params.get("edit")?.trim() || null
  const isNewModal = !editId && isTruthyParam(params.get("new"))
  const spaces = isTruthyParam(params.get("spaces"))

  const rawSidebar = params.get("sidebar")
  let sidebarCollapsed: boolean | null = null
  if (rawSidebar === "collapsed" || rawSidebar === "0" || rawSidebar === "false") {
    sidebarCollapsed = true
  } else if (rawSidebar === "expanded" || rawSidebar === "1" || rawSidebar === "true") {
    sidebarCollapsed = false
  }

  return {
    view,
    layout,
    onlyPinned,
    onlyTasks,
    taskScope,
    taskPriority,
    space,
    tag,
    date,
    q,
    monthYear,
    monthZero,
    day,
    att,
    preview,
    noteId,
    editId,
    isNewModal,
    spaces,
    sidebarCollapsed,
  }
}

/** Serialize active `/notes` UI view-states into clean URLSearchParams (omitting defaults). */
export function buildNotesUrlSearchParams(
  state: NotesUrlSerializableState,
  referenceDate: Date = new Date(),
): URLSearchParams {
  const params = new URLSearchParams()

  if (state.view !== "timeline") {
    params.set("view", state.view)
  }
  if (state.layout !== "auto") {
    params.set("layout", state.layout)
  }
  if (state.onlyPinned) {
    params.set("onlyPinned", "1")
  } else if (state.onlyTasks && state.view !== "tasks") {
    params.set("onlyTasks", "1")
  }
  if (state.view === "tasks" && state.taskScope !== "agenda") {
    params.set("taskScope", state.taskScope)
  }
  if (state.view === "tasks" && state.taskPriority) {
    params.set("priority", state.taskPriority)
  }
  if (state.space) {
    params.set("space", state.space)
  }
  if (state.tag) {
    params.set("tag", state.tag)
  }
  if (state.date) {
    params.set("date", state.date)
  }
  const trimmedQ = state.q.trim()
  if (trimmedQ) {
    params.set("q", trimmedQ)
  }
  if (
    state.calendarYear !== referenceDate.getFullYear() ||
    state.calendarMonth !== referenceDate.getMonth()
  ) {
    params.set("month", `${state.calendarYear}-${String(state.calendarMonth + 1).padStart(2, "0")}`)
  }
  if (state.view === "calendar" && state.day) {
    params.set("day", state.day)
  }
  if (state.view === "attachments" && state.att !== "all") {
    params.set("att", state.att)
  }
  if (state.view === "attachments" && state.preview) {
    params.set("preview", state.preview)
  }
  if (state.noteId) {
    params.set("note", state.noteId)
  }
  if (state.editId) {
    params.set("edit", state.editId)
  } else if (state.isNewModal) {
    params.set("new", "1")
  }
  if (state.spaces) {
    params.set("spaces", "1")
  }
  if (state.sidebarCollapsed) {
    params.set("sidebar", "collapsed")
  }

  return params
}
