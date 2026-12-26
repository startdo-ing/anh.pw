import { describe, expect, it } from "bun:test"
import { answerForQueued, answerFromCopy, applyOutbox } from "./localCopy"
import type { OfflineMemo, OfflineSnapshot, OutboxItem } from "./types"

const NOTE = "11111111-1111-4111-8111-111111111111"
const KEY = "22222222-2222-4222-8222-222222222222"

const memo = (id: string, content: string): OfflineMemo => ({
  id,
  content,
  visibility: "private",
  maturity: "seedling",
  passwordHash: null,
  isPinned: false,
  isArchived: false,
  space: null,
  streamScope: "main",
  metadata: null,
  createdAt: "2026-12-20T00:00:00.000Z",
  updatedAt: "2026-12-20T00:00:00.000Z",
  deletedAt: null,
})

const copy = {
  version: 1,
  asOf: "2026-12-26T00:00:00.000Z",
  todayKey: "2026-12-26",
  notes: [memo(NOTE, "- [ ] một\n- [ ] hai")],
  stats: {
    total: 1,
    pinnedCount: 0,
    tasksCount: 1,
    trashCount: 0,
    tags: [],
    spaces: [],
    heatmap: {},
  },
  spaces: [],
  people: [],
  scheduleItems: [],
  external: { enabled: false, calendars: [], occurrences: [] },
  habitsEnabled: true,
  habits: [],
  inbox: null,
  brief: null,
} as unknown as OfflineSnapshot

const queued = (extra: Partial<OutboxItem>): OutboxItem => ({
  id: KEY,
  seq: 1,
  kind: "note.create",
  url: "/api/notes",
  method: "POST",
  body: { content: "mới" },
  label: "",
  createdAt: Date.parse("2026-12-26T01:00:00Z"),
  attempts: 0,
  nextAttemptAt: 0,
  state: "waiting",
  error: "",
  ...extra,
})
const ask = (path: string, from = copy) => answerFromCopy(new URL(path, "https://anh.pw"), from)

describe("applyOutbox", () => {
  it("shows a queued note once, also when the copy already has it", () => {
    const once = applyOutbox(copy, [queued({})])
    expect(once.notes.map((note) => note.id)).toEqual([KEY, NOTE])
    expect(once.stats.total).toBe(2)
    expect(applyOutbox(once, [queued({})]).notes).toHaveLength(2)
  })

  it("ticks the line whose text matches, and leaves a changed one alone", () => {
    const tick = (taskText: string) =>
      applyOutbox(copy, [
        queued({
          kind: "task.toggle",
          url: `/api/notes/${NOTE}`,
          body: { taskIndex: 1, taskCompleted: true, taskText },
        }),
      ]).notes[0]?.content
    expect(tick("hai")).toBe("- [ ] một\n- [x] hai")
    expect(tick("ba")).toBe("- [ ] một\n- [ ] hai")
  })

  it("leaves out a write the server refused", () => {
    expect(applyOutbox(copy, [queued({ state: "failed" })]).notes).toHaveLength(1)
  })
})

describe("answerFromCopy", () => {
  it("lists, searches and opens notes", () => {
    expect(ask("/api/notes?search=hai")).toMatchObject({ ok: true, filteredTotal: 1 })
    expect(ask("/api/notes?search=zzz")).toMatchObject({ memos: [], filteredTotal: 0 })
    expect(ask(`/api/notes/${NOTE}`)).toMatchObject({ memo: { id: NOTE } })
  })

  it("has no answer, rather than an empty one, for what is not in the copy", () => {
    for (const path of [
      "/api/notes?filter=trash",
      `/api/notes/${KEY}`,
      "/api/notes/inbox",
      "/api/notes/goals",
      "/api/notes/people?archived=1",
    ]) {
      expect(ask(path)).toBeNull()
    }
  })

  it("answers a queued note with its final id", () => {
    expect(answerForQueued(queued({}), copy)).toMatchObject({ queued: true, memo: { id: KEY } })
  })
})
