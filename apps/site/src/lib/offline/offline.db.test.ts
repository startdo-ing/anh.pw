/** Needs the local database. Creates its own rows and removes them. */
import { afterAll, beforeAll, describe, expect, it } from "bun:test"
import { db } from "@anh-pw/db"
import { offlineWriteKeys } from "@anh-pw/db/schema"
import { inArray } from "drizzle-orm"
import { createMemo, createSpace, deleteMemoWithOutcome, deleteSpace } from "../models/memos"
import { withIdempotency } from "./idempotency"
import { buildOfflineSnapshot } from "./snapshot"
import { IDEMPOTENCY_HEADER } from "./types"

const LOCKED = `Khóa thử ${crypto.randomUUID().slice(0, 8)}`
const TAG = `bimat${crypto.randomUUID().slice(0, 8)}`
const keys: string[] = []
const memoIds: string[] = []

function newKey(): string {
  const key = crypto.randomUUID()
  keys.push(key)
  return key
}

function write(key: string | null, options: { scope?: string; status?: number; log?: string[] }) {
  const request = new Request("https://anh.pw/api/notes", {
    method: "POST",
    headers: key ? { [IDEMPOTENCY_HEADER]: key } : {},
  })
  return withIdempotency(request, {
    scope: options.scope ?? "note.create",
    run: async (id) => {
      options.log?.push("run")
      await Bun.sleep(20)
      return { response: Response.json({ id }, { status: options.status ?? 201 }), entityId: id }
    },
    replay: async (id) => {
      options.log?.push("replay")
      return Response.json({ id })
    },
  })
}

beforeAll(async () => {
  await createSpace(LOCKED, true)
  const memo = await createMemo({
    content: `- [ ] ${TAG} #${TAG}`,
    space: LOCKED,
  } as Parameters<typeof createMemo>[0])
  memoIds.push(memo.id)
})

afterAll(async () => {
  for (const id of memoIds) await deleteMemoWithOutcome(id, { permanent: true })
  await deleteSpace(LOCKED, false)
  if (keys.length) await db.delete(offlineWriteKeys).where(inArray(offlineWriteKeys.key, keys))
})

describe("withIdempotency", () => {
  it("writes once and answers the repeat with the same row", async () => {
    const key = newKey()
    const log: string[] = []
    const first = await write(key, { log })
    const second = await write(key, { log })
    expect(log).toEqual(["run", "replay"])
    expect(await first.json()).toEqual(await second.json())
  })

  it("lets one of two simultaneous requests write", async () => {
    const key = newKey()
    const log: string[] = []
    const answers = await Promise.all([write(key, { log }), write(key, { log })])
    expect(log.filter((entry) => entry === "run")).toHaveLength(1)
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409])
  })

  it("allows the key again after a refused write", async () => {
    const key = newKey()
    const log: string[] = []
    expect((await write(key, { log, status: 422 })).status).toBe(422)
    expect((await write(key, { log })).status).toBe(201)
    expect(log).toEqual(["run", "run"])
  })

  it("refuses a malformed key and a key of another kind of write", async () => {
    expect((await write("abc", {})).status).toBe(400)
    const key = newKey()
    await write(key, {})
    expect((await write(key, { scope: "habit.checkin" })).status).toBe(422)
  })

  it("changes nothing for a request without a key", async () => {
    const log: string[] = []
    await write(null, { log })
    await write(null, { log })
    expect(log).toEqual(["run", "run"])
  })
})

describe("buildOfflineSnapshot", () => {
  it("has nothing of a locked Space: no text, no tag, no name", async () => {
    const text = JSON.stringify(await buildOfflineSnapshot())
    expect(text.length).toBeGreaterThan(100)
    expect(text).not.toContain(TAG)
    expect(text).not.toContain(LOCKED)
  })
})
