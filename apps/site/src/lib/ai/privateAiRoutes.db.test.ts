/**
 * Routes that put the owner's private text into a prompt: nothing may reach the
 * provider while "Allow AI to read my private notes" is off, and a note in a
 * locked Space never does. The provider is a fake `fetch`.
 */
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test"
import { db } from "@anh-pw/db"
import { aiUsage } from "@anh-pw/db/schema"
import { and, eq, gte } from "drizzle-orm"
import { POST as promotePost } from "../../pages/api/agent/notes/[id]/promote"
import { POST as draftPost } from "../../pages/api/dash/ai/draft-from-note"
import { POST as coachPost } from "../../pages/api/notes/journal/coach"
import {
  createMemo,
  createSpace,
  deleteMemoWithOutcome,
  getRegisteredSpaces,
  saveRegisteredSpaces,
} from "../models/memos"
import { getNotesSettings, updateNotesSettings } from "../notes/settings"

const RUN = `privai${Date.now()}`
const STARTED = new Date()
const LOCKED = `${RUN}-locked`
const realFetch = globalThis.fetch
const savedKey = process.env.AI_API_KEY
const savedToken = process.env.MANAGEMENT_API_TOKEN
let allowPrivate = false
let sent: string[] = []
let openId = ""
let lockedId = ""

beforeAll(async () => {
  allowPrivate = (await getNotesSettings()).ai.allowPrivate
  process.env.AI_API_KEY = "test-key"
  process.env.MANAGEMENT_API_TOKEN = `token-${RUN}`
  await createSpace(LOCKED, true)
  openId = (await createMemo({ content: `Open ${RUN}` })).id
  lockedId = (await createMemo({ content: `Locked ${RUN}`, space: LOCKED })).id
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    sent.push(String(init?.body ?? ""))
    return Response.json({
      choices: [
        {
          message: {
            role: "assistant",
            content: JSON.stringify({
              title: "T",
              body: "B",
              patterns: ["p"],
              questions: ["q"],
            }),
          },
          finish_reason: "stop",
        },
      ],
    })
  }) as typeof fetch
})

beforeEach(() => {
  sent = []
})

afterAll(async () => {
  globalThis.fetch = realFetch
  if (savedKey === undefined) delete process.env.AI_API_KEY
  else process.env.AI_API_KEY = savedKey
  if (savedToken === undefined) delete process.env.MANAGEMENT_API_TOKEN
  else process.env.MANAGEMENT_API_TOKEN = savedToken
  await updateNotesSettings({ ai: { allowPrivate } })
  for (const id of [openId, lockedId]) await deleteMemoWithOutcome(id, { permanent: true })
  const spaces = await getRegisteredSpaces()
  await saveRegisteredSpaces(spaces.filter((space) => space.name !== LOCKED))
  await db.delete(aiUsage).where(and(gte(aiUsage.createdAt, STARTED), eq(aiUsage.feature, "chat")))
})

function post(handler: typeof coachPost, body: unknown): Promise<Response> {
  const request = new Request("http://localhost/api/x", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/x-ndjson" },
    body: JSON.stringify(body),
  })
  return handler({ request, locals: { isAdmin: true } } as unknown as Parameters<
    typeof coachPost
  >[0]) as Promise<Response>
}

const coach = { horizon: "day", periodKey: "2043-03-10", draftBody: `Dear diary ${RUN}` }

test("with the switch off, both answer 403 with a code and send nothing", async () => {
  await updateNotesSettings({ ai: { allowPrivate: false } })
  const coached = await post(coachPost, coach)
  expect(coached.status).toBe(403)
  expect(await coached.json()).toMatchObject({ ok: false, code: "ai_consent" })

  const drafted = await post(draftPost, { memoId: openId, stream: true })
  expect(drafted.status).toBe(403)
  const body = await drafted.json()
  expect(body).toMatchObject({ ok: false, code: "ai_consent" })
  expect(body.error).toContain("Allow AI to read my private notes")
  expect(sent).toHaveLength(0)
})

test("with the switch on, a locked note is still refused and the others work", async () => {
  await updateNotesSettings({ ai: { allowPrivate: true } })
  const locked = await post(draftPost, { memoId: lockedId })
  expect(locked.status).toBe(403)
  expect(await locked.json()).toMatchObject({ ok: false, code: "locked_space" })
  expect(sent).toHaveLength(0)

  expect((await post(coachPost, coach)).status).toBe(200)
  expect(sent.join()).toContain(`Dear diary ${RUN}`)
  const drafted = await post(draftPost, { memoId: openId, captureScreenshot: "never" })
  expect(await drafted.text()).toContain("result")
  expect(sent.join()).toContain(`Open ${RUN}`)
})

test("promoting a note with useAi through the agent API follows the same two rules", async () => {
  // The provider answers with an error here, so a missing check cannot create a post.
  const working = globalThis.fetch
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    sent.push(String(init?.body ?? ""))
    return new Response("no", { status: 400 })
  }) as typeof fetch
  const promote = async (id: string) => {
    const url = new URL(`http://localhost/api/agent/notes/${id}/promote`)
    const request = new Request(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer token-${RUN}` },
      body: JSON.stringify({ useAi: true }),
    })
    return (await promotePost({ request, url, params: { id }, locals: {} } as unknown as Parameters<
      typeof promotePost
    >[0])) as Response
  }
  try {
    await updateNotesSettings({ ai: { allowPrivate: false } })
    expect((await promote(openId)).status).toBe(403)
    await updateNotesSettings({ ai: { allowPrivate: true } })
    expect((await promote(lockedId)).status).toBe(403)
    expect(sent).toHaveLength(0)
    expect((await promote(openId)).status).toBe(502)
    expect(sent.length).toBeGreaterThan(0)
  } finally {
    globalThis.fetch = working
  }
})
