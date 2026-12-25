import { afterAll, describe, expect, test } from "bun:test"
import { db } from "@anh-pw/db"
import { assistantActions } from "@anh-pw/db/schema"
import { inArray } from "drizzle-orm"
import { getAction } from "../assistant/actionLog"
import {
  countMemos,
  createMemo,
  createSpace,
  deleteMemoWithOutcome,
  deleteSpace,
  getMemoById,
  listMemos,
  setSpaceLocked,
} from "../models/memos"
import {
  createPerson,
  deletePerson,
  deleteScheduleItem,
  getScheduleItemById,
  listScheduleItemsWithPeople,
} from "../models/relationships"
import { listMemosForAutomation } from "../notes/privateScope"
import { fileInboxItem, sanitizeFilingDecision, trashInboxItem, undoInboxActions } from "./filing"
import { buildInboxSource, inboxMetadata, isInboxMemo, readInboxSource } from "./model"
import { captureToInbox, countInboxItems, getInboxMemo, listInboxItems } from "./service"

const RUN = `inboxtest${Date.now()}`
const SPACE = `${RUN}-space`
const LOCKED = `${RUN}-locked`
const memoIds: string[] = []
const scheduleIds: string[] = []
const personIds: string[] = []
const spaces: string[] = []

function mustOk<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result)}`)
  return result as Extract<T, { ok: true }>
}

async function capture(text: string, kind: Parameters<typeof buildInboxSource>[0] = "share") {
  const result = mustOk(await captureToInbox({ kind, content: `${text} #${RUN}` }))
  memoIds.push(result.memo.id)
  return result.memo
}

afterAll(async () => {
  for (const id of scheduleIds) await deleteScheduleItem(id).catch(() => {})
  for (const id of memoIds) await deleteMemoWithOutcome(id, { permanent: true }).catch(() => {})
  for (const id of personIds) await deletePerson(id).catch(() => {})
  for (const space of spaces) await deleteSpace(space).catch(() => {})
  const entityIds = [...memoIds, ...scheduleIds]
  if (entityIds.length > 0) {
    await db.delete(assistantActions).where(inArray(assistantActions.entityId, entityIds))
  }
})

describe("listMemos inbox option (db)", () => {
  test("inbox notes are left out by default, returned by only/include, and shown in the trash", async () => {
    const filed = await createMemo({ content: `filed note #${RUN}` })
    const waiting = await createMemo({
      content: `waiting note #${RUN}`,
      metadata: inboxMetadata(buildInboxSource("email", { from: "a@b.co" })),
    })
    const cleared = await createMemo({
      content: `cleared note #${RUN}`,
      metadata: { inbox: false, source: buildInboxSource("share") },
    })
    const odd = await createMemo({ content: `odd flag #${RUN}`, metadata: { inbox: "true" } })
    memoIds.push(filed.id, waiting.id, cleared.id, odd.id)

    const ids = async (options: Parameters<typeof listMemos>[0]) =>
      (await listMemos({ tag: RUN, limit: 50, ...options })).map((memo) => memo.id).sort()

    expect(await ids({})).toEqual([filed.id, cleared.id, odd.id].sort())
    expect(await ids({ inbox: "only" })).toEqual([waiting.id])
    expect(await ids({ inbox: "include" })).toEqual(
      [filed.id, waiting.id, cleared.id, odd.id].sort(),
    )
    expect(await countMemos({ tag: RUN })).toBe(3)
    expect(await countMemos({ tag: RUN, inbox: "only" })).toBe(1)
    expect(await countMemos({ tag: RUN, inbox: "include" })).toBe(4)
    // Search and task lists follow the same rule.
    expect(await ids({ search: "waiting note" })).toEqual([])
    expect(await ids({ search: "waiting note", inbox: "only" })).toEqual([waiting.id])

    // The automated readers pass the option through.
    const automated = await listMemosForAutomation({ tag: RUN, inbox: "only", limit: 50 })
    expect(automated.map((memo) => memo.id)).toEqual([waiting.id])

    // A deleted inbox note is visible in the trash, where it can be restored.
    await deleteMemoWithOutcome(waiting.id)
    expect(await ids({ onlyDeleted: true })).toEqual([waiting.id])
    expect(await ids({ inbox: "only" })).toEqual([])
  })
})

describe("capture, file, undo (db)", () => {
  test("a capture lands in the Inbox with its source and is logged", async () => {
    const result = mustOk(
      await captureToInbox({
        kind: "clipper",
        content: `[Example](https://example.com/a) #${RUN}`,
        url: "https://example.com/a",
        title: "Example\r\nX-Injected: 1",
        // A caller cannot smuggle its own flag or source in.
        metadata: { inbox: false, source: { kind: "api" }, custom: { keep: "me" } },
      }),
    )
    memoIds.push(result.memo.id)
    expect(result.inInbox).toBe(true)
    expect(result.memo.visibility).toBe("private")
    expect(isInboxMemo(result.memo)).toBe(true)
    expect(readInboxSource(result.memo.metadata)).toMatchObject({
      kind: "clipper",
      url: "https://example.com/a",
      title: "Example X-Injected: 1",
    })
    expect(result.memo.metadata?.custom).toEqual({ keep: "me" })
    expect((await getAction(result.actionId))?.source).toBe("capture")

    const listing = await listInboxItems({ q: RUN })
    const item = listing.items.find((entry) => entry.id === result.memo.id)
    expect(item?.source?.kind).toBe("clipper")
    expect(item?.link?.host).toBe("example.com")
    expect(item?.suggestion.kind).toBe("link")
    expect(listing.waiting).toBeGreaterThanOrEqual(1)
    expect(await countInboxItems()).toBe(listing.waiting)

    expect((await listInboxItems({ q: RUN, source: "email" })).items).toEqual([])
    expect((await listInboxItems({ q: RUN, source: "clipper" })).total).toBeGreaterThanOrEqual(1)
  })

  test("empty captures are refused", async () => {
    const result = await captureToInbox({ kind: "share", content: " \n\u0000 " })
    expect(result.ok).toBe(false)
  })

  test("filing applies the decision, logs it, and undo puts the item back", async () => {
    spaces.push(SPACE)
    await createSpace(SPACE)
    const person = await createPerson({ name: `Person ${RUN}` })
    personIds.push(person.id)
    const memo = await capture("Họp phụ huynh lúc 9h sáng mai")

    const filed = mustOk(
      await fileInboxItem(memo.id, {
        space: SPACE,
        tags: ["school", "#family", "bad tag"],
        due: { date: "2026-12-31", time: "09:00" },
        personIds: [person.id, "not-a-uuid"],
        event: { title: "Họp phụ huynh", date: "2026-12-31", time: "09:00" },
        isPinned: true,
        visibility: "public",
      }),
    )
    expect(filed.actionIds).toHaveLength(2)
    expect(filed.space).toBe(SPACE)

    const after = await getMemoById(memo.id)
    expect(isInboxMemo(after)).toBe(false)
    expect(after?.space).toBe(SPACE)
    expect(after?.visibility).toBe("private")
    expect(after?.isPinned).toBe(false)
    expect(after?.metadata?.tags).toEqual(expect.arrayContaining([RUN, "school", "family"]))
    expect(after?.metadata?.tags).not.toContain("bad tag")
    expect(after?.metadata?.task).toMatchObject({
      enabled: true,
      status: "todo",
      dueAt: "2026-12-31T02:00:00.000Z",
      dueHasTime: true,
    })
    expect(after?.content).toContain(`[[person:${person.id} "Person ${RUN}"]]`)
    expect(readInboxSource(after?.metadata)?.kind).toBe("share")
    // Out of the Inbox, into the ordinary lists.
    expect(await getInboxMemo(memo.id)).toBeNull()
    expect((await listMemos({ space: SPACE })).map((m) => m.id)).toEqual([memo.id])

    const events = (await listScheduleItemsWithPeople()).filter(
      (item) => item.title === "Họp phụ huynh" && item.dateStr === "2026-12-31",
    )
    expect(events).toHaveLength(1)
    scheduleIds.push(events[0].id)
    expect(events[0].startTime).toBe("09:00")
    expect(events[0].attendees.map((a) => a.id)).toEqual([person.id])
    expect((await getAction(filed.actionIds[0]))?.source).toBe("inbox")

    // Filing twice is refused: it is no longer an Inbox item.
    expect((await fileInboxItem(memo.id, {})).ok).toBe(false)

    expect(await undoInboxActions(filed.actionIds)).toEqual({ ok: true })
    const restored = await getMemoById(memo.id)
    expect(isInboxMemo(restored)).toBe(true)
    expect(restored?.space).toBeNull()
    expect(restored?.content).toBe(memo.content)
    expect(restored?.metadata?.task).toBeUndefined()
    expect(await getScheduleItemById(events[0].id)).toBeNull()
    expect((await listMemos({ space: SPACE })).length).toBe(0)
  })

  test("an empty decision just files the note", async () => {
    const memo = await capture("Một ý tưởng")
    const filed = mustOk(await fileInboxItem(memo.id, null))
    expect(filed.actionIds).toHaveLength(1)
    const after = await getMemoById(memo.id)
    expect(isInboxMemo(after)).toBe(false)
    expect(after?.space).toBeNull()
    expect(after?.metadata?.task).toBeUndefined()
  })

  test("a locked Space is refused and the item stays in the Inbox", async () => {
    spaces.push(LOCKED)
    await createSpace(LOCKED)
    await setSpaceLocked(LOCKED, true)
    const memo = await capture("Bí mật")
    const result = await fileInboxItem(memo.id, { space: LOCKED })
    expect(result).toMatchObject({ ok: false, code: "locked_space" })
    expect(isInboxMemo(await getMemoById(memo.id))).toBe(true)
    // Locked Spaces are never offered either.
    expect((await listInboxItems()).spaces).not.toContain(LOCKED)
  })

  test("delete moves to the trash and undo brings it back", async () => {
    const memo = await capture("Xoá tôi đi")
    const trashed = mustOk(await trashInboxItem(memo.id))
    expect((await getMemoById(memo.id))?.deletedAt).not.toBeNull()
    expect(await getInboxMemo(memo.id)).toBeNull()
    expect(await undoInboxActions(trashed.actionIds)).toEqual({ ok: true })
    expect(isInboxMemo(await getInboxMemo(memo.id))).toBe(true)
  })

  test("unknown ids and notes that are not in the Inbox are refused", async () => {
    const plain = await createMemo({ content: `plain #${RUN}` })
    memoIds.push(plain.id)
    expect((await fileInboxItem(plain.id, {})).ok).toBe(false)
    expect((await trashInboxItem(plain.id)).ok).toBe(false)
    expect((await fileInboxItem("00000000-0000-4000-8000-000000000000", {})).ok).toBe(false)
    expect((await fileInboxItem("'; DROP TABLE memos; --", {})).ok).toBe(false)
  })
})

test("sanitizeFilingDecision drops everything it does not know", () => {
  expect(
    sanitizeFilingDecision({
      space: "  Work\nSpace  ",
      tags: ["a", "A", "#b", 3, "", "c d"],
      due: { date: "2026-02-30" },
      personIds: [
        "x",
        "11111111-1111-4111-8111-111111111111",
        "11111111-1111-4111-8111-111111111111",
      ],
      task: "yes",
      event: { title: " ", date: "2026-12-31" },
      content: "overwrite",
      visibility: "public",
    }),
  ).toEqual({
    space: "Work Space",
    tags: ["a", "b"],
    personIds: ["11111111-1111-4111-8111-111111111111"],
  })
  expect(sanitizeFilingDecision("nope")).toEqual({})
  expect(sanitizeFilingDecision({ space: "inbox" }).space).toBe("inbox")
})
