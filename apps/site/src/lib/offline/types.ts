/**
 * Shared shapes of the offline copy of /notes and its queue of unsent writes.
 * Pure: imported by the server, the page and the service worker.
 */

import type { CaptureStatus } from "../capture/status"
import type { HabitSummary } from "../habits/habits"
import type { InboxItemDto, InboxListing } from "../inbox/service"
import type { MemosStats } from "../models/memos"
import type { MemoStructuredMetadata } from "../notes/metadata"
import type { StoredBrief } from "../proactive/types"
import type { PersonSummaryDto, ScheduleItemDto } from "../relationships/peopleHelpers"
import type { ExternalEventsResponse } from "../sync/model"

export const IDEMPOTENCY_HEADER = "Idempotency-Key"
export const OFFLINE_SNAPSHOT_URL = "/api/notes/offline/snapshot"
/** Bump when the shape changes: an older copy is dropped, not migrated. */
export const SNAPSHOT_VERSION = 1

/** Limits of the copy kept on the device. */
export const OFFLINE_LIMITS = {
  recentNotes: 200,
  openTasks: 200,
  inboxItems: 50,
  scheduleDays: 30,
  externalEvents: 300,
  /** Notes stop being added once their JSON passes this size. */
  notesBytes: 3_000_000,
  outboxItems: 200,
  outboxBodyBytes: 64 * 1024,
} as const

/** A note as the API returns it (dates are ISO strings after JSON). */
export interface OfflineMemo {
  id: string
  content: string
  visibility: "private" | "protected" | "public"
  maturity: string
  passwordHash: null
  isPinned: boolean
  isArchived: boolean
  space: string | null
  streamScope: "main" | "contact"
  metadata: MemoStructuredMetadata | null
  createdAt: string
  updatedAt: string
  deletedAt: null
}

export interface OfflineSnapshot {
  version: typeof SNAPSHOT_VERSION
  /** When the server built it (ISO). */
  asOf: string
  todayKey: string
  notes: OfflineMemo[]
  stats: MemosStats
  /** Spaces notes may be written to offline. Locked Spaces are not even named. */
  spaces: string[]
  /** Names and birthdays only. */
  people: PersonSummaryDto[]
  scheduleItems: ScheduleItemDto[]
  external: Pick<ExternalEventsResponse, "enabled" | "calendars" | "occurrences">
  habitsEnabled: boolean
  habits: HabitSummary[]
  inbox: (InboxListing & { items: InboxItemDto[]; status: CaptureStatus }) | null
  brief: Pick<StoredBrief, "periodKey" | "data" | "summary" | "updatedAt"> | null
}

export type SnapshotResponse =
  | { ok: true; enabled: true; snapshot: OfflineSnapshot }
  | { ok: true; enabled: false }

export const OUTBOX_KINDS = [
  "note.create",
  "inbox.create",
  "task.toggle",
  "task.status",
  "habit.checkin",
] as const
export type OutboxKind = (typeof OUTBOX_KINDS)[number]

export interface OutboxItem {
  /** Also the `Idempotency-Key`, and for a new note its id. */
  id: string
  /** Assigned by the store; writes are sent in this order. */
  seq: number
  kind: OutboxKind
  url: string
  method: "POST" | "PATCH" | "PUT"
  body: Record<string, unknown>
  /** One line for the list of waiting changes. */
  label: string
  createdAt: number
  attempts: number
  nextAttemptAt: number
  state: "waiting" | "failed"
  /** Why the server refused it (its own message), when it did. */
  error: string
}

export type NewOutboxItem = Omit<OutboxItem, "seq">

export interface TaskStatusPatch {
  status: "todo" | "done"
  completedAt: string | null
}

/** Only `status` (todo/done) and `completedAt`; anything else is an edit, not a tick. */
export function cleanTaskStatusPatch(raw: unknown): TaskStatusPatch | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  if (Object.keys(record).some((key) => key !== "status" && key !== "completedAt")) return null
  if (record.status !== "todo" && record.status !== "done") return null
  if (record.status === "todo") return { status: "todo", completedAt: null }
  const at = typeof record.completedAt === "string" ? Date.parse(record.completedAt) : Number.NaN
  return {
    status: "done",
    completedAt: new Date(Number.isFinite(at) ? at : Date.now()).toISOString(),
  }
}

/** The moment an offline note was written: accepted within the last 90 days, never in the future. */
export function parseWrittenAt(raw: unknown, now: number = Date.now()): Date | undefined {
  if (typeof raw !== "string") return undefined
  const at = Date.parse(raw)
  if (!Number.isFinite(at) || at < now - 90 * 86_400_000) return undefined
  return new Date(Math.min(at, now))
}
