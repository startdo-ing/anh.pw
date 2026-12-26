/**
 * Calendar subscriptions: the owner's private ICS addresses and the events read
 * from them. Server only.
 *
 * The address is a secret. It is read here to fetch the calendar and nowhere
 * else: the DTO carries the host and a masked tail, and errors are stored as
 * reason codes, never as messages that could quote it.
 */
import { db } from "@anh-pw/db"
import { calendarSubscriptions, externalEvents } from "@anh-pw/db/schema"
import { and, asc, count, eq, lt, sql } from "drizzle-orm"
import { createTranslator } from "../i18n"
import { DEFAULT_NOTES_TIMEZONE } from "../notes/metadata"
import { getNotesSettingsOrDefaults } from "../notes/settings"
import type { NotesSettings } from "../notes/settings/schema"
import { notify } from "../notify"
import { fetchIcs, IcsFetchError, type IcsFetchOptions, normalizeSubscriptionUrl } from "./fetchIcs"
import { IcsParseError, parseIcs } from "./ics/parse"
import { DAY_MS, toInstant } from "./ics/time"
import type { IcsEvent } from "./ics/types"
import {
  SUBSCRIPTION_MAX_COUNT,
  type SubscriptionDto,
  type SubscriptionErrorCode,
  sanitizeRefreshMinutes,
  sanitizeSubscriptionColor,
  sanitizeSubscriptionName,
} from "./model"

type SubscriptionRow = typeof calendarSubscriptions.$inferSelect

/** Failures in a row before the owner is told. */
export const SUBSCRIPTION_FAILURE_NOTIFY_AT = 5
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const UPSERT_CHUNK = 400

const ERROR_CODES = new Set<SubscriptionErrorCode>([
  "invalid_url",
  "unsafe_url",
  "http",
  "timeout",
  "too_large",
  "redirects",
  "network",
  "not_calendar",
  "empty",
  "failed",
])

export class SubscriptionError extends Error {
  readonly code: "invalid" | "limit" | "not_found"
  constructor(code: "invalid" | "limit" | "not_found", message: string) {
    super(message)
    this.name = "SubscriptionError"
    this.code = code
  }
}

/** "http:404" → code and status. */
function splitStoredError(raw: string | null): {
  code: SubscriptionErrorCode | null
  status: number | null
} {
  if (!raw) return { code: null, status: null }
  const [code, status] = raw.split(":")
  return {
    code: ERROR_CODES.has(code as SubscriptionErrorCode)
      ? (code as SubscriptionErrorCode)
      : "failed",
    status: status && /^\d{3}$/.test(status) ? Number(status) : null,
  }
}

function toDto(row: SubscriptionRow): SubscriptionDto {
  const error = row.lastStatus === "error" ? splitStoredError(row.lastError) : null
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    host: row.urlHost,
    hint: row.urlHint,
    enabled: row.enabled,
    showInCalendar: row.showInCalendar,
    refreshMinutes: row.refreshMinutes,
    lastAttemptAt: row.lastAttemptAt ? row.lastAttemptAt.toISOString() : null,
    lastSuccessAt: row.lastSuccessAt ? row.lastSuccessAt.toISOString() : null,
    lastStatus: row.lastStatus ?? null,
    lastErrorCode: error?.code ?? null,
    lastErrorStatus: error?.status ?? null,
    eventCount: row.eventCount,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function listSubscriptions(): Promise<SubscriptionDto[]> {
  const rows = await db
    .select()
    .from(calendarSubscriptions)
    .orderBy(asc(calendarSubscriptions.createdAt))
  return rows.map(toDto)
}

async function getRow(id: string): Promise<SubscriptionRow | null> {
  if (!UUID_RE.test(id)) return null
  const rows = await db
    .select()
    .from(calendarSubscriptions)
    .where(eq(calendarSubscriptions.id, id))
    .limit(1)
  return rows[0] ?? null
}

export async function getSubscription(id: string): Promise<SubscriptionDto | null> {
  const row = await getRow(id)
  return row ? toDto(row) : null
}

export interface CreateSubscriptionInput {
  name: unknown
  url: unknown
  color?: unknown
  refreshMinutes?: unknown
}

/** Saves a subscription. Does not fetch; call `refreshSubscription` next. */
export async function createSubscription(input: CreateSubscriptionInput): Promise<SubscriptionDto> {
  const name = sanitizeSubscriptionName(input.name)
  if (!name) throw new SubscriptionError("invalid", "Give the calendar a name.")
  let url: URL
  try {
    url = normalizeSubscriptionUrl(typeof input.url === "string" ? input.url : "")
  } catch (error) {
    throw new SubscriptionError(
      "invalid",
      error instanceof Error ? error.message : "That is not a valid address.",
    )
  }
  const [{ total } = { total: 0 }] = await db.select({ total: count() }).from(calendarSubscriptions)
  if (total >= SUBSCRIPTION_MAX_COUNT) {
    throw new SubscriptionError(
      "limit",
      `You can subscribe to at most ${SUBSCRIPTION_MAX_COUNT} calendars. Remove one first.`,
    )
  }
  const address = url.toString()
  const [row] = await db
    .insert(calendarSubscriptions)
    .values({
      name,
      color: sanitizeSubscriptionColor(input.color, total % 7),
      url: address,
      urlHost: url.host.slice(0, 120),
      urlHint: address.slice(-4),
      refreshMinutes: sanitizeRefreshMinutes(input.refreshMinutes),
    })
    .returning()
  if (!row) throw new Error("The subscription could not be saved.")
  return toDto(row)
}

export interface UpdateSubscriptionInput {
  name?: unknown
  color?: unknown
  enabled?: unknown
  showInCalendar?: unknown
  refreshMinutes?: unknown
}

/** Changes everything but the address (a new address is a new subscription). */
export async function updateSubscription(
  id: string,
  input: UpdateSubscriptionInput,
): Promise<SubscriptionDto | null> {
  const row = await getRow(id)
  if (!row) return null
  const patch: Partial<typeof calendarSubscriptions.$inferInsert> = {}
  if (input.name !== undefined) {
    const name = sanitizeSubscriptionName(input.name)
    if (!name) throw new SubscriptionError("invalid", "Give the calendar a name.")
    patch.name = name
  }
  if (input.color !== undefined) patch.color = sanitizeSubscriptionColor(input.color, row.color)
  if (typeof input.enabled === "boolean") patch.enabled = input.enabled
  if (typeof input.showInCalendar === "boolean") patch.showInCalendar = input.showInCalendar
  if (input.refreshMinutes !== undefined) {
    patch.refreshMinutes = sanitizeRefreshMinutes(input.refreshMinutes, row.refreshMinutes)
  }
  if (Object.keys(patch).length === 0) return toDto(row)
  const [updated] = await db
    .update(calendarSubscriptions)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(calendarSubscriptions.id, id))
    .returning()
  return updated ? toDto(updated) : null
}

/** Removes the subscription and, through the foreign key, every event read from it. */
export async function deleteSubscription(id: string): Promise<boolean> {
  if (!UUID_RE.test(id)) return false
  const removed = await db
    .delete(calendarSubscriptions)
    .where(eq(calendarSubscriptions.id, id))
    .returning({ id: calendarSubscriptions.id })
  return removed.length > 0
}

// ─── Refresh ──────────────────────────────────────────────────────────────────

/** How one instance is named in the identity key: the day, or the instant. */
function recurrenceKeyOf(event: IcsEvent, zone: string): string {
  const id = event.recurrenceId
  if (!id) return ""
  if (id.kind === "date" || event.allDay) return `d${Math.floor(id.wall / DAY_MS)}`
  return `t${toInstant(id, zone)}`
}

/** The span a stored event can touch, for the window query. */
function spanOf(event: IcsEvent, zone: string): { firstStart: Date; lastEnd: Date | null } {
  const start = toInstant(event.start, zone)
  let latest = start + event.durationMs
  for (const extra of event.rdates) {
    latest = Math.max(latest, toInstant(extra, zone) + event.durationMs)
  }
  if (!event.rule) return { firstStart: new Date(start), lastEnd: new Date(latest) }
  if (event.rule.until) {
    // A day of slack covers UNTIL written as a date or on another clock.
    const until = toInstant(event.rule.until, zone) + event.durationMs + DAY_MS
    return { firstStart: new Date(start), lastEnd: new Date(Math.max(latest, until)) }
  }
  return { firstStart: new Date(start), lastEnd: null }
}

function toRows(subscriptionId: string, events: readonly IcsEvent[], seenAt: Date, zone: string) {
  // One statement may not touch the same identity twice: the last one read wins.
  const byIdentity = new Map<string, IcsEvent>()
  for (const event of events) {
    byIdentity.set(`${event.uid}\u0000${recurrenceKeyOf(event, zone)}`, event)
  }
  return [...byIdentity.values()].map((event) => ({
    subscriptionId,
    uid: event.uid,
    recurrenceKey: recurrenceKeyOf(event, zone),
    status: event.status,
    isAllDay: event.allDay,
    isRecurring: Boolean(event.rule) || event.rdates.length > 0,
    ...spanOf(event, zone),
    summary: event.summary,
    data: event as unknown as Record<string, unknown>,
    seenAt,
    updatedAt: seenAt,
  }))
}

export type RefreshOutcome =
  | { ok: true; status: "ok"; events: number; removed: number; truncated: boolean }
  | { ok: true; status: "not_modified" }
  | { ok: false; code: SubscriptionErrorCode; httpStatus: number | null }
  | { ok: false; code: "not_found"; httpStatus: null }

export interface RefreshOptions extends Pick<IcsFetchOptions, "fetchImpl" | "assertSafe"> {
  now?: Date
  /** Ignore the stored validators and download the whole file again. */
  force?: boolean
  settings?: NotesSettings
  zone?: string
}

function describeFailure(error: unknown): {
  code: SubscriptionErrorCode
  httpStatus: number | null
} {
  if (error instanceof IcsFetchError) return { code: error.code, httpStatus: error.httpStatus }
  if (error instanceof IcsParseError) return { code: error.code, httpStatus: null }
  return { code: "failed", httpStatus: null }
}

/**
 * Downloads one subscription and makes its stored events match the file:
 * new and changed events are upserted, events the file no longer has go away.
 * Never throws.
 */
export async function refreshSubscription(
  id: string,
  options: RefreshOptions = {},
): Promise<RefreshOutcome> {
  const row = await getRow(id)
  if (!row) return { ok: false, code: "not_found", httpStatus: null }
  const now = options.now ?? new Date()
  const zone = options.zone ?? DEFAULT_NOTES_TIMEZONE

  try {
    const fetched = await fetchIcs(row.url, {
      etag: options.force ? null : row.etag,
      lastModified: options.force ? null : row.lastModified,
      fetchImpl: options.fetchImpl,
      assertSafe: options.assertSafe,
    })

    if (fetched.status === "not_modified") {
      await db
        .update(calendarSubscriptions)
        .set({
          lastAttemptAt: now,
          lastSuccessAt: now,
          lastStatus: "not_modified",
          lastError: null,
          failureCount: 0,
          updatedAt: now,
        })
        .where(eq(calendarSubscriptions.id, id))
      return { ok: true, status: "not_modified" }
    }

    const calendar = parseIcs(fetched.text, { defaultZone: zone })
    const rows = toRows(id, calendar.events, now, zone)
    const visible = calendar.events.filter(
      (event) => !event.recurrenceId && event.status !== "cancelled",
    ).length

    const removed = await db.transaction(async (tx) => {
      for (let index = 0; index < rows.length; index += UPSERT_CHUNK) {
        await tx
          .insert(externalEvents)
          .values(rows.slice(index, index + UPSERT_CHUNK))
          .onConflictDoUpdate({
            target: [
              externalEvents.subscriptionId,
              externalEvents.uid,
              externalEvents.recurrenceKey,
            ],
            set: {
              status: sql`excluded.status`,
              isAllDay: sql`excluded.is_all_day`,
              isRecurring: sql`excluded.is_recurring`,
              firstStart: sql`excluded.first_start`,
              lastEnd: sql`excluded.last_end`,
              summary: sql`excluded.summary`,
              data: sql`excluded.data`,
              seenAt: sql`excluded.seen_at`,
              updatedAt: sql`excluded.updated_at`,
            },
          })
      }
      // Whatever this refresh did not see is no longer in the calendar.
      const gone = await tx
        .delete(externalEvents)
        .where(and(eq(externalEvents.subscriptionId, id), lt(externalEvents.seenAt, now)))
        .returning({ id: externalEvents.id })
      await tx
        .update(calendarSubscriptions)
        .set({
          etag: fetched.etag,
          lastModified: fetched.lastModified,
          lastAttemptAt: now,
          lastSuccessAt: now,
          lastStatus: "ok",
          lastError: null,
          eventCount: visible,
          failureCount: 0,
          updatedAt: now,
        })
        .where(eq(calendarSubscriptions.id, id))
      return gone.length
    })

    return { ok: true, status: "ok", events: visible, removed, truncated: calendar.truncated }
  } catch (error) {
    const failure = describeFailure(error)
    if (failure.code === "failed") {
      // Not a fetch or parse error: log the kind of failure, never the address.
      console.error(
        "[sync] refreshing a calendar subscription failed:",
        error instanceof Error ? error.name : "unknown error",
      )
    }
    const failureCount = row.failureCount + 1
    try {
      await db
        .update(calendarSubscriptions)
        .set({
          lastAttemptAt: now,
          lastStatus: "error",
          lastError: failure.httpStatus ? `${failure.code}:${failure.httpStatus}` : failure.code,
          failureCount,
          updatedAt: now,
        })
        .where(eq(calendarSubscriptions.id, id))
      if (failureCount === SUBSCRIPTION_FAILURE_NOTIFY_AT) {
        const settings = options.settings ?? (await getNotesSettingsOrDefaults())
        const { t } = createTranslator(settings.brief.language)
        await notify(
          {
            kind: "sync",
            title: t("sync.notify.failing.title", { name: row.name }),
            body: t("sync.notify.failing.body", { count: failureCount }),
            url: "/notes/settings?section=sync",
            dedupeKey: `sync:failing:${id}:${row.lastSuccessAt?.toISOString() ?? "never"}`,
          },
          { now, settings },
        )
      }
    } catch {
      // The failure itself is already reported to the caller.
    }
    return { ok: false, code: failure.code, httpStatus: failure.httpStatus }
  }
}

/** Minutes to wait after `failures` failed attempts in a row: the interval, doubled each time up to 8×. */
export function effectiveRefreshMinutes(refreshMinutes: number, failures: number): number {
  const factor = Math.min(8, 2 ** Math.max(0, Math.min(failures, 3)))
  return Math.min(1440, refreshMinutes * factor)
}

export function isRefreshDue(
  row: Pick<SubscriptionRow, "enabled" | "lastAttemptAt" | "refreshMinutes" | "failureCount">,
  now: Date,
): boolean {
  if (!row.enabled) return false
  if (!row.lastAttemptAt) return true
  const wait = effectiveRefreshMinutes(row.refreshMinutes, row.failureCount) * 60_000
  // Half a minute of slack, so a tick that fires a moment early still counts.
  return now.getTime() - row.lastAttemptAt.getTime() >= wait - 30_000
}

export interface RefreshDueReport {
  checked: number
  refreshed: number
  unchanged: number
  failed: number
}

/** Refreshes every subscription whose interval has passed, one after another. */
export async function refreshDueSubscriptions(
  options: RefreshOptions = {},
): Promise<RefreshDueReport> {
  const now = options.now ?? new Date()
  const rows = await db
    .select()
    .from(calendarSubscriptions)
    .orderBy(asc(calendarSubscriptions.createdAt))
  const report: RefreshDueReport = { checked: 0, refreshed: 0, unchanged: 0, failed: 0 }
  for (const row of rows) {
    if (!isRefreshDue(row, now)) continue
    report.checked += 1
    const outcome = await refreshSubscription(row.id, { ...options, now })
    if (!outcome.ok) report.failed += 1
    else if (outcome.status === "ok") report.refreshed += 1
    else report.unchanged += 1
  }
  return report
}
