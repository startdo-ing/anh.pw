import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { db } from "@anh-pw/db"
import { calendarFeedTokens } from "@anh-pw/db/schema"
import {
  getFeedStatus,
  hashFeedToken,
  revokeFeedToken,
  rotateFeedToken,
  verifyFeedToken,
} from "./feedToken"

/** The feed has one row for the whole app: keep the developer's own and put it back. */
let saved: (typeof calendarFeedTokens.$inferSelect)[] = []

describe("feed token (db)", () => {
  beforeAll(async () => {
    saved = await db.select().from(calendarFeedTokens)
    await db.delete(calendarFeedTokens)
  })

  afterAll(async () => {
    await db.delete(calendarFeedTokens)
    if (saved.length > 0) await db.insert(calendarFeedTokens).values(saved)
  })

  test("no feed until one is created", async () => {
    expect(await getFeedStatus()).toEqual({
      active: false,
      hint: "",
      createdAt: null,
      lastUsedAt: null,
      useCount: 0,
    })
    expect(await verifyFeedToken("a".repeat(43))).toBe(false)
    expect(await revokeFeedToken()).toBe(false)
  })

  test("creating stores only a hash; the token works and its use is counted", async () => {
    const { token, status } = await rotateFeedToken()
    expect(status).toMatchObject({ active: true, hint: token.slice(-4), useCount: 0 })
    const rows = await db.select().from(calendarFeedTokens)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.tokenHash).toBe(hashFeedToken(token))
    expect(JSON.stringify(rows)).not.toContain(token)

    expect(await verifyFeedToken(token)).toBe(true)
    expect(await verifyFeedToken(token)).toBe(true)
    const after = await getFeedStatus()
    expect(after.useCount).toBe(2)
    expect(after.lastUsedAt).not.toBeNull()
    expect(JSON.stringify(after)).not.toContain(token)
  })

  test("rotating makes the old address stop working at once", async () => {
    const first = await rotateFeedToken()
    const second = await rotateFeedToken()
    expect(second.token).not.toBe(first.token)
    expect(await verifyFeedToken(first.token)).toBe(false)
    expect(await verifyFeedToken(second.token)).toBe(true)
    expect(await db.select().from(calendarFeedTokens)).toHaveLength(1)
  })

  test("revoking switches the feed off", async () => {
    const { token } = await rotateFeedToken()
    expect(await revokeFeedToken()).toBe(true)
    expect(await verifyFeedToken(token)).toBe(false)
    expect((await getFeedStatus()).active).toBe(false)
  })

  test("malformed tokens are refused without touching the database", async () => {
    await rotateFeedToken()
    for (const bad of ["", "../../etc/passwd", "a".repeat(500), "%00", null, undefined, 1]) {
      expect(await verifyFeedToken(bad)).toBe(false)
    }
    expect((await getFeedStatus()).useCount).toBe(0)
  })
})
