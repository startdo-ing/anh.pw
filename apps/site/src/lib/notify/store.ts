/**
 * Storage for the in-app notification centre and for web push subscriptions.
 * Server only.
 */
import { db } from "@anh-pw/db"
import { type NotificationDelivery, notifications, pushSubscriptions } from "@anh-pw/db/schema"
import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm"
import { isAllowedPushEndpoint } from "./webPush"

export interface NotificationDto {
  id: string
  kind: string
  title: string
  body: string
  url: string | null
  delivery: NotificationDelivery
  readAt: string | null
  createdAt: string
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Rows the in-app centre shows: those whose in-app delivery was not switched off. */
const IN_APP = sql`${notifications.delivery}->>'inapp' = 'sent'`

function serialize(row: typeof notifications.$inferSelect): NotificationDto {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    url: row.url ?? null,
    delivery: row.delivery ?? {},
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function listNotifications(
  options: { unreadOnly?: boolean; limit?: number; offset?: number } = {},
): Promise<NotificationDto[]> {
  const limit = Math.min(100, Math.max(1, Math.round(options.limit ?? 20)))
  const offset = Math.max(0, Math.round(options.offset ?? 0))
  const where = options.unreadOnly ? and(IN_APP, isNull(notifications.readAt)) : IN_APP
  const rows = await db
    .select()
    .from(notifications)
    .where(where)
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(limit)
    .offset(offset)
  return rows.map(serialize)
}

export async function countUnreadNotifications(): Promise<number> {
  const rows = await db
    .select({ value: count() })
    .from(notifications)
    .where(and(IN_APP, isNull(notifications.readAt)))
  return Number(rows[0]?.value ?? 0)
}

/** Marks the given ids, or everything unread, as read. Returns how many rows changed. */
export async function markNotificationsRead(
  target: { ids: string[] } | { all: true },
): Promise<number> {
  const now = new Date()
  if ("all" in target) {
    const rows = await db
      .update(notifications)
      .set({ readAt: now })
      .where(isNull(notifications.readAt))
      .returning({ id: notifications.id })
    return rows.length
  }
  const ids = [...new Set(target.ids.filter((id) => UUID_RE.test(id)))].slice(0, 200)
  if (ids.length === 0) return 0
  const rows = await db
    .update(notifications)
    .set({ readAt: now })
    .where(and(inArray(notifications.id, ids), isNull(notifications.readAt)))
    .returning({ id: notifications.id })
  return rows.length
}

// ─── Web push subscriptions ──────────────────────────────────────────────────

export interface PushSubscriptionDto {
  id: string
  /** Host of the push service only; the endpoint itself is a capability and stays on the server. */
  service: string
  label: string
  createdAt: string
  lastSuccessAt: string | null
  failureCount: number
}

export interface PushSubscriptionInput {
  endpoint: string
  p256dh: string
  auth: string
  label?: string
}

const BASE64URL_RE = /^[A-Za-z0-9_-]+={0,2}$/

export function validatePushSubscription(input: unknown): PushSubscriptionInput | null {
  if (!input || typeof input !== "object") return null
  const record = input as Record<string, unknown>
  const keys = (record.keys && typeof record.keys === "object" ? record.keys : record) as Record<
    string,
    unknown
  >
  const endpoint = typeof record.endpoint === "string" ? record.endpoint.trim() : ""
  const p256dh = typeof keys.p256dh === "string" ? keys.p256dh.trim() : ""
  const auth = typeof keys.auth === "string" ? keys.auth.trim() : ""
  if (endpoint.length > 2000 || !isAllowedPushEndpoint(endpoint)) return null
  if (!BASE64URL_RE.test(p256dh) || Buffer.from(p256dh, "base64url").length !== 65) return null
  if (!BASE64URL_RE.test(auth) || Buffer.from(auth, "base64url").length !== 16) return null
  const label = typeof record.label === "string" ? record.label.trim().slice(0, 120) : ""
  return { endpoint, p256dh, auth, label }
}

export async function savePushSubscription(input: PushSubscriptionInput): Promise<string> {
  const [row] = await db
    .insert(pushSubscriptions)
    .values({
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
      label: input.label ?? "",
    })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { p256dh: input.p256dh, auth: input.auth, label: input.label ?? "", failureCount: 0 },
    })
    .returning({ id: pushSubscriptions.id })
  return row.id
}

export async function deletePushSubscriptionByEndpoint(endpoint: string): Promise<boolean> {
  const rows = await db
    .delete(pushSubscriptions)
    .where(eq(pushSubscriptions.endpoint, endpoint))
    .returning({ id: pushSubscriptions.id })
  return rows.length > 0
}

export async function listPushSubscriptions(): Promise<PushSubscriptionDto[]> {
  const rows = await db.select().from(pushSubscriptions).orderBy(desc(pushSubscriptions.createdAt))
  return rows.map((row) => {
    let service = ""
    try {
      service = new URL(row.endpoint).hostname
    } catch {}
    return {
      id: row.id,
      service,
      label: row.label,
      createdAt: row.createdAt.toISOString(),
      lastSuccessAt: row.lastSuccessAt ? row.lastSuccessAt.toISOString() : null,
      failureCount: row.failureCount,
    }
  })
}
