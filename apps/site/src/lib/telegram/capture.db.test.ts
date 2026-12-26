import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { db } from "@anh-pw/db"
import { assistantActions } from "@anh-pw/db/schema"
import { inArray } from "drizzle-orm"
import { isInboxMemo, readInboxSource } from "../inbox/model"
import { deleteMemoWithOutcome, deleteSpace, listMemos, type MemoItem } from "../models/memos"
import { getNotesSettings, updateNotesSettings } from "../notes/settings"
import { handleTelegramCaptureMessage, type TelegramIncomingMessage } from "./capture"

const RUN = `tgtest${Date.now()}`
const SPACE = `${RUN}space`
const realFetch = globalThis.fetch
const sent: string[] = []
let transcriptions = 0
const ENV = ["TELEGRAM_BOT_TOKEN", "AI_API_KEY", "AI_TRANSCRIPTION_ENDPOINT"] as const
const savedEnv = ENV.map((key) => process.env[key])
let previous: { telegramToInbox: boolean; inboxEnabled: boolean; allowPrivate: boolean }
let messageId = 1

function message(text: string): TelegramIncomingMessage {
  messageId += 1
  return { message_id: messageId, chat: { id: 42 }, from: { id: 42, first_name: "Anh\nX" }, text }
}

async function find(marker: string): Promise<MemoItem> {
  const rows = await listMemos({ search: marker, inbox: "include", limit: 5 })
  if (rows.length !== 1) throw new Error(`expected one note for ${marker}, found ${rows.length}`)
  return rows[0]
}

beforeAll(async () => {
  const settings = await getNotesSettings()
  previous = {
    telegramToInbox: settings.capture.telegramToInbox,
    inboxEnabled: settings.inbox.enabled,
    allowPrivate: settings.ai.allowPrivate,
  }
  await updateNotesSettings({ capture: { telegramToInbox: true }, inbox: { enabled: true } })
  // Telegram is never reached: replies are recorded here.
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.includes("/getFile")) {
      return Response.json({ ok: true, result: { file_path: "voice/a.ogg" } })
    }
    if (url.includes("api.telegram.org/file/")) return new Response("audio")
    if (url.startsWith("http://transcribe.fake.test")) {
      transcriptions += 1
      return Response.json({ text: `Lời nói ${RUN}h` })
    }
    if (url.includes("api.telegram.org")) {
      sent.push(String(init?.body ?? ""))
      return Response.json({ ok: true, result: {} })
    }
    return realFetch(input, init)
  }) as typeof fetch
})

afterAll(async () => {
  globalThis.fetch = realFetch
  ENV.forEach((key, index) => {
    if (savedEnv[index] === undefined) delete process.env[key]
    else process.env[key] = savedEnv[index]
  })
  await updateNotesSettings({
    ai: { allowPrivate: previous.allowPrivate },
    capture: { telegramToInbox: previous.telegramToInbox },
    inbox: { enabled: previous.inboxEnabled },
  })
  const memos = await listMemos({ search: RUN, inbox: "include", limit: 50 })
  for (const memo of memos) await deleteMemoWithOutcome(memo.id, { permanent: true })
  const ids = memos.map((memo) => memo.id)
  if (ids.length > 0) {
    await db.delete(assistantActions).where(inArray(assistantActions.entityId, ids))
  }
  await deleteSpace(SPACE).catch(() => {})
})

describe("Telegram capture → Inbox (db, Telegram mocked)", () => {
  test("plain text goes to the Inbox, stamped with its source", async () => {
    await handleTelegramCaptureMessage(message(`Ý tưởng bất chợt ${RUN}a`))
    const memo = await find(`${RUN}a`)
    expect(isInboxMemo(memo)).toBe(true)
    expect(memo.visibility).toBe("private")
    expect(readInboxSource(memo.metadata)).toMatchObject({ kind: "telegram", from: "Anh X" })
    expect(await listMemos({ search: `${RUN}a`, limit: 5 })).toHaveLength(0)
  })

  test("a message that names a Space goes straight there, still stamped", async () => {
    await handleTelegramCaptureMessage(message(`Ghi chú công việc ${RUN}b space:${SPACE}`))
    const memo = await find(`${RUN}b`)
    expect(isInboxMemo(memo)).toBe(false)
    expect(memo.space).toBe(SPACE)
    expect(readInboxSource(memo.metadata)?.kind).toBe("telegram")
  })

  test("#public and maturity hints keep their old destination", async () => {
    await handleTelegramCaptureMessage(message(`Công khai ${RUN}c #public`))
    const published = await find(`${RUN}c`)
    expect(published.visibility).toBe("public")
    expect(isInboxMemo(published)).toBe(false)

    await handleTelegramCaptureMessage(message(`Đã chín ${RUN}d #evergreen`))
    const evergreen = await find(`${RUN}d`)
    expect(evergreen.maturity).toBe("evergreen")
    expect(isInboxMemo(evergreen)).toBe(false)
  })

  test("/task creates a task with its due date and never waits in the Inbox", async () => {
    await handleTelegramCaptureMessage(
      message(`/task Gọi ngân hàng ${RUN}e 2027-03-05 lúc 14:30 !high`),
    )
    const memo = await find(`${RUN}e`)
    expect(isInboxMemo(memo)).toBe(false)
    expect(memo.metadata?.task).toMatchObject({
      enabled: true,
      status: "todo",
      priority: "high",
      dueAt: "2027-03-05T07:30:00.000Z",
      dueHasTime: true,
    })
    expect(readInboxSource(memo.metadata)?.kind).toBe("telegram")
    expect((await listMemos({ search: `${RUN}e`, onlyTasks: true, limit: 5 })).length).toBe(1)
  })

  test("/daily keeps going to the timeline", async () => {
    await handleTelegramCaptureMessage(message(`/daily Hôm nay ${RUN}f`))
    const memo = await find(`${RUN}f`)
    expect(isInboxMemo(memo)).toBe(false)
    expect(memo.metadata?.tags).toContain("daily")
  })

  test("with the switch off, plain text goes to the timeline as before", async () => {
    await updateNotesSettings({ capture: { telegramToInbox: false } })
    await handleTelegramCaptureMessage(message(`Như trước đây ${RUN}g`))
    const memo = await find(`${RUN}g`)
    expect(isInboxMemo(memo)).toBe(false)
    expect(readInboxSource(memo.metadata)?.kind).toBe("telegram")
    await updateNotesSettings({ capture: { telegramToInbox: true } })
  })

  test("a voice note is saved, but transcribed only when AI may read private notes", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "test-token"
    process.env.AI_API_KEY = "test-key"
    process.env.AI_TRANSCRIPTION_ENDPOINT = "http://transcribe.fake.test"
    const voice = (caption: string): TelegramIncomingMessage => {
      const { text: _text, ...rest } = message("")
      return { ...rest, caption, voice: { file_id: "f1", mime_type: "audio/ogg" } }
    }

    await updateNotesSettings({ ai: { allowPrivate: false } })
    await handleTelegramCaptureMessage(voice(`Ghi âm ${RUN}i`))
    expect(transcriptions).toBe(0)
    expect((await find(`${RUN}i`)).content).toContain("not transcribed")
    expect(sent.at(-1)).toContain("Allow AI to read my private notes")
    expect(sent.at(-1)).toContain("/notes/settings?section=ai")

    await updateNotesSettings({ ai: { allowPrivate: true } })
    await handleTelegramCaptureMessage(voice(`Ghi âm ${RUN}j`))
    expect(transcriptions).toBe(1)
    expect((await find(`${RUN}j`)).content).toContain(`Lời nói ${RUN}h`)
  })
})
