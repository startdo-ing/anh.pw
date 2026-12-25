import { db } from "@anh-pw/db"
import { memos, noteLifecycleReminders } from "@anh-pw/db/schema"
import { and, eq, isNull } from "drizzle-orm"
import type { MemoFilterable } from "../notes/listing"
import {
  collectPulseItems,
  DEFAULT_LIFECYCLE_REMINDER_DAYS,
  todayKeyInNotesZone,
} from "../notes/pulse"
import { sendTelegramMessage } from "../telegram/bot"

// Reminders are day-granular; the check scans every active note, so keep it infrequent.
const WORKER_INTERVAL_MS = 10 * 60_000
const CHECK_COOLDOWN_MS = 10 * 60_000
const STATE_KEY = Symbol.for("anh.pw.noteLifecycleReminderWorker")

interface SchedulerState {
  started: boolean
  timer: ReturnType<typeof setInterval> | null
  lastCheckAt: number
  inFlight: Promise<number> | null
}

function getState(): SchedulerState {
  const g = globalThis as Record<PropertyKey, unknown>
  const existing = g[STATE_KEY] as SchedulerState | undefined
  if (existing) return existing
  const created: SchedulerState = {
    started: false,
    timer: null,
    lastCheckAt: 0,
    inFlight: null,
  }
  g[STATE_KEY] = created
  return created
}

function daysBetween(fromKey: string, toKey: string): number {
  const from = new Date(`${fromKey}T00:00:00+07:00`).getTime()
  const to = new Date(`${toKey}T00:00:00+07:00`).getTime()
  return Math.round((to - from) / 86_400_000)
}

export async function sendDueLifecycleReminders(now = new Date()): Promise<number> {
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim()
  if (!chatId) return 0

  const todayKey = todayKeyInNotesZone(now)
  const rows = await db
    .select({
      id: memos.id,
      content: memos.content,
      space: memos.space,
      metadata: memos.metadata,
      isPinned: memos.isPinned,
      createdAt: memos.createdAt,
    })
    .from(memos)
    .where(and(eq(memos.isArchived, false), isNull(memos.deletedAt)))

  const items = collectPulseItems(rows as MemoFilterable[], todayKey)
  let sent = 0

  for (const item of items) {
    const daysBefore = daysBetween(todayKey, item.dateKey)
    if (
      !(DEFAULT_LIFECYCLE_REMINDER_DAYS as readonly number[]).includes(daysBefore) &&
      daysBefore >= 0
    ) {
      continue
    }
    if (daysBefore < 0 && daysBefore !== -1) continue
    const reminderDay = daysBefore < 0 ? 0 : daysBefore
    const [already] = await db
      .select()
      .from(noteLifecycleReminders)
      .where(
        and(
          eq(noteLifecycleReminders.memoId, item.memoId),
          eq(noteLifecycleReminders.propertyKey, item.propertyKey),
          eq(noteLifecycleReminders.dateKey, item.dateKey),
          eq(noteLifecycleReminders.daysBefore, reminderDay),
        ),
      )
      .limit(1)
    if (already) continue

    const when =
      daysBefore < 0
        ? `expired on ${item.dateKey}`
        : daysBefore === 0
          ? `is due today (${item.dateKey})`
          : `is due in ${daysBefore} day${daysBefore === 1 ? "" : "s"} (${item.dateKey})`
    await sendTelegramMessage(
      chatId,
      `${item.title} · ${item.propertyKey} ${when}${item.space ? ` · ${item.space}` : ""}`,
    )
    await db.insert(noteLifecycleReminders).values({
      memoId: item.memoId,
      propertyKey: item.propertyKey,
      dateKey: item.dateKey,
      daysBefore: reminderDay,
    })
    sent += 1
  }

  return sent
}

async function runDeduplicatedCheck(): Promise<number> {
  const state = getState()
  if (state.inFlight) return state.inFlight
  state.inFlight = sendDueLifecycleReminders()
    .catch((err) => {
      console.error("[NotePulse] reminder check failed:", err)
      return 0
    })
    .finally(() => {
      state.lastCheckAt = Date.now()
      state.inFlight = null
    })
  return state.inFlight
}

export function startNoteLifecycleReminderWorker(): void {
  if (!process.env.DATABASE_URL?.trim()) return
  if (process.env.NODE_ENV === "test") return
  const state = getState()
  if (state.started) return
  state.started = true
  state.timer = setInterval(() => {
    void runDeduplicatedCheck()
  }, WORKER_INTERVAL_MS)
  if (typeof state.timer === "object" && state.timer !== null && "unref" in state.timer) {
    state.timer.unref()
  }
}

export async function ensureNoteLifecycleReminders(): Promise<void> {
  if (!process.env.DATABASE_URL?.trim()) return
  startNoteLifecycleReminderWorker()
  const state = getState()
  if (state.inFlight) {
    await state.inFlight
    return
  }
  if (Date.now() - state.lastCheckAt < CHECK_COOLDOWN_MS) return
  await runDeduplicatedCheck()
}
