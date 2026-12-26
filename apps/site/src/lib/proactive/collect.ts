/**
 * Loads what a brief is built from. Notes are read only through the
 * private-scope reader, so locked Spaces and the trash never get this far.
 * Habits are loaded only while the Habits feature is switched on. Of the vault
 * only titles, types and expiry dates are read: never a file.
 */
import { db } from "@anh-pw/db"
import { memos } from "@anh-pw/db/schema"
import { and, eq, isNull, notInArray, sql } from "drizzle-orm"
import type { GoalSummaryDto } from "../goals/goalHelpers"
import type { HabitSummary } from "../habits/habits"
import { listHabitSummaries } from "../habits/model"
import { listGoals } from "../models/goals"
import { getLockedSpaceNames } from "../models/memos"
import { listPeople, listScheduleItemsWithPeople } from "../models/relationships"
import { listMemosForAutomation } from "../notes/privateScope"
import { getNotesSettingsOrDefaults, type NotesSettings } from "../notes/settings"
import { shiftDateKey, zonedNow } from "../notes/zonedTime"
import type { PersonSummaryDto, ScheduleItemDto } from "../relationships/peopleHelpers"
import { listVaultExpiries } from "../vault/model"
import type { BriefSourceDocument, BriefSourceNote } from "./items"

/** More notes than this are not scanned in one brief. */
export const BRIEF_NOTE_SCAN_LIMIT = 5000
/** Documents that expired up to this many days ago are still loaded (the brief lists a week). */
export const DOCUMENT_LOOK_BACK_DAYS = 7
/** Documents expiring further away than this are not loaded: the longest look-ahead a brief can have. */
export const DOCUMENT_LOOK_AHEAD_DAYS = 90

export interface BriefSources {
  notes: BriefSourceNote[]
  lockedSpaces: string[]
  scheduleItems: ScheduleItemDto[]
  people: PersonSummaryDto[]
  goals: GoalSummaryDto[]
  inboxWaiting: number | null
  /** Habit summaries as of the day asked about; `null` while Habits is switched off or unreadable. */
  habits: HabitSummary[] | null
  /** Vault documents that expire around the day asked about. */
  documents: BriefSourceDocument[]
}

/** Notes captured into the Inbox and not yet filed (`metadata.inbox = true`), outside locked Spaces. */
async function countInboxWaiting(lockedSpaces: readonly string[]): Promise<number | null> {
  try {
    const locked = lockedSpaces.map((name) => name.trim().toLowerCase()).filter(Boolean)
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(memos)
      .where(
        and(
          isNull(memos.deletedAt),
          eq(memos.isArchived, false),
          sql`${memos.metadata}->>'inbox' = 'true'`,
          locked.length > 0
            ? notInArray(sql<string>`lower(trim(coalesce(${memos.space}, '')))`, locked)
            : undefined,
        ),
      )
    return row?.count ?? 0
  } catch (error) {
    console.error("[Brief] could not count the Inbox:", error)
    return null
  }
}

/** A brief is still sent when habits cannot be read: it only loses that section. */
async function loadHabits(enabled: boolean, todayKey: string): Promise<HabitSummary[] | null> {
  if (!enabled) return null
  try {
    return await listHabitSummaries({ todayKey })
  } catch (error) {
    console.error("[Brief] could not read habits:", error)
    return null
  }
}

async function loadDocumentExpiries(todayKey: string): Promise<BriefSourceDocument[]> {
  try {
    const expiries = await listVaultExpiries(
      shiftDateKey(todayKey, -DOCUMENT_LOOK_BACK_DAYS),
      shiftDateKey(todayKey, DOCUMENT_LOOK_AHEAD_DAYS),
    )
    // Only what a brief shows is carried on: the holder's name stays in the vault.
    return expiries.map((expiry) => ({
      documentId: expiry.documentId,
      title: expiry.title,
      docType: expiry.docType,
      expiryDateKey: expiry.expiryDateKey,
      url: expiry.url,
    }))
  } catch (error) {
    console.error("[Brief] could not read document expiries:", error)
    return []
  }
}

/**
 * `now` decides which day habits and document expiries are read for; pass the
 * same moment the brief is built with.
 */
export async function loadBriefSources(
  options: { now?: Date; settings?: NotesSettings } = {},
): Promise<BriefSources> {
  const todayKey = zonedNow(options.now ?? new Date()).dateKey
  const settings = options.settings ?? (await getNotesSettingsOrDefaults())
  const lockedSpaces = await getLockedSpaceNames()
  const [notes, scheduleItems, people, goals, inboxWaiting, habits, documents] = await Promise.all([
    listMemosForAutomation({ includeContactNotes: true, limit: BRIEF_NOTE_SCAN_LIMIT }),
    listScheduleItemsWithPeople(),
    listPeople(),
    listGoals({ excludeDropped: true }),
    countInboxWaiting(lockedSpaces),
    loadHabits(settings.habits.enabled, todayKey),
    loadDocumentExpiries(todayKey),
  ])
  return { notes, lockedSpaces, scheduleItems, people, goals, inboxWaiting, habits, documents }
}
