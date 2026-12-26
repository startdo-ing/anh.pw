/**
 * What is left of a note in the assistant's conversations, proposals and log once
 * the note is locked, trashed or deleted permanently, against the real local
 * database. Never calls `emptyTrash()` or an unscoped clean-up of conversations:
 * the database is shared, so both are tested through ids.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { db } from "@anh-pw/db"
import {
  assistantActions,
  assistantConversations,
  assistantMessages,
  assistantProposals,
  memos,
} from "@anh-pw/db/schema"
import { eq, inArray, isNotNull, like, sql } from "drizzle-orm"
import { resetAiRateLimits } from "../ai/guard"
import {
  createMemo,
  createSpace,
  deleteMemoWithOutcome,
  deleteSpace,
  getMemoById,
  getRegisteredSpaces,
  purgeMemos,
  saveRegisteredSpaces,
} from "../models/memos"
import { getNotesSettings, updateNotesSettings } from "../notes/settings"
import { getAction, PURGED_NOTE_OP, recordAction, redactOrphanedNoteActions } from "./actionLog"
import { buildHistoryMessages } from "./agent"
import { confirmProposal } from "./proposals"
import { redactOrphanedNoteConversations } from "./purgedNotes"
import { runAssistantTurn } from "./service"
import {
  appendMessages,
  buildThread,
  createConversation,
  createProposal,
  listMessages,
  listProposals,
} from "./store"
import { ASSISTANT_LIMITS } from "./types"

const RUN = `purgetest${Date.now()}`
const SECRET = `SECRET-${RUN}`
const DOOMED_SPACE = `${RUN}-doomed`

const memoIds: string[] = []
const conversationIds: string[] = []
let storedAi: Awaited<ReturnType<typeof getNotesSettings>>["ai"]

async function note(extra: Partial<Parameters<typeof createMemo>[0]> = {}) {
  const memo = await createMemo({ content: `Bank ${SECRET}`, ...extra })
  memoIds.push(memo.id)
  return memo
}

async function newConversation() {
  const conversation = await createConversation()
  conversationIds.push(conversation.id)
  return conversation.id
}

const source = (id: string) => ({ type: "note" as const, id, title: SECRET })

function logged(memoId: string) {
  return recordAction({
    source: RUN,
    tool: "update_note",
    summary: SECRET,
    entityType: "memo",
    entityId: memoId,
    before: { content: SECRET },
    after: { content: SECRET },
    undo: { op: "memo.restore", memoId, fields: ["content"] },
  })
}

/**
 * hello / a sourced answer with two cards / a follow-up from memory with a card that
 * names no note / a stopped turn.
 */
async function talkAbout(memoId: string) {
  const id = await newConversation()
  await appendMessages(id, [
    { role: "user", content: "hello" },
    { role: "assistant", content: "Hi, untouched." },
  ])
  await appendMessages(id, [{ role: "user", content: "what is in my bank note?" }])
  const card = (toolCallId: string, withTarget: boolean) =>
    createProposal({
      conversationId: id,
      toolCallId,
      tool: withTarget ? "add_tags" : "create_note",
      args: { note_id: memoId, text: SECRET },
      preview: {
        summary: SECRET,
        ...(withTarget ? { target: source(memoId) } : {}),
        fields: [{ key: "text", value: SECRET }],
        reason: "untrusted",
        untrusted: true,
      },
    })
  const about = await card("call_1", true)
  const declined = await card("call_2", true)
  await db
    .update(assistantProposals)
    .set({ status: "declined" })
    .where(eq(assistantProposals.id, declined.id))
  await appendMessages(id, [
    {
      role: "assistant",
      content: `Looking for ${SECRET}`,
      toolCalls: [
        { id: "call_0", name: "get_note", arguments: JSON.stringify({ q: SECRET }) },
        { id: "call_1", name: "add_tags", arguments: JSON.stringify({ q: SECRET }) },
      ],
    },
    {
      role: "tool",
      toolCallId: "call_0",
      toolName: "get_note",
      content: SECRET,
      meta: { sources: [source(memoId)], untrusted: true },
    },
    {
      role: "tool",
      toolCallId: "call_1",
      toolName: "add_tags",
      content: "{}",
      meta: { proposalId: about.id },
    },
    { role: "assistant", content: `It says ${SECRET}`, meta: { sources: [source(memoId)] } },
  ])
  await appendMessages(id, [{ role: "user", content: "say that again, shorter" }])
  const copied = await card("call_1", false)
  await appendMessages(id, [
    {
      role: "assistant",
      content: "",
      toolCalls: [{ id: "call_1", name: "create_note", arguments: JSON.stringify({ q: SECRET }) }],
    },
    {
      role: "tool",
      toolCallId: "call_1",
      toolName: "create_note",
      content: "{}",
      meta: { proposalId: copied.id },
    },
    { role: "assistant", content: `In short: ${SECRET}` },
    { role: "user", content: "and?" },
    { role: "assistant", content: "", meta: { stopped: true } },
  ])
  return { id, about: about.id, declined: declined.id, copied: copied.id }
}

async function everythingStored(conversationId: string): Promise<string> {
  return JSON.stringify([
    await listMessages(conversationId),
    await listProposals(conversationId),
    await buildThread(conversationId),
  ])
}

async function expectRedacted(talk: Awaited<ReturnType<typeof talkAbout>>, memoId: string) {
  const all = await everythingStored(talk.id)
  expect(all).not.toContain(SECRET)
  expect(all).not.toContain(memoId)

  // The thread still loads: every question, the tools that ran, the cards and the markers.
  const thread = await buildThread(talk.id)
  expect(thread.map((turn) => turn.question)).toEqual([
    "hello",
    "what is in my bank note?",
    "say that again, shorter",
    "and?",
  ])
  expect(thread[0].answer?.content).toBe("Hi, untouched.")
  expect(thread[1].answer).toMatchObject({ sources: [] })
  expect(thread[1].answer?.content).toContain("not available any more")
  expect(thread[1].steps.map((step) => step.tool)).toEqual(["get_note", "add_tags"])
  expect(thread[2].answer?.content).toContain("not available any more")
  expect(thread[2].proposals).toHaveLength(1)
  expect(thread[3].answer).toMatchObject({ content: "", stopped: true })

  // The history can still be replayed: calls keep their results, the gate stays shut.
  const rows = await listMessages(talk.id)
  expect(rows.some((row) => row.meta.untrusted)).toBe(true)
  expect(buildHistoryMessages(rows, ASSISTANT_LIMITS).map((message) => message.role)).toEqual(
    "user assistant user assistant tool tool assistant user assistant tool assistant user".split(
      " ",
    ) as never,
  )

  for (const id of [talk.about, talk.copied]) {
    const outcome = await confirmProposal(id)
    expect(outcome).toMatchObject({
      ok: false,
      code: "already_resolved",
      proposal: { status: "failed", preview: { fields: [], reason: "untrusted", untrusted: true } },
    })
    expect(!outcome.ok && outcome.error).toContain("deleted permanently")
  }
  const declined = (await listProposals(talk.id)).find((entry) => entry.id === talk.declined)
  expect(declined).toMatchObject({ status: "declined", error: null, args: {} })
}

/** Holds the lock an undo of this action would hold, for as long as `work` runs. */
function whileUndoing<T>(actionId: string, work: () => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx
      .select({ id: assistantActions.id })
      .from(assistantActions)
      .where(eq(assistantActions.id, actionId))
      .for("update")
    return work()
  })
}

/** Writes a note on its own connection, as an undo handler does. Gives up instead of hanging. */
function writeAsUndo(memoId: string, values: Partial<typeof memos.$inferInsert>) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local lock_timeout = '1500ms'`)
    await tx.update(memos).set(values).where(eq(memos.id, memoId))
  })
}

beforeAll(async () => {
  storedAi = (await getNotesSettings()).ai
  resetAiRateLimits()
})

afterAll(async () => {
  await updateNotesSettings({ ai: storedAi })
  for (const id of memoIds) await deleteMemoWithOutcome(id, { permanent: true })
  await db.delete(assistantActions).where(like(assistantActions.source, `${RUN}%`))
  if (conversationIds.length > 0) {
    await db
      .delete(assistantConversations)
      .where(inArray(assistantConversations.id, conversationIds))
  }
  const spaces = await getRegisteredSpaces()
  await saveRegisteredSpaces(spaces.filter((space) => !space.name.startsWith(RUN)))
})

describe("replaying a conversation about a note that is gone (db)", () => {
  async function replay(conversationId: string): Promise<string> {
    await updateNotesSettings({ ai: { allowPrivate: true } })
    let sent = ""
    const result = await runAssistantTurn({
      conversationId,
      text: "and now?",
      locale: "en",
      callModel: async (options) => {
        sent = JSON.stringify(options.messages)
        return { content: "Fine.", toolCalls: [], finishReason: "stop", usage: null }
      },
    })
    if (!result.ok) throw new Error(result.error)
    return sent
  }

  test("an answer given from memory is not sent once the note is in the trash", async () => {
    const memo = await note()
    const talk = await talkAbout(memo.id)
    expect(await replay(talk.id)).toContain(`In short: ${SECRET}`)
    await deleteMemoWithOutcome(memo.id)
    const sent = await replay(talk.id)
    expect(sent).not.toContain(SECRET)
    expect(sent).toContain("say that again, shorter")
    expect(sent).toContain("Hi, untouched.")
  })

  test("nor when the turn that read the note is older than the loaded history", async () => {
    const memo = await note()
    const id = await newConversation()
    await appendMessages(id, [
      { role: "user", content: "what is in my bank note?" },
      { role: "assistant", content: "It says…", meta: { sources: [source(memo.id)] } },
    ])
    await db.insert(assistantMessages).values(
      Array.from({ length: 2000 }, (_, index) => ({
        conversationId: id,
        role: index % 2 === 0 ? ("user" as const) : ("assistant" as const),
        content: index % 2 === 0 ? "again" : SECRET,
      })),
    )
    expect(await replay(id)).toContain(SECRET)
    await deleteMemoWithOutcome(memo.id)
    expect(await replay(id)).not.toContain(SECRET)
  })
})

describe("deleting a note permanently (db)", () => {
  test("clears conversations, cards and log, alone and with its Space", async () => {
    await createSpace(DOOMED_SPACE)
    const other = await note()
    const erase = [
      (id: string) => deleteMemoWithOutcome(id, { permanent: true }),
      () => deleteSpace(DOOMED_SPACE, true),
    ]
    for (const run of erase) {
      const memo = await note({ space: DOOMED_SPACE })
      const talk = await talkAbout(memo.id)
      const unrelated = await talkAbout(other.id)
      const before = await everythingStored(unrelated.id)
      const action = await logged(memo.id)
      await db
        .update(assistantActions)
        .set({ status: "undo_failed", undoError: `Undo failed: ${SECRET}` })
        .where(eq(assistantActions.id, action.id))

      await run(memo.id)
      expect(await getMemoById(memo.id)).toBeNull()
      await expectRedacted(talk, memo.id)
      expect(await everythingStored(unrelated.id)).toBe(before)
      expect(await getAction(action.id)).toMatchObject({
        undoError: null,
        undo: { op: PURGED_NOTE_OP },
      })
      expect(JSON.stringify(await getAction(action.id))).not.toContain(SECRET)
    }
  })

  test("the daily job does the same for notes that went earlier", async () => {
    const memo = await note()
    const talk = await talkAbout(memo.id)
    const alive = await talkAbout((await note()).id)
    const before = await everythingStored(alive.id)
    const action = await logged(memo.id)
    await db
      .update(assistantActions)
      .set({ undo: { op: PURGED_NOTE_OP }, undoError: SECRET })
      .where(eq(assistantActions.id, action.id))
    await db.delete(memos).where(eq(memos.id, memo.id))

    expect(await redactOrphanedNoteConversations([talk.id, alive.id])).toBe(1)
    await expectRedacted(talk, memo.id)
    expect(await everythingStored(alive.id)).toBe(before)
    expect(await redactOrphanedNoteConversations([talk.id, alive.id])).toBe(0)

    await redactOrphanedNoteActions()
    expect((await getAction(action.id))?.undoError).toBeNull()
  })

  test("an undo that is running can still write the note: no lock is taken against it", async () => {
    await createSpace(DOOMED_SPACE)
    const memo = await note({ space: DOOMED_SPACE })
    const action = await logged(memo.id)
    let deleting: Promise<void> | undefined
    try {
      await whileUndoing(action.id, async () => {
        deleting = deleteSpace(DOOMED_SPACE, true)
        await Bun.sleep(400)
        await writeAsUndo(memo.id, { isPinned: true })
      })
    } finally {
      await deleting
    }
    expect(await getMemoById(memo.id)).toBeNull()
    expect(JSON.stringify(await getAction(action.id))).not.toContain(SECRET)
  })

  test("a note an undo restores meanwhile survives with its log; others are left alone", async () => {
    const inTrash = isNotNull(memos.deletedAt)
    const [restored, doomed, late] = [await note(), await note(), await note()]
    for (const memo of [restored, doomed, late]) await deleteMemoWithOutcome(memo.id)
    const [keptAction, lateAction] = [await logged(restored.id), await logged(late.id)]

    let purging: Promise<string[]> | undefined
    try {
      await whileUndoing(keptAction.id, async () => {
        purging = purgeMemos([restored.id, doomed.id], inTrash)
        await Bun.sleep(300)
        await writeAsUndo(restored.id, { deletedAt: null })
      })
    } finally {
      await purging
    }
    expect(await purging).toEqual([doomed.id])
    expect(await getMemoById(restored.id)).toMatchObject({ deletedAt: null })
    expect((await getAction(keptAction.id))?.summary).toBe(SECRET)
    // In the trash, but not among the ids whose traces were cleared.
    expect(await getMemoById(late.id)).not.toBeNull()
    expect((await getAction(lateAction.id))?.summary).toBe(SECRET)
  })
})
