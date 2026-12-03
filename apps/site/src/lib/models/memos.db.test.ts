import { describe, expect, test } from "bun:test"
import {
  createEmptyNoteDialogMetadata,
  DEFAULT_NOTES_TIMEZONE,
  extractNoteDialogMetadata,
  formatDateKey,
  mergeNoteDialogMetadata,
  toMemoMetadataPatch,
} from "../notes/metadata"
import {
  countMemos,
  createMemo,
  deleteMemo,
  getMemoById,
  getMemosStats,
  getMemosTasksStats,
  listMemos,
  updateMemo,
} from "./memos"

describe("memos metadata, tasks & geo queries (db)", () => {
  test("creates, splits/merges, queries by taskScope/priority/hasGeo, clears metadata, and cleans up", async () => {
    const marker = `e2e-meta-test-${Date.now()}`
    const todayKey = formatDateKey(new Date(), DEFAULT_NOTES_TIMEZONE)
    const createdIds: string[] = []

    try {
      // 1. Create a task memo with split dialog metadata (task + geo + custom)
      const dialogForm = createEmptyNoteDialogMetadata({
        taskEnabled: true,
        dueDate: todayKey,
        priority: "high",
      })
      dialogForm.geoLat = "10.7769"
      dialogForm.geoLng = "106.7009"
      dialogForm.geoLabel = "Saigon Studio"
      dialogForm.customEntries.push({
        id: "p1",
        key: "effort",
        type: "text",
        value: "45m",
        boolValue: true,
      })

      const merged = mergeNoteDialogMetadata({}, dialogForm, { timeZoneOffset: "+07:00" })
      const taskNote = await createMemo({
        content: `Review release checklist #${marker}`,
        visibility: "private",
        metadata: toMemoMetadataPatch(merged),
      })
      createdIds.push(taskNote.id)

      expect(taskNote.metadata?.task?.enabled).toBe(true)
      expect(taskNote.metadata?.task?.dueAt).toBe(todayKey)
      expect(taskNote.metadata?.task?.priority).toBe("high")
      expect(taskNote.metadata?.geo?.label).toBe("Saigon Studio")
      expect(taskNote.metadata?.custom?.effort).toBe("45m")

      // 2. Create a completed checklist-only note (no explicit task metadata)
      const doneChecklist = await createMemo({
        content: `- [x] Already finished item #${marker}`,
        visibility: "private",
      })
      createdIds.push(doneChecklist.id)

      // 3. Verify SQL + scope queries
      const todayTasks = await listMemos({
        tag: marker,
        taskScope: "today",
        priority: "high",
        hasGeo: true,
        limit: 50,
      })
      expect(todayTasks.map((m) => m.id)).toEqual([taskNote.id])

      const completedTasks = await listMemos({
        tag: marker,
        taskScope: "completed",
        limit: 50,
      })
      expect(completedTasks.map((m) => m.id)).toEqual([doneChecklist.id])

      const tasksCount = await countMemos({ tag: marker, onlyTasks: true })
      expect(tasksCount).toBe(2)

      const [globalStats, taskViewStats] = await Promise.all([
        getMemosStats(),
        getMemosTasksStats(),
      ])
      expect(globalStats.tasksCount).toBeGreaterThanOrEqual(2)
      expect(taskViewStats.tags.some((t) => t.name === marker && t.count === 2)).toBe(true)

      // 4. Open into split dialog state, clear geo, mark done, and persist via PATCH semantics
      const fetched = await getMemoById(taskNote.id)
      expect(fetched).not.toBeNull()
      const splitEdit = extractNoteDialogMetadata(fetched?.metadata, {
        timeZone: DEFAULT_NOTES_TIMEZONE,
      })
      expect(splitEdit.taskEnabled).toBe(true)
      expect(splitEdit.geoLabel).toBe("Saigon Studio")
      expect(splitEdit.customEntries[0]?.key).toBe("effort")

      splitEdit.taskStatus = "done"
      splitEdit.geoLat = ""
      splitEdit.geoLng = ""
      splitEdit.geoLabel = ""
      const nextPatch = toMemoMetadataPatch(
        mergeNoteDialogMetadata(fetched?.metadata, splitEdit, { timeZoneOffset: "+07:00" }),
      )

      const updated = await updateMemo(taskNote.id, { metadata: nextPatch })
      expect(updated?.metadata?.task?.status).toBe("done")
      expect(updated?.metadata?.task?.completedAt).toBeTruthy()
      expect(updated?.metadata?.geo).toBeUndefined()
      expect(updated?.metadata?.custom?.effort).toBe("45m")

      // Completed query now finds both
      const afterComplete = await listMemos({
        tag: marker,
        taskScope: "completed",
        limit: 50,
      })
      expect(afterComplete.length).toBe(2)
      expect(await countMemos({ tag: marker, taskScope: "today" })).toBe(0)
    } finally {
      for (const id of createdIds) {
        await deleteMemo(id)
      }
    }
  })
})
