import { hasTaskChecklist } from "./listing"
import { extractMemoTasks, type MemoTaskItem } from "./taskList"

export type TaskStatus = "todo" | "in_progress" | "done" | "cancelled"
export type TaskPriority = "low" | "medium" | "high" | "urgent"
export type TaskScope = "agenda" | "today" | "week" | "month" | "completed" | "all"
export type TaskAgendaBucket =
  | "overdue"
  | "today"
  | "week"
  | "month"
  | "upcoming"
  | "unscheduled"
  | "completed"

export type CustomMetaScalar = string | number | boolean | null
export type CustomPropertyType =
  | "text"
  | "number"
  | "boolean"
  | "date"
  | "select"
  | "currency"
  | "url"

export interface MemoTaskMeta {
  enabled?: boolean
  status?: TaskStatus
  dueAt?: string | null
  dueHasTime?: boolean
  scheduledAt?: string | null
  priority?: TaskPriority | null
  completedAt?: string | null
}

export interface MemoGeoMeta {
  lat?: number
  lng?: number
  label?: string
  address?: string
  mapUrl?: string
  accuracyMeters?: number
}

export interface MemoLinkMeta {
  url: string
  title?: string
  description?: string
  image?: string
  icon?: string
}

export type MemoCustomMeta = Record<string, CustomMetaScalar>

export interface MemoStructuredMetadata {
  tags?: string[]
  links?: MemoLinkMeta[]
  attachments?: unknown[]
  originalName?: string
  task?: MemoTaskMeta
  geo?: MemoGeoMeta
  custom?: MemoCustomMeta
  customTypes?: Record<string, string>
  customRoles?: Record<string, string>
  customOptions?: Record<string, string[]>
  [key: string]: unknown
}

export interface CustomPropertyEntry {
  id: string
  key: string
  type: CustomPropertyType
  value: string
  boolValue: boolean
  options?: string[]
}

export interface NoteDialogMetadataState {
  taskEnabled: boolean
  taskStatus: TaskStatus
  dueDate: string
  dueTime: string
  scheduledDate: string
  priority: TaskPriority | ""
  completedAt: string | null
  geoLat: string
  geoLng: string
  geoLabel: string
  geoAddress: string
  geoMapUrl: string
  geoAccuracyMeters: number | null
  customEntries: CustomPropertyEntry[]
}

export interface MemoTaskSummary {
  isTask: boolean
  hasExplicitTaskMeta: boolean
  status: TaskStatus
  isCompleted: boolean
  priority: TaskPriority | null
  dueAt: string | null
  dueDateKey: string | null
  dueTimeLabel: string | null
  dueHasTime: boolean
  scheduledAt: string | null
  scheduledDateKey: string | null
  targetDateKey: string | null
  completedAt: string | null
  bucket: TaskAgendaBucket
  isOverdue: boolean
  checklist: MemoTaskItem[]
  checklistTotal: number
  checklistCompleted: number
  checklistPending: number
}

export const DEFAULT_NOTES_TIMEZONE = "Asia/Ho_Chi_Minh"

const VALID_TASK_STATUSES = new Set<TaskStatus>(["todo", "in_progress", "done", "cancelled"])
const VALID_TASK_PRIORITIES = new Set<TaskPriority>(["low", "medium", "high", "urgent"])
export const VALID_TASK_SCOPES = new Set<TaskScope>([
  "agenda",
  "today",
  "week",
  "month",
  "completed",
  "all",
])

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_ONLY_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

export const PRIORITY_ORDER: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
}

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To Do",
  in_progress: "In Progress",
  done: "Done",
  cancelled: "Cancelled",
}

export const TASK_STATUS_ICONS: Record<TaskStatus, string> = {
  todo: "☑️",
  in_progress: "⏳",
  done: "✅",
  cancelled: "🚫",
}

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
}

export const TASK_PRIORITY_ICONS: Record<TaskPriority, string> = {
  low: "🌿",
  medium: "🎯",
  high: "⚡",
  urgent: "🚨",
}

/** Format a Date in a specific IANA timezone (or local runtime timezone when omitted) as YYYY-MM-DD. */
export function formatDateKey(dateInput: Date | string, timeZone?: string): string {
  if (typeof dateInput === "string" && DATE_ONLY_RE.test(dateInput.trim())) {
    return dateInput.trim()
  }
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(d.getTime())) return ""

  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(d)
      const year = parts.find((p) => p.type === "year")?.value
      const month = parts.find((p) => p.type === "month")?.value
      const day = parts.find((p) => p.type === "day")?.value
      if (year && month && day) return `${year}-${month}-${day}`
    } catch {
      // Fall back to local date formatting if timezone is unavailable
    }
  }

  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const dd = String(d.getDate()).padStart(2, "0")
  return `${yyyy}-${mm}-${dd}`
}

/** Format HH:mm from a Date in the given IANA timezone (or local runtime timezone). */
export function formatTimeHm(dateInput: Date | string, timeZone?: string): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(d.getTime())) return ""

  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(d)
      const hour = parts.find((p) => p.type === "hour")?.value
      const minute = parts.find((p) => p.type === "minute")?.value
      if (hour && minute) return `${hour === "24" ? "00" : hour}:${minute}`
    } catch {
      // Fall back to local clock
    }
  }

  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

/** Add `days` calendar days to a YYYY-MM-DD key safely without DST/timezone drift. */
export function addDaysToDateKey(dateKey: string, days: number): string {
  if (!DATE_ONLY_RE.test(dateKey)) return ""
  const [y, m, d] = dateKey.split("-").map(Number)
  const utc = new Date(Date.UTC(y, m - 1, d + days))
  const yyyy = utc.getUTCFullYear()
  const mm = String(utc.getUTCMonth() + 1).padStart(2, "0")
  const dd = String(utc.getUTCDate()).padStart(2, "0")
  return `${yyyy}-${mm}-${dd}`
}

/** Combine a YYYY-MM-DD date and optional HH:mm wall time into a normalized storage value. */
export function combineDateAndTimeInput(
  dateStr: string,
  timeStr: string,
  timeZoneOffset?: string,
): { isoOrDate: string; hasTime: boolean } | null {
  const cleanDate = dateStr.trim()
  if (!DATE_ONLY_RE.test(cleanDate)) return null
  const cleanTime = timeStr.trim()
  if (!cleanTime || !TIME_ONLY_RE.test(cleanTime)) {
    return { isoOrDate: cleanDate, hasTime: false }
  }
  const isoCandidate = timeZoneOffset
    ? `${cleanDate}T${cleanTime}:00${timeZoneOffset}`
    : `${cleanDate}T${cleanTime}:00`
  const parsed = new Date(isoCandidate)
  if (Number.isNaN(parsed.getTime())) {
    return { isoOrDate: cleanDate, hasTime: false }
  }
  return { isoOrDate: parsed.toISOString(), hasTime: true }
}

function normalizeDateStorageString(raw: unknown): { value: string; hasTime: boolean } | null {
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (DATE_ONLY_RE.test(trimmed)) {
    return { value: trimmed, hasTime: false }
  }
  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return null
  return { value: parsed.toISOString(), hasTime: true }
}

function sanitizeHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString()
    }
  } catch {
    return undefined
  }
  return undefined
}

function parseFiniteCoord(raw: unknown, min: number, max: number): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= min && raw <= max) {
    return Number(raw.toFixed(6))
  }
  if (typeof raw === "string" && raw.trim()) {
    const n = Number(raw.trim())
    if (Number.isFinite(n) && n >= min && n <= max) {
      return Number(n.toFixed(6))
    }
  }
  return undefined
}

/** Parse coordinates from `"lat, lng"` text or Google Maps / OpenStreetMap URLs. */
export function parseGeoLocationInput(raw: string): { lat: number; lng: number } | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  // Direct "lat, lng" or "lat lng"
  const pairMatch = /^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/.exec(trimmed)
  if (pairMatch) {
    const lat = parseFiniteCoord(pairMatch[1], -90, 90)
    const lng = parseFiniteCoord(pairMatch[2], -180, 180)
    if (lat !== undefined && lng !== undefined) return { lat, lng }
  }

  // Google Maps "@lat,lng" or query params ?q=lat,lng / ?ll=lat,lng / OpenStreetMap #map=z/lat/lng
  const atMatch = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(trimmed)
  if (atMatch) {
    const lat = parseFiniteCoord(atMatch[1], -90, 90)
    const lng = parseFiniteCoord(atMatch[2], -180, 180)
    if (lat !== undefined && lng !== undefined) return { lat, lng }
  }

  const osmHashMatch = /#map=\d+\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/.exec(trimmed)
  if (osmHashMatch) {
    const lat = parseFiniteCoord(osmHashMatch[1], -90, 90)
    const lng = parseFiniteCoord(osmHashMatch[2], -180, 180)
    if (lat !== undefined && lng !== undefined) return { lat, lng }
  }

  try {
    const url = new URL(trimmed)
    for (const key of ["q", "ll", "center", "query"]) {
      const param = url.searchParams.get(key)
      if (!param) continue
      const inner = parseGeoLocationInput(param)
      if (inner) return inner
    }
    const mlat = url.searchParams.get("mlat")
    const mlon = url.searchParams.get("mlon")
    if (mlat && mlon) {
      const lat = parseFiniteCoord(mlat, -90, 90)
      const lng = parseFiniteCoord(mlon, -180, 180)
      if (lat !== undefined && lng !== undefined) return { lat, lng }
    }
  } catch {
    // Ignore non-URL strings
  }

  return null
}

/** Build an external map URL for a geo metadata block. */
export function buildGeoMapUrl(geo: MemoGeoMeta | null | undefined): string | null {
  if (!geo) return null
  const explicit = sanitizeHttpUrl(geo.mapUrl)
  if (explicit) return explicit
  if (typeof geo.lat === "number" && typeof geo.lng === "number") {
    return `https://www.openstreetmap.org/?mlat=${geo.lat}&mlon=${geo.lng}#map=16/${geo.lat}/${geo.lng}`
  }
  return null
}

/** Human-readable geo chip label. */
export function formatGeoDisplay(geo: MemoGeoMeta | null | undefined): string {
  if (!geo) return ""
  const label = geo.label?.trim()
  if (label) return label
  const address = geo.address?.trim()
  if (address) return address
  if (typeof geo.lat === "number" && typeof geo.lng === "number") {
    return `${geo.lat.toFixed(4)}, ${geo.lng.toFixed(4)}`
  }
  if (geo.mapUrl?.trim()) return "Map Link"
  return ""
}

/** Normalize raw task metadata object; returns undefined if no meaningful task fields remain. */
export function sanitizeTaskMetadata(raw: unknown): MemoTaskMeta | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const rec = raw as Record<string, unknown>

  const status =
    typeof rec.status === "string" && VALID_TASK_STATUSES.has(rec.status as TaskStatus)
      ? (rec.status as TaskStatus)
      : undefined
  const priority =
    typeof rec.priority === "string" && VALID_TASK_PRIORITIES.has(rec.priority as TaskPriority)
      ? (rec.priority as TaskPriority)
      : undefined

  const normalizedDue = normalizeDateStorageString(rec.dueAt)
  const dueHasTime =
    normalizedDue !== null
      ? typeof rec.dueHasTime === "boolean"
        ? rec.dueHasTime
        : normalizedDue.hasTime
      : undefined

  const normalizedScheduled = normalizeDateStorageString(rec.scheduledAt)

  let completedAt: string | undefined
  if (status === "done" || status === "cancelled") {
    const parsedCompleted = normalizeDateStorageString(rec.completedAt)
    completedAt = parsedCompleted?.value ?? new Date().toISOString()
  }

  const enabled = Boolean(rec.enabled || status || priority || normalizedDue || normalizedScheduled)

  if (!enabled) return undefined

  const out: MemoTaskMeta = { enabled: true }
  if (status) out.status = status
  if (normalizedDue) {
    out.dueAt = normalizedDue.value
    out.dueHasTime = dueHasTime
  }
  if (normalizedScheduled) {
    out.scheduledAt = normalizedScheduled.value
  }
  if (priority) out.priority = priority
  if (completedAt) out.completedAt = completedAt
  return out
}

/** Normalize raw geo metadata object; returns undefined if empty. */
export function sanitizeGeoMetadata(raw: unknown): MemoGeoMeta | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const rec = raw as Record<string, unknown>

  const lat = parseFiniteCoord(rec.lat, -90, 90)
  const lng = parseFiniteCoord(rec.lng, -180, 180)
  const label = typeof rec.label === "string" && rec.label.trim() ? rec.label.trim() : undefined
  const address =
    typeof rec.address === "string" && rec.address.trim() ? rec.address.trim() : undefined
  const mapUrl = sanitizeHttpUrl(rec.mapUrl)
  const accuracyMeters =
    typeof rec.accuracyMeters === "number" &&
    Number.isFinite(rec.accuracyMeters) &&
    rec.accuracyMeters >= 0
      ? Math.round(rec.accuracyMeters)
      : undefined

  if (lat === undefined && lng === undefined && !label && !address && !mapUrl) {
    return undefined
  }

  const out: MemoGeoMeta = {}
  if (lat !== undefined && lng !== undefined) {
    out.lat = lat
    out.lng = lng
  }
  if (label) out.label = label
  if (address) out.address = address
  if (mapUrl) out.mapUrl = mapUrl
  if (accuracyMeters !== undefined) out.accuracyMeters = accuracyMeters
  return out
}

/** Normalize arbitrary extensible custom properties; returns undefined if empty. */
export function sanitizeCustomMetadata(raw: unknown): MemoCustomMeta | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const entries = Object.entries(raw as Record<string, unknown>)
  const out: MemoCustomMeta = {}

  for (const [rawKey, rawVal] of entries) {
    const key = rawKey.trim()
    if (!key) continue
    if (rawVal === null || typeof rawVal === "boolean") {
      out[key] = rawVal
    } else if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
      out[key] = rawVal
    } else if (typeof rawVal === "string") {
      const trimmed = rawVal.trim()
      if (trimmed !== "") {
        out[key] = trimmed
      }
    }
  }

  return Object.keys(out).length > 0 ? out : undefined
}

/**
 * Merge incoming structured metadata updates into existing memo metadata.
 * Explicit `null` or `undefined` keys inside `incoming` remove `task`/`geo`/`custom` cleanly
 * while preserving omitted keys (so partial updates like `toggleMemoTask` do not wipe metadata).
 */
export function mergeIncomingMemoMetadata(
  existingRaw: unknown,
  incomingRaw: unknown,
): MemoStructuredMetadata {
  const existing =
    existingRaw && typeof existingRaw === "object" && !Array.isArray(existingRaw)
      ? ({ ...(existingRaw as Record<string, unknown>) } as MemoStructuredMetadata)
      : {}

  if (!incomingRaw || typeof incomingRaw !== "object" || Array.isArray(incomingRaw)) {
    return existing
  }

  const incoming = incomingRaw as Record<string, unknown>
  const merged: MemoStructuredMetadata = { ...existing, ...incoming }

  if ("task" in incoming) {
    const cleanTask = sanitizeTaskMetadata(incoming.task)
    if (cleanTask) {
      merged.task = cleanTask
    } else {
      delete merged.task
    }
  }

  if ("geo" in incoming) {
    const cleanGeo = sanitizeGeoMetadata(incoming.geo)
    if (cleanGeo) {
      merged.geo = cleanGeo
    } else {
      delete merged.geo
    }
  }

  if ("custom" in incoming) {
    const cleanCustom = sanitizeCustomMetadata(incoming.custom)
    if (cleanCustom) {
      merged.custom = cleanCustom
    } else {
      delete merged.custom
    }
  }

  if ("customTypes" in incoming) {
    const types = sanitizeCustomTypeMap(incoming.customTypes)
    if (types) merged.customTypes = types
    else delete merged.customTypes
  }
  if ("customRoles" in incoming) {
    const roles = sanitizeCustomRoleMap(incoming.customRoles)
    if (roles) merged.customRoles = roles
    else delete merged.customRoles
  }
  if ("customOptions" in incoming) {
    const options = sanitizeCustomOptionsMap(incoming.customOptions)
    if (options) merged.customOptions = options
    else delete merged.customOptions
  }

  return merged
}

const CUSTOM_PROPERTY_TYPE_SET = new Set<CustomPropertyType>([
  "text",
  "number",
  "boolean",
  "date",
  "select",
  "currency",
  "url",
])

export function sanitizeCustomTypeMap(
  raw: unknown,
): Record<string, CustomPropertyType> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const out: Record<string, CustomPropertyType> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "string" && CUSTOM_PROPERTY_TYPE_SET.has(value as CustomPropertyType)) {
      out[key] = value as CustomPropertyType
    }
  }
  return Object.keys(out).length > 0 ? out : undefined
}

export function sanitizeCustomRoleMap(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const allowed = new Set(["status", "money", "lifecycle", "identity"])
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "string" && allowed.has(value)) out[key] = value
  }
  return Object.keys(out).length > 0 ? out : undefined
}

export function sanitizeCustomOptionsMap(raw: unknown): Record<string, string[]> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const out: Record<string, string[]> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(value)) continue
    const options = value
      .filter((opt): opt is string => typeof opt === "string")
      .map((opt) => opt.trim())
      .filter(Boolean)
    if (options.length > 0) out[key] = Array.from(new Set(options))
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/** Create blank dialog metadata state, optionally seeded for a new task or due date. */
export function createEmptyNoteDialogMetadata(
  defaults: {
    taskEnabled?: boolean
    dueDate?: string
    taskStatus?: TaskStatus
    priority?: TaskPriority | ""
  } = {},
): NoteDialogMetadataState {
  return {
    taskEnabled: Boolean(
      defaults.taskEnabled || defaults.dueDate || defaults.taskStatus || defaults.priority,
    ),
    taskStatus: defaults.taskStatus ?? "todo",
    dueDate: defaults.dueDate ?? "",
    dueTime: "",
    scheduledDate: "",
    priority: defaults.priority ?? "",
    completedAt: null,
    geoLat: "",
    geoLng: "",
    geoLabel: "",
    geoAddress: "",
    geoMapUrl: "",
    geoAccuracyMeters: null,
    customEntries: [],
  }
}

let customEntryCounter = 0
export function createCustomPropertyEntry(
  partial: Partial<Omit<CustomPropertyEntry, "id">> = {},
): CustomPropertyEntry {
  customEntryCounter += 1
  return {
    id: `prop-${customEntryCounter}`,
    key: partial.key ?? "",
    type: partial.type ?? "text",
    value: partial.value ?? "",
    boolValue: partial.boolValue ?? true,
    options: partial.options,
  }
}

/** Split saved `memo.metadata` into separate UI controls when opening the Note Edit dialog. */
export function extractNoteDialogMetadata(
  metadataRaw: unknown,
  options: { timeZone?: string } = {},
): NoteDialogMetadataState {
  const meta =
    metadataRaw && typeof metadataRaw === "object" && !Array.isArray(metadataRaw)
      ? (metadataRaw as MemoStructuredMetadata)
      : {}
  const task = sanitizeTaskMetadata(meta.task)
  const geo = sanitizeGeoMetadata(meta.geo)
  const custom = sanitizeCustomMetadata(meta.custom)
  const customTypes = sanitizeCustomTypeMap(meta.customTypes) ?? {}
  const customOptions = sanitizeCustomOptionsMap(meta.customOptions) ?? {}

  let dueDate = ""
  let dueTime = ""
  if (task?.dueAt) {
    if (DATE_ONLY_RE.test(task.dueAt)) {
      dueDate = task.dueAt
    } else {
      dueDate = formatDateKey(task.dueAt, options.timeZone)
      if (task.dueHasTime !== false) {
        dueTime = formatTimeHm(task.dueAt, options.timeZone)
      }
    }
  }

  let scheduledDate = ""
  if (task?.scheduledAt) {
    scheduledDate = DATE_ONLY_RE.test(task.scheduledAt)
      ? task.scheduledAt
      : formatDateKey(task.scheduledAt, options.timeZone)
  }

  const customEntries: CustomPropertyEntry[] = []
  if (custom) {
    for (const [key, val] of Object.entries(custom)) {
      const storedType = customTypes[key]
      if (storedType) {
        customEntries.push(
          createCustomPropertyEntry({
            key,
            type: storedType,
            value: val === null || val === undefined ? "" : String(val),
            boolValue: typeof val === "boolean" ? val : true,
            options: customOptions[key],
          }),
        )
        continue
      }
      if (typeof val === "boolean") {
        customEntries.push(
          createCustomPropertyEntry({
            key,
            type: "boolean",
            value: String(val),
            boolValue: val,
          }),
        )
      } else if (typeof val === "number") {
        customEntries.push(
          createCustomPropertyEntry({
            key,
            type: "number",
            value: String(val),
          }),
        )
      } else if (typeof val === "string" && DATE_ONLY_RE.test(val)) {
        customEntries.push(
          createCustomPropertyEntry({
            key,
            type: "date",
            value: val,
          }),
        )
      } else if (val !== null) {
        customEntries.push(
          createCustomPropertyEntry({
            key,
            type: "text",
            value: String(val),
          }),
        )
      } else {
        customEntries.push(
          createCustomPropertyEntry({
            key,
            type: "text",
            value: "",
          }),
        )
      }
    }
  }

  return {
    taskEnabled: Boolean(task),
    taskStatus: task?.status ?? "todo",
    dueDate,
    dueTime,
    scheduledDate,
    priority: task?.priority ?? "",
    completedAt: task?.completedAt ?? null,
    geoLat: geo?.lat !== undefined ? String(geo.lat) : "",
    geoLng: geo?.lng !== undefined ? String(geo.lng) : "",
    geoLabel: geo?.label ?? "",
    geoAddress: geo?.address ?? "",
    geoMapUrl: geo?.mapUrl ?? "",
    geoAccuracyMeters: geo?.accuracyMeters ?? null,
    customEntries,
  }
}

/** Merge split dialog UI controls back into a unified `MemoStructuredMetadata` object on save. */
export function mergeNoteDialogMetadata(
  existingMetadataRaw: unknown,
  form: NoteDialogMetadataState,
  options: { now?: Date; timeZoneOffset?: string } = {},
): MemoStructuredMetadata {
  const base =
    existingMetadataRaw &&
    typeof existingMetadataRaw === "object" &&
    !Array.isArray(existingMetadataRaw)
      ? ({ ...(existingMetadataRaw as Record<string, unknown>) } as MemoStructuredMetadata)
      : {}

  const now = options.now ?? new Date()
  const dueCombined = form.dueDate
    ? combineDateAndTimeInput(form.dueDate, form.dueTime, options.timeZoneOffset)
    : null
  const scheduledCombined = form.scheduledDate
    ? combineDateAndTimeInput(form.scheduledDate, "", options.timeZoneOffset)
    : null

  const hasTaskData = form.taskEnabled

  if (hasTaskData) {
    const nextTask: MemoTaskMeta = {
      enabled: true,
      status: form.taskStatus,
    }
    if (dueCombined) {
      nextTask.dueAt = dueCombined.isoOrDate
      nextTask.dueHasTime = dueCombined.hasTime
    }
    if (scheduledCombined) {
      nextTask.scheduledAt = scheduledCombined.isoOrDate
    }
    if (form.priority) {
      nextTask.priority = form.priority
    }
    if (form.taskStatus === "done" || form.taskStatus === "cancelled") {
      nextTask.completedAt = form.completedAt ?? now.toISOString()
    }
    base.task = nextTask
  } else {
    delete base.task
  }

  const lat = parseFiniteCoord(form.geoLat, -90, 90)
  const lng = parseFiniteCoord(form.geoLng, -180, 180)
  const geo = sanitizeGeoMetadata({
    lat,
    lng,
    label: form.geoLabel,
    address: form.geoAddress,
    mapUrl: form.geoMapUrl,
    accuracyMeters: form.geoAccuracyMeters ?? undefined,
  })
  if (geo) {
    base.geo = geo
  } else {
    delete base.geo
  }

  const customObj: MemoCustomMeta = {}
  const customTypes: Record<string, CustomPropertyType> = {
    ...(sanitizeCustomTypeMap(base.customTypes) ?? {}),
  }
  const customOptions: Record<string, string[]> = {
    ...(sanitizeCustomOptionsMap(base.customOptions) ?? {}),
  }
  for (const entry of form.customEntries) {
    const key = entry.key.trim()
    if (!key) continue
    customTypes[key] = entry.type
    if (entry.options && entry.options.length > 0) customOptions[key] = entry.options
    if (entry.type === "boolean") {
      customObj[key] = entry.boolValue
    } else if (entry.type === "number" || entry.type === "currency") {
      const n = Number(entry.value.trim())
      if (entry.value.trim() && Number.isFinite(n)) {
        customObj[key] = n
      } else {
        customObj[key] = null
      }
    } else {
      const val = entry.value.trim()
      customObj[key] = val || null
    }
  }
  if (Object.keys(customObj).length > 0) {
    base.custom = customObj
    base.customTypes = customTypes
    if (Object.keys(customOptions).length > 0) base.customOptions = customOptions
    else delete base.customOptions
  } else {
    delete base.custom
    delete base.customTypes
    delete base.customOptions
  }

  return base
}

/**
 * Convert a full dialog `MemoStructuredMetadata` object into an explicit PATCH/POST payload
 * so cleared `task`, `geo`, or `custom` blocks transmit `null` over JSON and are removed server-side.
 */
export function toMemoMetadataPatch(meta: MemoStructuredMetadata): Record<string, unknown> {
  return {
    ...meta,
    task: meta.task ?? null,
    geo: meta.geo ?? null,
    custom: meta.custom ?? null,
    customTypes: meta.customTypes ?? null,
    customRoles: meta.customRoles ?? null,
    customOptions: meta.customOptions ?? null,
  }
}

/** Stable serialization for dirty-checking dialog metadata changes. */
export function serializeDialogMetadataState(form: NoteDialogMetadataState): string {
  return JSON.stringify({
    taskEnabled: form.taskEnabled,
    taskStatus: form.taskStatus,
    dueDate: form.dueDate.trim(),
    dueTime: form.dueTime.trim(),
    scheduledDate: form.scheduledDate.trim(),
    priority: form.priority,
    geoLat: form.geoLat.trim(),
    geoLng: form.geoLng.trim(),
    geoLabel: form.geoLabel.trim(),
    geoAddress: form.geoAddress.trim(),
    geoMapUrl: form.geoMapUrl.trim(),
    customEntries: form.customEntries
      .map((e) => ({
        key: e.key.trim(),
        type: e.type,
        value: e.type === "boolean" ? String(e.boolValue) : e.value.trim(),
      }))
      .filter((e) => e.key.length > 0 || e.value.length > 0),
  })
}

export function hasExplicitTaskMetadata(metadataRaw: unknown): boolean {
  return sanitizeTaskMetadata((metadataRaw as MemoStructuredMetadata | null)?.task) !== undefined
}

/** Return true if a memo is either a checklist note (`- [ ]`) or carries explicit task metadata. */
export function isTaskMemo(memo: { content: string; metadata?: unknown }): boolean {
  return hasTaskChecklist(memo.content) || hasExplicitTaskMetadata(memo.metadata)
}

/** Resolve full task status, checklist progress, and agenda bucket for a memo. */
export function resolveMemoTaskSummary(
  memo: { content: string; metadata?: unknown },
  options: { now?: Date; timeZone?: string } = {},
): MemoTaskSummary {
  const now = options.now ?? new Date()
  const timeZone = options.timeZone
  const todayKey = formatDateKey(now, timeZone)
  const weekEndKey = addDaysToDateKey(todayKey, 6)
  const currentMonthPrefix = todayKey.slice(0, 7)

  const checklist = extractMemoTasks(memo.content)
  const checklistTotal = checklist.length
  const checklistCompleted = checklist.filter((t) => t.completed).length
  const checklistPending = checklistTotal - checklistCompleted

  const rawMeta =
    memo.metadata && typeof memo.metadata === "object" && !Array.isArray(memo.metadata)
      ? (memo.metadata as MemoStructuredMetadata)
      : {}
  const taskMeta = sanitizeTaskMetadata(rawMeta.task)
  const hasExplicitTask = Boolean(taskMeta)
  const isTask = checklistTotal > 0 || hasExplicitTask

  let status: TaskStatus
  if (taskMeta?.status) {
    status = taskMeta.status
  } else if (checklistTotal > 0 && checklistPending === 0) {
    status = "done"
  } else {
    status = "todo"
  }

  const isCompleted = status === "done" || status === "cancelled"
  const dueAt = taskMeta?.dueAt ?? null
  const dueHasTime = Boolean(taskMeta?.dueHasTime && dueAt && !DATE_ONLY_RE.test(dueAt))
  const dueDateKey = dueAt ? formatDateKey(dueAt, timeZone) : null
  const dueTimeLabel = dueAt && dueHasTime ? formatTimeHm(dueAt, timeZone) : null
  const scheduledAt = taskMeta?.scheduledAt ?? null
  const scheduledDateKey = scheduledAt ? formatDateKey(scheduledAt, timeZone) : null
  const targetDateKey = dueDateKey ?? scheduledDateKey

  let isOverdue = false
  if (!isCompleted && dueAt && dueDateKey) {
    if (dueHasTime) {
      const dueMs = new Date(dueAt).getTime()
      isOverdue = Number.isFinite(dueMs) && dueMs < now.getTime()
    } else {
      isOverdue = dueDateKey < todayKey
    }
  } else if (!isCompleted && targetDateKey && targetDateKey < todayKey) {
    isOverdue = true
  }

  let bucket: TaskAgendaBucket
  if (isCompleted) {
    bucket = "completed"
  } else if (isOverdue) {
    bucket = "overdue"
  } else if (!targetDateKey) {
    bucket = "unscheduled"
  } else if (targetDateKey === todayKey) {
    bucket = "today"
  } else if (targetDateKey <= weekEndKey) {
    bucket = "week"
  } else if (targetDateKey.startsWith(currentMonthPrefix)) {
    bucket = "month"
  } else {
    bucket = "upcoming"
  }

  return {
    isTask,
    hasExplicitTaskMeta: hasExplicitTask,
    status,
    isCompleted,
    priority: taskMeta?.priority ?? null,
    dueAt,
    dueDateKey,
    dueTimeLabel,
    dueHasTime,
    scheduledAt,
    scheduledDateKey,
    targetDateKey,
    completedAt: taskMeta?.completedAt ?? null,
    bucket,
    isOverdue,
    checklist,
    checklistTotal,
    checklistCompleted,
    checklistPending,
  }
}

/** Check whether a task summary matches a selected Tasks workspace scope tab. */
export function matchesTaskScope(
  summary: MemoTaskSummary,
  scope: TaskScope,
  options: { now?: Date; timeZone?: string; monthKey?: string } = {},
): boolean {
  if (!summary.isTask) return false
  if (scope === "all") return true
  if (scope === "completed") return summary.isCompleted
  if (summary.isCompleted) return false

  if (scope === "agenda") return true
  if (scope === "today") {
    return summary.bucket === "overdue" || summary.bucket === "today"
  }
  if (scope === "week") {
    return summary.bucket === "overdue" || summary.bucket === "today" || summary.bucket === "week"
  }
  if (scope === "month") {
    const todayKey = formatDateKey(options.now ?? new Date(), options.timeZone)
    const activeMonth = options.monthKey ?? todayKey.slice(0, 7)
    if (!summary.targetDateKey) return false
    return summary.targetDateKey.startsWith(activeMonth) || summary.bucket === "overdue"
  }
  return true
}

/** Sort tasks canonically for agenda/execution views: overdue/earliest due first, then higher priority, then pinned/newest. */
export function compareTaskMemos<
  T extends {
    id: string
    content: string
    isPinned: boolean
    metadata?: unknown
    createdAt: Date | string
  },
>(
  a: T,
  b: T,
  options: { now?: Date; timeZone?: string; mode?: "agenda" | "completed" | "priority" } = {},
): number {
  const sumA = resolveMemoTaskSummary(a, options)
  const sumB = resolveMemoTaskSummary(b, options)

  if (options.mode === "completed") {
    const compA = sumA.completedAt
      ? new Date(sumA.completedAt).getTime()
      : new Date(a.createdAt).getTime()
    const compB = sumB.completedAt
      ? new Date(sumB.completedAt).getTime()
      : new Date(b.createdAt).getTime()
    const diff = (Number.isFinite(compB) ? compB : 0) - (Number.isFinite(compA) ? compA : 0)
    if (diff !== 0) return diff
    return a.id.localeCompare(b.id)
  }

  if (options.mode === "priority") {
    const prioDiff =
      (sumB.priority ? PRIORITY_ORDER[sumB.priority] : 0) -
      (sumA.priority ? PRIORITY_ORDER[sumA.priority] : 0)
    if (prioDiff !== 0) return prioDiff
  }

  // Put active before completed
  if (sumA.isCompleted !== sumB.isCompleted) {
    return sumA.isCompleted ? 1 : -1
  }

  // Both have target dates -> earliest due/scheduled date first
  if (sumA.targetDateKey && sumB.targetDateKey) {
    if (sumA.targetDateKey !== sumB.targetDateKey) {
      return sumA.targetDateKey.localeCompare(sumB.targetDateKey)
    }
    if (sumA.dueAt && sumB.dueAt && sumA.dueAt !== sumB.dueAt) {
      return sumA.dueAt.localeCompare(sumB.dueAt)
    }
  } else if (sumA.targetDateKey || sumB.targetDateKey) {
    return sumA.targetDateKey ? -1 : 1
  }

  // Tie-break by priority descending, then pinned, then newest createdAt
  const prioDiff =
    (sumB.priority ? PRIORITY_ORDER[sumB.priority] : 0) -
    (sumA.priority ? PRIORITY_ORDER[sumA.priority] : 0)
  if (prioDiff !== 0) return prioDiff

  const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned))
  if (pinDiff !== 0) return pinDiff

  const timeA = new Date(a.createdAt).getTime()
  const timeB = new Date(b.createdAt).getTime()
  const timeDiff = (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA)
  if (timeDiff !== 0) return timeDiff

  return a.id.localeCompare(b.id)
}

/** Return formatted short badge label for a due date relative to today. */
export function formatDueBadgeLabel(
  summary: MemoTaskSummary,
  options: { now?: Date; timeZone?: string } = {},
): string {
  const key = summary.dueDateKey ?? summary.scheduledDateKey
  if (!key) return ""
  const todayKey = formatDateKey(options.now ?? new Date(), options.timeZone)
  const tomorrowKey = addDaysToDateKey(todayKey, 1)
  const yesterdayKey = addDaysToDateKey(todayKey, -1)

  let dayPart: string
  if (key === todayKey) {
    dayPart = "Today"
  } else if (key === tomorrowKey) {
    dayPart = "Tomorrow"
  } else if (key === yesterdayKey) {
    dayPart = "Yesterday"
  } else {
    const [y, m, d] = key.split("-").map(Number)
    const todayYear = Number(todayKey.slice(0, 4))
    dayPart = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
      timeZone: "UTC",
      month: "short",
      day: "numeric",
      ...(y !== todayYear ? { year: "numeric" } : {}),
    })
  }

  return summary.dueTimeLabel ? `${dayPart} · ${summary.dueTimeLabel}` : dayPart
}

/** Extract clean display-friendly custom metadata entries from memo metadata. */
export function getCustomMetadataEntries(
  metadataRaw: unknown,
): Array<{ key: string; value: CustomMetaScalar }> {
  const custom = sanitizeCustomMetadata((metadataRaw as MemoStructuredMetadata | null)?.custom)
  if (!custom) return []
  return Object.entries(custom).map(([key, value]) => ({ key, value }))
}

/** Build YAML frontmatter metadata object from a memo for Markdown export (`?format=md`). */
export function buildMemoExportFrontmatter(
  memo: {
    id: string
    visibility: string
    space: string | null
    isPinned: boolean
    metadata: unknown
    createdAt: Date | string
    updatedAt: Date | string
  },
  title: string,
  noteUrl: string,
): Record<string, unknown> {
  const meta =
    memo.metadata && typeof memo.metadata === "object" && !Array.isArray(memo.metadata)
      ? (memo.metadata as MemoStructuredMetadata)
      : {}
  const tags = Array.isArray(meta.tags) ? meta.tags : []
  const task = sanitizeTaskMetadata(meta.task)
  const geo = sanitizeGeoMetadata(meta.geo)
  const custom = sanitizeCustomMetadata(meta.custom)

  return {
    id: memo.id,
    title,
    type: "note",
    visibility: memo.visibility,
    space: memo.space,
    isPinned: memo.isPinned,
    tags,
    ...(task ? { task } : {}),
    ...(geo ? { geo } : {}),
    ...(custom ? { custom } : {}),
    url: noteUrl,
    createdAt: new Date(memo.createdAt).toISOString(),
    updatedAt: new Date(memo.updatedAt).toISOString(),
  }
}
