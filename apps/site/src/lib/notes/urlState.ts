import {
  isJournalHorizon,
  type JournalHorizon,
  periodKeyForDate,
  resolveJournalPeriod,
} from "../journal/periods"
import type { AttachmentFilter } from "./attachments"
import type { TaskPriority, TaskScope } from "./metadata"
import {
  isNotesModuleView,
  type NotesModuleParams,
  parseModuleParams,
  writeModuleParams,
} from "./modules"
import type { TaskViewDisplayMode } from "./taskTable"

export type NotesPrimaryView =
  | "timeline"
  | "journal"
  | "people"
  | "goals"
  | "tasks"
  | "calendar"
  | "life"
  | "attachments"
  | "trash"
  // Module views (see ./modules.ts): one lazily loaded component each.
  | "assistant"
  | "inbox"
  | "habits"
  | "money"
export type NotesViewMode = "single" | "2-col" | "3-col" | "auto"
export type NotesDialogType = "new" | "edit" | "spaces" | "lunar" | "quick"
export type NotesFilterFlag = "pinned" | "tasks"

export interface NotesUrlState {
  view: NotesPrimaryView
  layout: NotesViewMode | null
  onlyPinned: boolean
  onlyTasks: boolean
  taskScope: TaskScope
  taskView: TaskViewDisplayMode
  taskPriority: TaskPriority | null
  space: string | null
  spaceView: string | null
  tag: string | null
  date: string | null
  q: string
  page: number
  monthYear: number | null
  monthZero: number | null
  day: string | null
  att: AttachmentFilter
  preview: string | null
  noteId: string | null
  personId: string | null
  goalId: string | null
  journalHorizon: JournalHorizon
  journalPeriod: string | null
  dialog: NotesDialogType | null
  editId: string | null
  sidebarCollapsed: boolean | null
  /** `m_*` parameters of the active module view; empty for every other view. */
  moduleParams: NotesModuleParams
}

export interface NotesUrlSerializableState {
  view: NotesPrimaryView
  layout: NotesViewMode
  onlyPinned: boolean
  onlyTasks: boolean
  taskScope: TaskScope
  taskView?: TaskViewDisplayMode
  taskPriority: TaskPriority | null
  space: string | null
  spaceView?: string | null
  tag: string | null
  date: string | null
  q: string
  page?: number
  calendarYear: number
  calendarMonth: number
  day: string | null
  att: AttachmentFilter
  preview: string | null
  noteId: string | null
  personId?: string | null
  goalId?: string | null
  journalHorizon?: JournalHorizon
  journalPeriod?: string | null
  dialog: NotesDialogType | null
  editId: string | null
  sidebarCollapsed: boolean
  /** Written as `m_*` parameters, and only while a module view is active. */
  moduleParams?: NotesModuleParams
}

const VALID_VIEWS = new Set<NotesPrimaryView>([
  "timeline",
  "journal",
  "people",
  "goals",
  "tasks",
  "calendar",
  "life",
  "attachments",
  "trash",
  "assistant",
  "inbox",
  "habits",
  "money",
])

export function isValidNotesPrimaryView(raw: string | null | undefined): raw is NotesPrimaryView {
  return typeof raw === "string" && VALID_VIEWS.has(raw as NotesPrimaryView)
}
const VALID_LAYOUTS = new Set<NotesViewMode>(["single", "2-col", "3-col", "auto"])
const VALID_TASK_SCOPES = new Set<TaskScope>([
  "agenda",
  "today",
  "week",
  "month",
  "completed",
  "all",
])
const VALID_TASK_VIEWS = new Set<TaskViewDisplayMode>(["blocks", "table"])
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
const POSITIVE_INT_RE = /^\d+$/

function parsePageParam(raw: string | null): number {
  const trimmed = raw?.trim() ?? ""
  if (!trimmed || !POSITIVE_INT_RE.test(trimmed)) return 1
  const parsed = Number.parseInt(trimmed, 10)
  return Number.isFinite(parsed) && parsed >= 1 ? Math.min(parsed, 10_000) : 1
}

function parseFilterTokens(raw: string | null): Set<string> {
  const tokens = new Set<string>()
  if (!raw) return tokens
  for (const part of raw.split(",")) {
    const token = part.trim().toLowerCase()
    if (token) tokens.add(token)
  }
  return tokens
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

  const filterTokens = parseFilterTokens(params.get("filter"))
  const onlyPinned = filterTokens.has("pinned")
  const onlyTasks = filterTokens.has("tasks")

  const rawTaskScope = params.get("taskScope") as TaskScope | null
  const taskScope: TaskScope =
    rawTaskScope && VALID_TASK_SCOPES.has(rawTaskScope) ? rawTaskScope : "agenda"

  const rawTaskView = params.get("taskView") as TaskViewDisplayMode | null
  const taskView: TaskViewDisplayMode =
    rawTaskView && VALID_TASK_VIEWS.has(rawTaskView) ? rawTaskView : "blocks"

  const rawTaskPriority = params.get("priority") as TaskPriority | null
  const taskPriority: TaskPriority | null =
    rawTaskPriority && VALID_TASK_PRIORITIES.has(rawTaskPriority) ? rawTaskPriority : null

  const space = params.get("space")?.trim() || null
  const spaceView = space ? params.get("spaceView")?.trim() || null : null
  const tag = params.get("tag")?.trim() || null

  const rawDate = params.get("date")?.trim() || null
  const date = rawDate && DATE_RE.test(rawDate) ? rawDate : null

  const q = (params.get("q") ?? "").trim()
  const page = view === "timeline" ? parsePageParam(params.get("page")) : 1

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
  const rawPersonId = params.get("person")?.trim() || null
  const personId = view === "people" ? rawPersonId : null
  const rawGoalId = params.get("goal")?.trim() || null
  const goalId = view === "goals" ? rawGoalId : null
  const rawHorizon = params.get("horizon")?.trim() || null
  const journalHorizon: JournalHorizon =
    view === "journal" && isJournalHorizon(rawHorizon) ? rawHorizon : "day"
  const rawPeriod = params.get("period")?.trim() || null
  const journalPeriod =
    view === "journal" && rawPeriod && resolveJournalPeriod(journalHorizon, rawPeriod)
      ? rawPeriod
      : null
  const rawDialog = params.get("dialog")?.trim() || null
  const rawEditId = params.get("id")?.trim() || null
  let dialog: NotesDialogType | null = null
  let editId: string | null = null
  if (
    rawDialog === "new" ||
    rawDialog === "spaces" ||
    rawDialog === "lunar" ||
    rawDialog === "quick"
  ) {
    dialog = rawDialog
  } else if (rawDialog === "edit" && rawEditId) {
    dialog = "edit"
    editId = rawEditId
  }

  const rawSidebar = params.get("sidebar")
  let sidebarCollapsed: boolean | null = null
  if (rawSidebar === "collapsed") {
    sidebarCollapsed = true
  } else if (rawSidebar === "expanded") {
    sidebarCollapsed = false
  }

  const moduleParams = isNotesModuleView(view) ? parseModuleParams(params) : {}

  return {
    view,
    layout,
    onlyPinned,
    onlyTasks,
    taskScope,
    taskView,
    taskPriority,
    space,
    spaceView,
    tag,
    date,
    q,
    page,
    monthYear,
    monthZero,
    day,
    att,
    preview,
    noteId,
    personId,
    goalId,
    journalHorizon,
    journalPeriod,
    dialog,
    editId,
    sidebarCollapsed,
    moduleParams,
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
  const filterTokens: NotesFilterFlag[] = []
  if (state.onlyPinned) filterTokens.push("pinned")
  if (state.onlyTasks && state.view !== "tasks") filterTokens.push("tasks")
  if (filterTokens.length > 0) {
    params.set("filter", filterTokens.join(","))
  }
  if (state.view === "tasks" && state.taskScope !== "agenda") {
    params.set("taskScope", state.taskScope)
  }
  if (state.view === "tasks" && state.taskView === "table") {
    params.set("taskView", "table")
  }
  if (state.view === "tasks" && state.taskPriority) {
    params.set("priority", state.taskPriority)
  }
  if (state.space) {
    params.set("space", state.space)
    if (state.spaceView && state.spaceView !== "grid") {
      params.set("spaceView", state.spaceView)
    }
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
    state.view === "timeline" &&
    typeof state.page === "number" &&
    Number.isFinite(state.page) &&
    Math.floor(state.page) > 1
  ) {
    params.set("page", String(Math.min(Math.floor(state.page), 10_000)))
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
  if (state.view === "people" && state.personId) {
    params.set("person", state.personId)
  }
  if (state.view === "goals" && state.goalId) {
    params.set("goal", state.goalId)
  }
  if (state.view === "journal") {
    const horizon = state.journalHorizon ?? "day"
    if (horizon !== "day") {
      params.set("horizon", horizon)
    }
    const refDateStr = `${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, "0")}-${String(referenceDate.getDate()).padStart(2, "0")}`
    const defaultPeriod = periodKeyForDate(horizon, refDateStr)
    if (state.journalPeriod && state.journalPeriod !== defaultPeriod) {
      params.set("period", state.journalPeriod)
    }
  }
  if (state.dialog === "edit" && state.editId) {
    params.set("dialog", "edit")
    params.set("id", state.editId)
  } else if (
    state.dialog === "new" ||
    state.dialog === "spaces" ||
    state.dialog === "lunar" ||
    state.dialog === "quick"
  ) {
    params.set("dialog", state.dialog)
  }
  if (state.sidebarCollapsed) {
    params.set("sidebar", "collapsed")
  }
  if (isNotesModuleView(state.view) && state.moduleParams) {
    writeModuleParams(params, state.moduleParams)
  }

  return params
}
