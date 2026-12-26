/**
 * Builds the copy of /notes that is kept on the owner's device. Server only.
 *
 * The device stores exactly what this returns, so the privacy rules live here:
 * nothing from a locked Space (not even its name), no vault documents, no
 * password hashes, and only names and birthdays of people.
 */
import { getCaptureStatus } from "../capture/status"
import { listHabitSummaries } from "../habits/model"
import { listInboxItems } from "../inbox/service"
import { addDaysIso } from "../lunar/vietnameseLunar"
import { getMemosStats, type MemoItem } from "../models/memos"
import { listPeople, listScheduleItemsWithPeople } from "../models/relationships"
import { getLockedSpaceSet, listMemosForAutomation } from "../notes/privateScope"
import { todayKeyInNotesZone } from "../notes/pulse"
import { getNotesSettingsOrDefaults } from "../notes/settings"
import { getBrief, listBriefHistory } from "../proactive/store"
import type { BriefList, DailyBriefData, StoredBrief } from "../proactive/types"
import type { PersonSummaryDto, ScheduleItemDto } from "../relationships/peopleHelpers"
import { projectScheduleOccurrences } from "../relationships/scheduleResolver"
import { listExternalOccurrences } from "../sync/externalEvents"
import { OFFLINE_LIMITS, type OfflineMemo, type OfflineSnapshot, SNAPSHOT_VERSION } from "./types"

function toOfflineMemo(memo: MemoItem): OfflineMemo {
  return {
    id: memo.id,
    content: memo.content,
    visibility: memo.visibility,
    maturity: memo.maturity,
    passwordHash: null,
    isPinned: memo.isPinned,
    isArchived: memo.isArchived,
    space: memo.space,
    streamScope: memo.streamScope,
    metadata: memo.metadata as OfflineMemo["metadata"],
    createdAt: memo.createdAt.toISOString(),
    updatedAt: memo.updatedAt.toISOString(),
    deletedAt: null,
  }
}

/** Pinned and recent notes first, then open tasks, until the size limit. */
export function boundNotes(
  groups: readonly (readonly OfflineMemo[])[],
  maxBytes: number = OFFLINE_LIMITS.notesBytes,
): OfflineMemo[] {
  const seen = new Set<string>()
  const out: OfflineMemo[] = []
  let bytes = 0
  for (const memo of groups.flat()) {
    if (seen.has(memo.id)) continue
    seen.add(memo.id)
    const size = memo.content.length + JSON.stringify(memo.metadata ?? {}).length + 300
    // One huge note must not push out everything after it.
    if (bytes + size > maxBytes) continue
    bytes += size
    out.push(memo)
  }
  return out
}

export function toOfflinePerson(person: PersonSummaryDto): PersonSummaryDto {
  return {
    ...person,
    avatarUrl: null,
    avatarMediaAssetId: null,
    role: null,
    organization: null,
    location: null,
    memoryCue: "",
    howWeMet: "",
    introducedByPersonId: null,
    tags: [],
    quickFacts: [],
    notes: "",
  }
}

/** Items that happen in the next days, without the notes taken about their outcome. */
export function boundSchedule(
  items: readonly ScheduleItemDto[],
  todayKey: string,
  days: number = OFFLINE_LIMITS.scheduleDays,
): ScheduleItemDto[] {
  return items
    .filter(
      (item) =>
        projectScheduleOccurrences({
          items: [item],
          people: [],
          startDateStr: todayKey,
          endDateStr: addDaysIso(todayKey, days) ?? todayKey,
        }).length > 0,
    )
    .map((item) => ({
      ...item,
      outcome: "",
      outcomeMemoId: null,
      attendees: item.attendees.map((person) => ({ ...person, avatarUrl: null })),
    }))
}

/**
 * The brief was built when its Spaces were open. If one was locked since, its
 * lines go, and so does the free-text summary that may repeat them. Vault
 * documents never go to the device.
 */
export function redactBrief(
  brief: StoredBrief,
  locked: ReadonlySet<string>,
): OfflineSnapshot["brief"] {
  let hidden = false
  const open = <T extends { space: string | null }>(list: BriefList<T>): BriefList<T> => {
    const items = list.items.filter((item) => !locked.has((item.space ?? "").trim().toLowerCase()))
    const removed = list.items.length - items.length
    if (removed > 0) hidden = true
    return { items, total: Math.max(items.length, list.total - removed) }
  }
  const data = structuredClone(brief.data) as DailyBriefData
  const sections = data.sections
  if (sections.documents) {
    if (sections.documents.total > 0) hidden = true
    delete sections.documents
  }
  if (sections.tasks) {
    sections.tasks = { today: open(sections.tasks.today), overdue: open(sections.tasks.overdue) }
  }
  if (sections.renewals) sections.renewals = { ...sections.renewals, ...open(sections.renewals) }
  return {
    periodKey: brief.periodKey,
    data,
    summary: hidden ? "" : brief.summary,
    updatedAt: brief.updatedAt,
  }
}

async function latestBrief(locked: ReadonlySet<string>): Promise<OfflineSnapshot["brief"]> {
  const history = await listBriefHistory({ kind: "daily", limit: 1, offset: 0 })
  const key = history.items[0]?.periodKey
  const brief = key ? await getBrief("daily", key) : null
  return brief ? redactBrief(brief, locked) : null
}

/** Null while the owner has switched offline use off. */
export async function buildOfflineSnapshot(
  now: Date = new Date(),
): Promise<OfflineSnapshot | null> {
  const settings = await getNotesSettingsOrDefaults()
  if (!settings.offline.enabled) return null
  const todayKey = todayKeyInNotesZone(now)
  const locked = await getLockedSpaceSet()
  const isOpen = (space: { name: string; locked: boolean }) =>
    !space.locked && !locked.has(space.name.trim().toLowerCase())

  const [recent, tasks, stats, people, schedule, external, habits, inboxList, status, brief] =
    await Promise.all([
      listMemosForAutomation({ limit: OFFLINE_LIMITS.recentNotes }),
      listMemosForAutomation({
        onlyTasks: true,
        excludeCompleted: true,
        limit: OFFLINE_LIMITS.openTasks,
      }),
      getMemosStats(),
      listPeople({ includeArchived: false }),
      listScheduleItemsWithPeople(),
      settings.sync.enabled
        ? listExternalOccurrences({
            fromDateStr: todayKey,
            toDateStr: addDaysIso(todayKey, OFFLINE_LIMITS.scheduleDays) ?? todayKey,
          })
        : null,
      settings.habits.enabled ? listHabitSummaries({ todayKey }) : [],
      settings.inbox.enabled ? listInboxItems({ limit: OFFLINE_LIMITS.inboxItems }) : null,
      getCaptureStatus(),
      latestBrief(locked),
    ])

  const spaces = stats.spaces.filter(isOpen)
  return {
    version: SNAPSHOT_VERSION,
    asOf: now.toISOString(),
    todayKey,
    notes: boundNotes([recent.map(toOfflineMemo), tasks.map(toOfflineMemo)]),
    stats: { ...stats, spaces },
    spaces: spaces.map((space) => space.name),
    people: people.map(toOfflinePerson),
    scheduleItems: boundSchedule(schedule, todayKey),
    external: external
      ? {
          enabled: true,
          calendars: external.calendars,
          occurrences: external.occurrences.slice(0, OFFLINE_LIMITS.externalEvents),
        }
      : { enabled: false, calendars: [], occurrences: [] },
    habitsEnabled: settings.habits.enabled,
    habits,
    inbox: inboxList ? { ...inboxList, status } : null,
    brief,
  }
}
