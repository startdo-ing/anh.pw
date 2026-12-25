/**
 * One way to tell the owner something: `notify()` stores the notification and
 * fans it out to the in-app centre, Telegram and web push, honouring the
 * settings. It never throws; the per-channel result is returned and stored.
 */
import { db } from "@anh-pw/db"
import {
  type NotificationChannel,
  type NotificationDeliveryStatus,
  notifications,
  pushSubscriptions,
} from "@anh-pw/db/schema"
import { eq, sql } from "drizzle-orm"
import { getNotesSettingsOrDefaults, type NotesSettings, timeToMinutes } from "../notes/settings"
import { isWithinDailyWindow, zonedNow } from "../notes/zonedTime"
import {
  getTelegramOwnerChatId,
  isTelegramConfigured,
  sendTelegramMessageResult,
} from "../telegram/bot"
import { getVapidConfig, MAX_PUSH_PAYLOAD_BYTES, sendWebPush } from "./webPush"

export const NOTIFY_KINDS = [
  "brief",
  "weekly_review",
  "renewal",
  "goal",
  "event",
  "people",
  "inbox",
  "assistant",
  "sync",
  "automation",
  "system",
] as const

export type NotifyKind = (typeof NOTIFY_KINDS)[number]
export type NotifyChannel = NotificationChannel
export type NotifyDelivery = Record<NotifyChannel, NotificationDeliveryStatus>

export interface NotifyInput {
  kind: NotifyKind
  title: string
  body?: string
  /** Same-origin path to open, e.g. "/notes?view=inbox". Anything else is dropped. */
  url?: string
  /** A second notification with the same key is dropped (all channels "skipped", id null). */
  dedupeKey?: string
  /** Limit to these channels. Default: all; the settings still decide which are on. */
  channels?: readonly NotifyChannel[]
}

export interface NotifyResult {
  /** The stored notification, or null when it was a duplicate or could not be stored. */
  id: string | null
  delivery: NotifyDelivery
}

const ALL_CHANNELS: readonly NotifyChannel[] = ["inapp", "telegram", "webpush"]
const TITLE_MAX = 200
const BODY_MAX = 4000
const TELEGRAM_MAX = 3900
const FAILURES_BEFORE_REMOVAL = 20

function skippedAll(): NotifyDelivery {
  return { inapp: "skipped", telegram: "skipped", webpush: "skipped" }
}

/** Only same-origin paths are kept: "/notes…", never "//host" or a full URL. */
export function sanitizeNotifyUrl(url: string | undefined | null): string | null {
  if (typeof url !== "string") return null
  const trimmed = url.trim()
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) return null
  if (trimmed.length > 1000) return null
  // No control characters (a newline in a URL is never legitimate).
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed.charCodeAt(i) < 0x20) return null
  }
  return trimmed
}

export function isQuietHoursNow(settings: NotesSettings, now: Date = new Date()): boolean {
  const quiet = settings.notifications.quietHours
  if (!quiet.enabled) return false
  const start = timeToMinutes(quiet.start)
  const end = timeToMinutes(quiet.end)
  if (start === null || end === null) return false
  return isWithinDailyWindow(zonedNow(now).minutes, start, end)
}

function absoluteUrl(path: string | null): string | null {
  if (!path) return null
  const base = process.env.APP_URL?.trim().replace(/\/+$/, "")
  return base ? `${base}${path}` : null
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** The JSON the service worker shows. Trimmed so the encrypted record fits one push message. */
export function buildPushPayload(input: {
  id: string
  kind: string
  title: string
  body: string
  url: string | null
}): Uint8Array {
  const encoder = new TextEncoder()
  let body = input.body
  for (;;) {
    const bytes = encoder.encode(
      JSON.stringify({
        id: input.id,
        kind: input.kind,
        title: input.title,
        body,
        url: input.url ?? "/notes",
      }),
    )
    if (bytes.length <= Math.min(MAX_PUSH_PAYLOAD_BYTES, 3000) || body.length === 0) return bytes
    body = truncate(body, Math.max(0, Math.floor(body.length * 0.7)))
  }
}

async function deliverTelegram(
  title: string,
  body: string,
  url: string | null,
): Promise<NotificationDeliveryStatus> {
  if (!isTelegramConfigured()) return "skipped"
  const link = absoluteUrl(url)
  const text = truncate([title, body, link].filter(Boolean).join("\n\n"), TELEGRAM_MAX)
  const result = await sendTelegramMessageResult(getTelegramOwnerChatId(), text)
  return result.ok ? "sent" : "failed"
}

async function deliverWebPush(payload: Uint8Array): Promise<NotificationDeliveryStatus> {
  const config = getVapidConfig()
  if (!config) return "skipped"
  const subscriptions = await db.select().from(pushSubscriptions)
  if (subscriptions.length === 0) return "skipped"

  const results = await Promise.all(
    subscriptions.map(async (subscription) => {
      const result = await sendWebPush(subscription, payload, config)
      try {
        if (result.ok) {
          await db
            .update(pushSubscriptions)
            .set({ lastSuccessAt: new Date(), failureCount: 0 })
            .where(eq(pushSubscriptions.id, subscription.id))
        } else if (result.gone || subscription.failureCount + 1 >= FAILURES_BEFORE_REMOVAL) {
          // The push service says this subscription is gone (or it has failed for weeks).
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, subscription.id))
        } else {
          await db
            .update(pushSubscriptions)
            .set({ failureCount: sql`${pushSubscriptions.failureCount} + 1` })
            .where(eq(pushSubscriptions.id, subscription.id))
        }
      } catch (error) {
        console.error("[Notify] could not update a push subscription:", error)
      }
      return result.ok
    }),
  )
  return results.some(Boolean) ? "sent" : "failed"
}

/**
 * Stores a notification and delivers it.
 *
 * - A channel is used only when it is requested (`channels`), switched on in
 *   settings and configured on the server; otherwise it reports "skipped".
 * - During quiet hours the notification is still stored for the in-app centre;
 *   Telegram and web push are skipped.
 * - With a `dedupeKey`, only the first call delivers; later calls return
 *   `{ id: null }` with every channel "skipped".
 */
export async function notify(
  input: NotifyInput,
  options: { now?: Date; settings?: NotesSettings } = {},
): Promise<NotifyResult> {
  const delivery = skippedAll()
  try {
    const title = truncate(String(input.title ?? "").trim(), TITLE_MAX)
    if (!title) return { id: null, delivery }
    const body = truncate(String(input.body ?? "").trim(), BODY_MAX)
    const url = sanitizeNotifyUrl(input.url)
    const dedupeKey = input.dedupeKey?.trim().slice(0, 300) || null

    const settings = options.settings ?? (await getNotesSettingsOrDefaults())
    const requested = new Set<NotifyChannel>(input.channels ?? ALL_CHANNELS)
    const on = (channel: NotifyChannel) =>
      requested.has(channel) && settings.notifications.channels[channel]

    if (on("inapp")) delivery.inapp = "sent"

    // The row is both the in-app item and the delivery record; the unique dedupe key is the claim.
    const [row] = await db
      .insert(notifications)
      .values({ kind: input.kind, title, body, url, dedupeKey, delivery })
      .onConflictDoNothing()
      .returning({ id: notifications.id })
    if (!row) return { id: null, delivery: skippedAll() }

    const quiet = isQuietHoursNow(settings, options.now)
    const [telegram, webpush] = await Promise.all([
      on("telegram") && !quiet
        ? deliverTelegram(title, body, url).catch(() => "failed" as const)
        : Promise.resolve("skipped" as const),
      on("webpush") && !quiet
        ? deliverWebPush(
            buildPushPayload({ id: row.id, kind: input.kind, title, body, url }),
          ).catch(() => "failed" as const)
        : Promise.resolve("skipped" as const),
    ])
    delivery.telegram = telegram
    delivery.webpush = webpush

    if (telegram !== "skipped" || webpush !== "skipped") {
      await db
        .update(notifications)
        .set({ delivery })
        .where(eq(notifications.id, row.id))
        .catch((error) => console.error("[Notify] could not store the delivery result:", error))
    }
    return { id: row.id, delivery }
  } catch (error) {
    console.error("[Notify] failed:", error)
    return { id: null, delivery: skippedAll() }
  }
}
