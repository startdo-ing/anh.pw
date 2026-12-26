import { afterAll, describe, expect, test } from "bun:test"
import { db } from "@anh-pw/db"
import { knowledgeEmbeddings, knowledgeLinks, memos, shelfItems } from "@anh-pw/db/schema"
import { eq, inArray } from "drizzle-orm"
import { GET as getNoteRoute, PATCH as patchNoteRoute } from "../../pages/api/notes/[id]"
import { GET as universalSearchRoute } from "../../pages/api/notes/universal-search.json"
import { countActiveNotes } from "../dash/queries"
import { DEFAULT_NOTES_TIMEZONE, formatDateKey } from "../notes/metadata"
import { createGoal, deleteGoal, getGoalDetailById } from "./goals"
import { getJournalPeriodWorkspace } from "./journal"
import {
  createLifeMilestone,
  deleteLifeMilestone,
  getLifeCalendarWorkspace,
  listLifeMilestones,
} from "./lifeCalendar"
import {
  cleanupOrphanedMemoReferences,
  createMemo,
  createSpace,
  deleteMemo,
  deleteSpace,
  getMemosStats,
  listMemos,
  reorderMemoTask,
  restoreMemo,
  toggleMemoTask,
  updateMemo,
} from "./memos"
import {
  createPerson,
  createScheduleItem,
  deletePerson,
  deleteScheduleItem,
  getScheduleItemById,
  listPersonRelatedMemos,
} from "./relationships"
import { createShelfItem, deleteShelfItem, getShelfItemById } from "./shelf"

const RUN = `delaudit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
const LOCKED_SPACE = `LockedAudit-${RUN}`

const createdMemoIds: string[] = []
const createdGoalIds: string[] = []
const createdPersonIds: string[] = []
const createdScheduleIds: string[] = []
const createdMilestoneIds: string[] = []
const createdShelfIds: string[] = []
let createdLockedSpace = false

async function trackMemo(input: Parameters<typeof createMemo>[0]) {
  const m = await createMemo(input)
  createdMemoIds.push(m.id)
  return m
}

afterAll(async () => {
  for (const id of createdShelfIds) await deleteShelfItem(id).catch(() => {})
  for (const id of createdMilestoneIds) await deleteLifeMilestone(id).catch(() => {})
  for (const id of createdScheduleIds) await deleteScheduleItem(id).catch(() => {})
  for (const id of createdPersonIds) await deletePerson(id).catch(() => {})
  for (const id of createdGoalIds) await deleteGoal(id).catch(() => {})
  for (const id of createdMemoIds) {
    await deleteMemo(id, { permanent: true }).catch(() => {})
  }
  if (createdLockedSpace) {
    await deleteSpace(LOCKED_SPACE, false).catch(() => {})
  }
})

describe("deleted, archived, inbox & orphan notes audit (db)", () => {
  test("Journal 'Notes Captured' & 'Completed Tasks' exclude soft-deleted, purged, archived, inbox, and locked notes", async () => {
    await createSpace(LOCKED_SPACE, true)
    createdLockedSpace = true

    const todayKey = formatDateKey(new Date(), DEFAULT_NOTES_TIMEZONE)

    const activeNote = await trackMemo({ content: `Active journal note ${RUN}` })
    const completedTask = await trackMemo({
      content: `- [x] Done task ${RUN}`,
      metadata: { task: { enabled: true, status: "done" } },
    })
    const softDeletedNote = await trackMemo({ content: `Soft deleted note ${RUN}` })
    const softDeletedTask = await trackMemo({
      content: `- [x] Soft deleted done task ${RUN}`,
      metadata: { task: { enabled: true, status: "done" } },
    })
    const purgedNote = await trackMemo({ content: `Purged note ${RUN}` })
    const archivedNote = await trackMemo({ content: `Archived note ${RUN}` })
    const inboxNote = await trackMemo({
      content: `Unfiled inbox note ${RUN}`,
      metadata: { inbox: true } as Record<string, unknown>,
    })
    const lockedNote = await trackMemo({
      content: `Locked space note ${RUN}`,
      space: LOCKED_SPACE,
    })

    await deleteMemo(softDeletedNote.id)
    await deleteMemo(softDeletedTask.id)
    await deleteMemo(purgedNote.id, { permanent: true })
    await updateMemo(archivedNote.id, { isArchived: true })

    const ws = await getJournalPeriodWorkspace("day", todayKey)
    const capturedIds = ws.notesSummary.capturedNotes.map((n) => n.id)
    const completedIds = ws.notesSummary.completedTasks.map((n) => n.id)

    expect(capturedIds).toContain(activeNote.id)
    expect(completedIds).toContain(completedTask.id)

    for (const excludedId of [
      softDeletedNote.id,
      softDeletedTask.id,
      purgedNote.id,
      archivedNote.id,
      inboxNote.id,
      lockedNote.id,
    ]) {
      expect(capturedIds).not.toContain(excludedId)
      expect(completedIds).not.toContain(excludedId)
    }

    // Restoring a soft-deleted note makes it reappear in Journal
    await restoreMemo(softDeletedNote.id)
    const wsAfterRestore = await getJournalPeriodWorkspace("day", todayKey)
    expect(wsAfterRestore.notesSummary.capturedNotes.map((n) => n.id)).toContain(softDeletedNote.id)
  })

  test("Stats & Recycle Bin keep trashed archived notes visible and exclude unfiled inbox notes from active counts", async () => {
    const beforeStats = await getMemosStats()
    const beforeActiveCount = await countActiveNotes()

    const inboxNote = await trackMemo({
      content: `Stats inbox note ${RUN}`,
      metadata: { inbox: true } as Record<string, unknown>,
    })
    const archivedThenTrashed = await trackMemo({
      content: `Archived then trashed ${RUN}`,
    })
    await updateMemo(archivedThenTrashed.id, { isArchived: true })
    await deleteMemo(archivedThenTrashed.id)

    const afterStats = await getMemosStats()
    const afterActiveCount = await countActiveNotes()

    // Neither inbox nor archived-then-trashed should inflate active counts
    expect(afterStats.total).toBe(beforeStats.total)
    expect(afterActiveCount).toBe(beforeActiveCount)
    // Archived-then-trashed MUST be counted in trashCount and listed in Recycle Bin (no orphan)
    expect(afterStats.trashCount).toBe((beforeStats.trashCount ?? 0) + 1)

    const trashRows = await listMemos({ onlyDeleted: true, search: RUN, limit: 50 })
    expect(trashRows.map((m) => m.id)).toContain(archivedThenTrashed.id)
    expect(trashRows.map((m) => m.id)).not.toContain(inboxNote.id)
  })

  test("Goals, People, Schedule outcomeMemoId, and Life Calendar hide soft-deleted/archived/inbox notes and preserve unspaced activity when a space is locked", async () => {
    if (!createdLockedSpace) {
      await createSpace(LOCKED_SPACE, true)
      createdLockedSpace = true
    }

    const todayKey = formatDateKey(new Date(), DEFAULT_NOTES_TIMEZONE)
    const goal = await createGoal({
      title: `Audit Goal ${RUN}`,
      slugKey: `audit-goal-${RUN}`,
      horizon: "quarter",
      periodKey: "2026-Q4",
    })
    createdGoalIds.push(goal.id)

    const person = await createPerson({
      name: `Audit Person ${RUN}`,
      nickname: `auditnick-${RUN}`,
    })
    createdPersonIds.push(person.id)

    const liveNote = await trackMemo({
      content: `Live ref ^${goal.slugKey} @${person.name} ${RUN}`,
      personIds: [person.id],
    })
    const trashedNote = await trackMemo({
      content: `Trashed ref ^${goal.slugKey} @${person.name} ${RUN}`,
      personIds: [person.id],
    })
    const archivedNote = await trackMemo({
      content: `Archived ref ^${goal.slugKey} @${person.name} ${RUN}`,
      personIds: [person.id],
    })
    const inboxNote = await trackMemo({
      content: `Inbox ref ^${goal.slugKey} @${person.name} ${RUN}`,
      personIds: [person.id],
      metadata: { inbox: true } as Record<string, unknown>,
    })

    const scheduleItem = await createScheduleItem({
      kind: "mr",
      title: `Audit Meeting ${RUN}`,
      dateStr: todayKey,
      outcomeMemoId: trashedNote.id,
      personIds: [person.id],
    })
    createdScheduleIds.push(scheduleItem.id)

    const milestone = await createLifeMilestone({
      title: `Audit Milestone ${RUN}`,
      kind: "milestone",
      dateStr: todayKey,
      linkedMemoId: trashedNote.id,
    })
    createdMilestoneIds.push(milestone.id)

    await deleteMemo(trashedNote.id)
    await updateMemo(archivedNote.id, { isArchived: true })

    const goalDetail = await getGoalDetailById(goal.id)
    const goalMemoIds = goalDetail?.linkedMemos.map((m) => m.id) ?? []
    expect(goalMemoIds).toContain(liveNote.id)
    expect(goalMemoIds).not.toContain(trashedNote.id)
    expect(goalMemoIds).not.toContain(archivedNote.id)
    expect(goalMemoIds).not.toContain(inboxNote.id)

    const personMemos = await listPersonRelatedMemos(person, [scheduleItem])
    const personMemoIds = personMemos.map((m) => m.id)
    expect(personMemoIds).toContain(liveNote.id)
    expect(personMemoIds).not.toContain(trashedNote.id)
    expect(personMemoIds).not.toContain(archivedNote.id)
    expect(personMemoIds).not.toContain(inboxNote.id)

    const hydratedSchedule = await getScheduleItemById(scheduleItem.id)
    expect(hydratedSchedule?.outcomeMemoId).toBeNull()

    const milestones = await listLifeMilestones()
    const hydratedMilestone = milestones.find((m) => m.id === milestone.id)
    expect(hydratedMilestone?.linkedMemoId).toBeNull()

    // Life calendar must still count unspaced active notes even when LOCKED_SPACE exists
    const lifeWs = await getLifeCalendarWorkspace()
    expect(lifeWs.activity.memoCountsByDay[todayKey] ?? 0).toBeGreaterThanOrEqual(1)

    // Restoring trashedNote restores its schedule/milestone links
    await restoreMemo(trashedNote.id)
    expect((await getScheduleItemById(scheduleItem.id))?.outcomeMemoId).toBe(trashedNote.id)
    const milestonesRestored = await listLifeMilestones()
    expect(milestonesRestored.find((m) => m.id === milestone.id)?.linkedMemoId).toBe(trashedNote.id)
  })

  test("API & model mutations reject soft-deleted notes while allowing restore, and universal search excludes deleted/archived/inbox notes", async () => {
    const activeNote = await trackMemo({ content: `- [ ] Active API note ${RUN}` })
    const trashedNote = await trackMemo({
      content: `- [ ] First task ${RUN}\n- [ ] Second task ${RUN}`,
    })
    const archivedNote = await trackMemo({ content: `Archived API note ${RUN}` })
    const inboxNote = await trackMemo({
      content: `Inbox API note ${RUN}`,
      metadata: { inbox: true } as Record<string, unknown>,
    })

    await deleteMemo(trashedNote.id)
    await updateMemo(archivedNote.id, { isArchived: true })

    // Model mutation guards
    expect(await updateMemo(trashedNote.id, { content: "should fail" })).toBeNull()
    expect(await toggleMemoTask(trashedNote.id, 0, true)).toBeNull()
    expect(await reorderMemoTask(trashedNote.id, 0, 1, "after")).toBeNull()

    // GET /api/notes/[id] -> 404 for trashed note
    const getRes = await getNoteRoute({
      params: { id: trashedNote.id },
      locals: { isAdmin: true },
    } as unknown as Parameters<typeof getNoteRoute>[0])
    expect(getRes.status).toBe(404)

    // PATCH /api/notes/[id] -> 404 for edit on trashed note
    const patchEditRes = await patchNoteRoute({
      params: { id: trashedNote.id },
      request: new Request(`http://localhost/api/notes/${trashedNote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: "edited while trashed" }),
      }),
      locals: { isAdmin: true },
    } as unknown as Parameters<typeof patchNoteRoute>[0])
    expect(patchEditRes.status).toBe(404)

    // Universal search excludes trashed, archived, and inbox notes
    const searchRes = await universalSearchRoute({
      url: new URL(`http://localhost/api/notes/universal-search.json?q=${encodeURIComponent(RUN)}`),
      locals: { isAdmin: true },
    } as unknown as Parameters<typeof universalSearchRoute>[0])
    expect(searchRes.status).toBe(200)
    const searchData = (await searchRes.json()) as {
      notes: Array<{ id: string }>
      tasks: Array<{ id: string }>
    }
    const foundIds = [...searchData.notes.map((n) => n.id), ...searchData.tasks.map((t) => t.id)]
    expect(foundIds).toContain(activeNote.id)
    expect(foundIds).not.toContain(trashedNote.id)
    expect(foundIds).not.toContain(archivedNote.id)
    expect(foundIds).not.toContain(inboxNote.id)

    // PATCH /api/notes/[id] { restore: true } still restores it
    const patchRestoreRes = await patchNoteRoute({
      params: { id: trashedNote.id },
      request: new Request(`http://localhost/api/notes/${trashedNote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restore: true }),
      }),
      locals: { isAdmin: true },
    } as unknown as Parameters<typeof patchNoteRoute>[0])
    expect(patchRestoreRes.status).toBe(200)
  })

  test("purgeMemos removes shelf_items.linked_refs and daily cleanup sweeps orphaned memo refs, links, and embeddings", async () => {
    const keepMemo = await trackMemo({ content: `Keep shelf memo ${RUN}` })
    const doomedMemo = await trackMemo({ content: `Doomed shelf memo ${RUN}` })

    const shelf = await createShelfItem({
      kind: "book",
      status: "consuming",
      title: `Audit Shelf Book ${RUN}`,
      linkedRefs: [
        { type: "memo", id: keepMemo.id },
        { type: "memo", id: doomedMemo.id },
      ],
    })
    createdShelfIds.push(shelf.id)

    // Permanent delete must prune doomedMemo from shelf_items.linked_refs while keeping keepMemo
    await deleteMemo(doomedMemo.id, { permanent: true })
    const shelfAfterPurge = await getShelfItemById(shelf.id)
    expect(shelfAfterPurge?.linkedRefs).toEqual([{ type: "memo", id: keepMemo.id }])

    // Simulate pre-existing orphans in shelf_items, knowledge_links, and knowledge_embeddings
    const fakeMissingId = "00000000-0000-4000-8000-000000000001"
    await db
      .update(shelfItems)
      .set({
        linkedRefs: [
          { type: "memo", id: keepMemo.id },
          { type: "memo", id: fakeMissingId },
        ],
      })
      .where(eq(shelfItems.id, shelf.id))

    const [orphanSourceLink] = await db
      .insert(knowledgeLinks)
      .values({
        sourceType: "memo",
        sourceId: fakeMissingId,
        targetType: "memo",
        targetId: keepMemo.id,
        targetSnapshotTitle: "keep",
      })
      .returning({ id: knowledgeLinks.id })

    const [staleTargetLink] = await db
      .insert(knowledgeLinks)
      .values({
        sourceType: "memo",
        sourceId: keepMemo.id,
        targetType: "memo",
        targetId: fakeMissingId,
        targetSnapshotTitle: "missing",
        isTargetRemoved: false,
      })
      .returning({ id: knowledgeLinks.id })

    const [orphanEmbedding] = await db
      .insert(knowledgeEmbeddings)
      .values({
        entityType: "memo",
        entityId: fakeMissingId,
        locale: "default",
        chunkIndex: 0,
        contentHash: `hash-${RUN}`,
        title: "orphan",
        href: `/notes/${fakeMissingId}`,
        chunkText: "orphan chunk",
        embedding: [0.1, 0.2],
        dimensions: 2,
        model: "test",
      })
      .returning({ id: knowledgeEmbeddings.id })

    const result = await cleanupOrphanedMemoReferences()
    expect(result.shelfItemsUpdated).toBeGreaterThanOrEqual(1)
    expect(result.orphanSourceLinksDeleted).toBeGreaterThanOrEqual(1)
    expect(result.staleTargetLinksMarked).toBeGreaterThanOrEqual(1)
    expect(result.orphanEmbeddingsDeleted).toBeGreaterThanOrEqual(1)

    const shelfAfterCleanup = await getShelfItemById(shelf.id)
    expect(shelfAfterCleanup?.linkedRefs).toEqual([{ type: "memo", id: keepMemo.id }])

    const remainingSourceLinks = await db
      .select()
      .from(knowledgeLinks)
      .where(inArray(knowledgeLinks.id, [orphanSourceLink.id, staleTargetLink.id]))
    expect(remainingSourceLinks.find((l) => l.id === orphanSourceLink.id)).toBeUndefined()
    expect(remainingSourceLinks.find((l) => l.id === staleTargetLink.id)?.isTargetRemoved).toBe(
      true,
    )

    const remainingEmbeddings = await db
      .select()
      .from(knowledgeEmbeddings)
      .where(eq(knowledgeEmbeddings.id, orphanEmbedding.id))
    expect(remainingEmbeddings).toHaveLength(0)

    // Clean up our synthetic stale target link row
    await db.delete(knowledgeLinks).where(eq(knowledgeLinks.id, staleTargetLink.id))
    // Make sure keepMemo row is still intact
    expect(
      (await db.select({ id: memos.id }).from(memos).where(eq(memos.id, keepMemo.id))).length,
    ).toBe(1)
  })
})
