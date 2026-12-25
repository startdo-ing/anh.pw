/**
 * Loads what a brief is built from. Notes are read only through the
 * private-scope reader, so locked Spaces and the trash never get this far.
 */
import { db } from "@anh-pw/db"
import { memos } from "@anh-pw/db/schema"
import { and, eq, isNull, notInArray, sql } from "drizzle-orm"
import type { GoalSummaryDto } from "../goals/goalHelpers"
import { listGoals } from "../models/goals"
import { getLockedSpaceNames } from "../models/memos"
import { listPeople, listScheduleItemsWithPeople } from "../models/relationships"
import { listMemosForAutomation } from "../notes/privateScope"
import type { PersonSummaryDto, ScheduleItemDto } from "../relationships/peopleHelpers"
import type { BriefSourceNote } from "./items"

/** More notes than this are not scanned in one brief. */
export const BRIEF_NOTE_SCAN_LIMIT = 5000

export interface BriefSources {
  notes: BriefSourceNote[]
  lockedSpaces: string[]
  scheduleItems: ScheduleItemDto[]
  people: PersonSummaryDto[]
  goals: GoalSummaryDto[]
  inboxWaiting: number | null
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

export async function loadBriefSources(): Promise<BriefSources> {
  const lockedSpaces = await getLockedSpaceNames()
  const [notes, scheduleItems, people, goals, inboxWaiting] = await Promise.all([
    listMemosForAutomation({ includeContactNotes: true, limit: BRIEF_NOTE_SCAN_LIMIT }),
    listScheduleItemsWithPeople(),
    listPeople(),
    listGoals({ excludeDropped: true }),
    countInboxWaiting(lockedSpaces),
  ])
  return { notes, lockedSpaces, scheduleItems, people, goals, inboxWaiting }
}
