/**
 * Renewal and expiry reminders for notes with a lifecycle date.
 *
 * Runs as the `nudge.renewals` job (see `./jobs/proactiveJobs.ts`); it has no
 * timer of its own any more. Compared with the old worker:
 *
 * - notes in a locked Space are never read, so their titles cannot leave the app;
 * - a reminder is recorded only when a channel delivered it: the row is claimed
 *   first and removed again when nothing was sent, so it is retried later;
 * - "expired" is its own reminder (`days_before = -1`) instead of sharing
 *   `days_before = 0` with "due today";
 * - the claim is the primary key of `note_lifecycle_reminders`, so two processes
 *   cannot both send the same reminder.
 *
 * It follows Settings → Nudges (`nudges.renewals`, `nudges.renewalDays`) and is
 * delivered through `notify()`: the in-app centre, Telegram and web push.
 */
import { db } from "@anh-pw/db"
import { noteLifecycleReminders } from "@anh-pw/db/schema"
import { and, eq } from "drizzle-orm"
import { createTranslator } from "../i18n"
import { listMemosForAutomation } from "../notes/privateScope"
import type { NotesSettings } from "../notes/settings"
import { zonedNow } from "../notes/zonedTime"
import { type NotifyInput, notify } from "../notify"
import { BRIEF_NOTE_SCAN_LIMIT } from "../proactive/collect"
import { type BriefSourceNote, collectRenewals, type LockedSpaces } from "../proactive/items"
import { hasAnyChannel, wasDelivered } from "../proactive/nudges"
import { formatLongDay, type ProactiveT } from "../proactive/render"
import type { BriefRenewalItem } from "../proactive/types"

/** `days_before` of the reminder sent the day after the date has passed. */
export const EXPIRED_REMINDER_DAY = -1

export interface LifecycleReminder {
  item: BriefRenewalItem
  /** The stored `days_before`: 7, 1, 0 … or `EXPIRED_REMINDER_DAY`. */
  daysBefore: number
}

export interface LifecycleReminderRun {
  sent: number
  failed: number
  alreadySent: number
}

/**
 * The reminders that are due today: a date exactly N days away for every N in
 * `reminderDays`, and a date that passed yesterday ("expired"). Pure.
 */
export function planLifecycleReminders(
  notes: readonly BriefSourceNote[],
  options: { todayKey: string; reminderDays: readonly number[]; lockedSpaces?: LockedSpaces },
): LifecycleReminder[] {
  const wanted = new Set(options.reminderDays.filter((days) => Number.isInteger(days) && days >= 0))
  const horizon = Math.max(0, ...wanted)
  return collectRenewals(notes, {
    todayKey: options.todayKey,
    fromDays: EXPIRED_REMINDER_DAY,
    toDays: horizon,
    lockedSpaces: options.lockedSpaces,
  })
    .filter((item) => item.daysLeft === EXPIRED_REMINDER_DAY || wanted.has(item.daysLeft))
    .map((item) => ({ item, daysBefore: item.daysLeft }))
}

export function lifecycleNotification(
  reminder: LifecycleReminder,
  t: ProactiveT,
  dateLocale: string,
): NotifyInput {
  const { item, daysBefore } = reminder
  const date = formatLongDay(item.dateKey, dateLocale)
  const vars = { title: item.title || t("proactive.untitled"), key: item.propertyKey }
  const title =
    daysBefore < 0
      ? t("proactive.nudge.renewal.expired", { ...vars, date })
      : daysBefore === 0
        ? t("proactive.nudge.renewal.today", vars)
        : daysBefore === 1
          ? t("proactive.nudge.renewal.tomorrow", vars)
          : t("proactive.nudge.renewal.days", { ...vars, days: daysBefore })
  return {
    kind: "renewal",
    title,
    body: item.space
      ? t("proactive.nudge.renewal.bodySpace", { date, space: item.space })
      : t("proactive.nudge.renewal.body", { date }),
    url: item.url,
  }
}

function reminderWhere(reminder: LifecycleReminder) {
  return and(
    eq(noteLifecycleReminders.memoId, reminder.item.memoId),
    eq(noteLifecycleReminders.propertyKey, reminder.item.propertyKey),
    eq(noteLifecycleReminders.dateKey, reminder.item.dateKey),
    eq(noteLifecycleReminders.daysBefore, reminder.daysBefore),
  )
}

/**
 * Sends every reminder that is due today and not yet recorded.
 * `options.notes` replaces the database read (tests); they are still filtered
 * against `options.lockedSpaces`.
 */
export async function sendDueLifecycleReminders(
  now: Date,
  options: {
    settings: NotesSettings
    notes?: readonly BriefSourceNote[]
    lockedSpaces?: LockedSpaces
  },
): Promise<LifecycleReminderRun> {
  const run: LifecycleReminderRun = { sent: 0, failed: 0, alreadySent: 0 }
  const { settings } = options
  // Without a channel nothing can be delivered, and nothing may be recorded as sent.
  if (!hasAnyChannel(settings)) return run

  const todayKey = zonedNow(now).dateKey
  // The private-scope reader leaves out locked Spaces and the trash.
  const notes =
    options.notes ??
    (await listMemosForAutomation({ includeContactNotes: true, limit: BRIEF_NOTE_SCAN_LIMIT }))
  const reminders = planLifecycleReminders(notes, {
    todayKey,
    reminderDays: settings.nudges.renewalDays,
    lockedSpaces: options.lockedSpaces,
  })
  const { t, dateLocale } = createTranslator(settings.brief.language)

  for (const reminder of reminders) {
    // Only a row this process created may be removed again.
    let claimedHere = false
    try {
      // Claim first: only the process whose INSERT created the row sends.
      const claimed = await db
        .insert(noteLifecycleReminders)
        .values({
          memoId: reminder.item.memoId,
          propertyKey: reminder.item.propertyKey,
          dateKey: reminder.item.dateKey,
          daysBefore: reminder.daysBefore,
        })
        .onConflictDoNothing()
        .returning({ memoId: noteLifecycleReminders.memoId })
      if (claimed.length === 0) {
        run.alreadySent += 1
        continue
      }
      claimedHere = true

      const result = await notify(lifecycleNotification(reminder, t, dateLocale), { now, settings })
      if (wasDelivered(result)) {
        run.sent += 1
        continue
      }
      // Not delivered: not recorded. The next run tries again.
      run.failed += 1
    } catch (error) {
      run.failed += 1
      console.error("[NotePulse] a reminder could not be sent:", error)
    }
    if (claimedHere) {
      await db
        .delete(noteLifecycleReminders)
        .where(reminderWhere(reminder))
        .catch((error) => console.error("[NotePulse] could not release a reminder:", error))
    }
  }
  return run
}
