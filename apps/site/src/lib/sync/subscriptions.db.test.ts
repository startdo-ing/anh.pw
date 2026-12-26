import { afterAll, describe, expect, test } from "bun:test"
import { db } from "@anh-pw/db"
import { calendarSubscriptions, externalEvents, notifications } from "@anh-pw/db/schema"
import { eq, inArray, like } from "drizzle-orm"
import { DEFAULT_NOTES_SETTINGS } from "../notes/settings/schema"
import { countStoredEvents, listExternalOccurrences } from "./externalEvents"
import { calendarOf, GOOGLE_ICS } from "./ics/fixtures"
import {
  createSubscription,
  deleteSubscription,
  getSubscription,
  isRefreshDue,
  listSubscriptions,
  refreshDueSubscriptions,
  refreshSubscription,
  SUBSCRIPTION_FAILURE_NOTIFY_AT,
  SubscriptionError,
  updateSubscription,
} from "./subscriptions"

const RUN = `e2e-sync-${Date.now()}`
const SECRET_PATH = "/calendar/ical/owner%40example.com/private-0123456789abcdef/basic.ics"
const ADDRESS = `https://calendar.example.com${SECRET_PATH}`
const created: string[] = []

const assertSafe = async (raw: string) => new URL(raw)

function serving(respond: (headers: Record<string, string>) => Response) {
  const seen: Record<string, string>[] = []
  const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>
    seen.push(headers)
    return respond(headers)
  }) as typeof fetch
  return { fetchImpl, seen }
}

async function add(name: string, url = ADDRESS) {
  const subscription = await createSubscription({ name: `${RUN} ${name}`, url, color: 2 })
  created.push(subscription.id)
  return subscription
}

const decemberWindow = { fromDateStr: "2026-12-01", toDateStr: "2026-12-31" }

async function occurrencesOf(id: string, window = decemberWindow) {
  const result = await listExternalOccurrences(window, { includeHidden: true })
  return result.occurrences.filter((occurrence) => occurrence.external.subscriptionId === id)
}

describe("calendar subscriptions (db)", () => {
  afterAll(async () => {
    if (created.length > 0) {
      await db.delete(calendarSubscriptions).where(inArray(calendarSubscriptions.id, created))
    }
    await db.delete(notifications).where(like(notifications.title, `%${RUN}%`))
  })

  test("saving keeps the address out of everything the browser gets", async () => {
    const subscription = await add("secret")
    expect(subscription.host).toBe("calendar.example.com")
    expect(subscription.hint).toBe(".ics")
    const everything = JSON.stringify([subscription, await listSubscriptions()])
    expect(everything).not.toContain("private-0123456789abcdef")
    expect(everything).not.toContain(SECRET_PATH)
    const [row] = await db
      .select({ url: calendarSubscriptions.url })
      .from(calendarSubscriptions)
      .where(eq(calendarSubscriptions.id, subscription.id))
    expect(row?.url).toBe(ADDRESS)
  })

  test("refuses a bad name or address", async () => {
    await expect(createSubscription({ name: "  ", url: ADDRESS })).rejects.toBeInstanceOf(
      SubscriptionError,
    )
    await expect(
      createSubscription({ name: "x", url: "http://calendar.example.com/a.ics" }),
    ).rejects.toBeInstanceOf(SubscriptionError)
    await expect(createSubscription({ name: "x", url: 42 })).rejects.toBeInstanceOf(
      SubscriptionError,
    )
  })

  test("the first refresh stores the events and the validators", async () => {
    const subscription = await add("google")
    const { fetchImpl } = serving(() => new Response(GOOGLE_ICS, { headers: { etag: '"v1"' } }))
    const outcome = await refreshSubscription(subscription.id, { fetchImpl, assertSafe })
    expect(outcome).toEqual({ ok: true, status: "ok", events: 3, removed: 0, truncated: false })
    // Three events and two overridden instances.
    expect(await countStoredEvents(subscription.id)).toBe(5)

    const stored = await getSubscription(subscription.id)
    expect(stored).toMatchObject({ lastStatus: "ok", eventCount: 3, lastErrorCode: null })

    const occurrences = await occurrencesOf(subscription.id)
    expect(
      occurrences
        .filter((o) => o.title.startsWith("Stand-up"))
        .map((o) => [o.occurrenceDateStr, o.startTime, o.endTime]),
    ).toEqual([
      ["2026-12-07", "09:00", "09:30"],
      ["2026-12-09", "09:00", "09:30"],
      ["2026-12-14", "10:00", "10:30"],
      ["2026-12-18", "09:00", "09:30"],
      ["2026-12-21", "09:00", "09:30"],
      ["2026-12-23", "09:00", "09:30"],
      ["2026-12-25", "09:00", "09:30"],
      ["2026-12-28", "09:00", "09:30"],
      ["2026-12-30", "09:00", "09:30"],
    ])
    const holiday = occurrences.find((o) => o.title === "Nghỉ lễ Giáng sinh")
    expect(holiday).toMatchObject({
      isAllDay: true,
      spanStartDateStr: "2026-12-24",
      spanEndDateStr: "2026-12-26",
      scheduleItemId: null,
      personId: null,
      source: "event",
      color: 2,
    })
    expect(holiday?.external.calendarName).toBe(`${RUN} google`)
    // A call at 07:00 UTC is 14:00 in the notes timezone.
    expect(occurrences.find((o) => o.title === "Call with Berlin")).toMatchObject({
      occurrenceDateStr: "2026-12-10",
      startTime: "14:00",
      endTime: "15:30",
    })
  })

  test("the next refresh sends the validators; 304 changes nothing", async () => {
    const subscription = await add("conditional")
    const first = serving(
      () =>
        new Response(GOOGLE_ICS, {
          headers: { etag: '"v7"', "last-modified": "Fri, 25 Dec 2026 01:00:00 GMT" },
        }),
    )
    await refreshSubscription(subscription.id, { fetchImpl: first.fetchImpl, assertSafe })

    const second = serving(() => new Response(null, { status: 304 }))
    const outcome = await refreshSubscription(subscription.id, {
      fetchImpl: second.fetchImpl,
      assertSafe,
    })
    expect(outcome).toEqual({ ok: true, status: "not_modified" })
    expect(second.seen[0]?.["If-None-Match"]).toBe('"v7"')
    expect(second.seen[0]?.["If-Modified-Since"]).toBe("Fri, 25 Dec 2026 01:00:00 GMT")
    expect(await countStoredEvents(subscription.id)).toBe(5)
    expect((await getSubscription(subscription.id))?.lastStatus).toBe("not_modified")

    // "Refresh now" asks for the whole file again.
    const forced = serving(() => new Response(GOOGLE_ICS))
    await refreshSubscription(subscription.id, {
      fetchImpl: forced.fetchImpl,
      assertSafe,
      force: true,
    })
    expect(forced.seen[0]?.["If-None-Match"]).toBeUndefined()
  })

  test("a refresh is an upsert: changed events change, removed events disappear", async () => {
    const subscription = await add("upsert")
    const v1 = calendarOf(
      ["UID:keep", "DTSTART;VALUE=DATE:20261205", "SUMMARY:Stays"],
      ["UID:change", "DTSTART:20261206T030000Z", "DTEND:20261206T040000Z", "SUMMARY:Before"],
      ["UID:drop", "DTSTART;VALUE=DATE:20261207", "SUMMARY:Goes away"],
    )
    const v2 = calendarOf(
      ["UID:keep", "DTSTART;VALUE=DATE:20261205", "SUMMARY:Stays"],
      ["UID:change", "DTSTART:20261208T030000Z", "DTEND:20261208T050000Z", "SUMMARY:After"],
      ["UID:new", "DTSTART;VALUE=DATE:20261209", "SUMMARY:Arrived"],
    )
    const at = (minute: number) => new Date(Date.UTC(2026, 11, 25, 1, minute))
    await refreshSubscription(subscription.id, {
      fetchImpl: serving(() => new Response(v1)).fetchImpl,
      assertSafe,
      now: at(0),
    })
    const idsBefore = await db
      .select({ id: externalEvents.id, uid: externalEvents.uid })
      .from(externalEvents)
      .where(eq(externalEvents.subscriptionId, subscription.id))

    const outcome = await refreshSubscription(subscription.id, {
      fetchImpl: serving(() => new Response(v2)).fetchImpl,
      assertSafe,
      now: at(30),
    })
    expect(outcome).toMatchObject({ ok: true, status: "ok", events: 3, removed: 1 })

    const after = await db
      .select({ id: externalEvents.id, uid: externalEvents.uid, summary: externalEvents.summary })
      .from(externalEvents)
      .where(eq(externalEvents.subscriptionId, subscription.id))
    expect(after.map((row) => row.uid).sort()).toEqual(["change", "keep", "new"])
    expect(after.find((row) => row.uid === "change")?.summary).toBe("After")
    // Same row, updated in place.
    const rowId = (rows: { id: string; uid: string }[], uid: string) =>
      rows.find((row) => row.uid === uid)?.id
    expect(rowId(after, "keep")).toBe(rowId(idsBefore, "keep") as string)
    expect(rowId(after, "change")).toBe(rowId(idsBefore, "change") as string)

    const occurrences = await occurrencesOf(subscription.id)
    expect(occurrences.map((o) => [o.title, o.occurrenceDateStr])).toEqual([
      ["Stays", "2026-12-05"],
      ["After", "2026-12-08"],
      ["Arrived", "2026-12-09"],
    ])
  })

  test("a failed refresh keeps the events and records a reason code, never the address", async () => {
    const subscription = await add("failing")
    await refreshSubscription(subscription.id, {
      fetchImpl: serving(() => new Response(GOOGLE_ICS)).fetchImpl,
      assertSafe,
    })

    const cases: [() => Response, string, number | null][] = [
      [() => new Response("nope", { status: 404 }), "http", 404],
      [() => new Response("<html>Sign in</html>"), "not_calendar", null],
      [() => new Response("   "), "empty", null],
      [() => new Response("x".repeat(5 * 1024 * 1024)), "too_large", null],
    ]
    for (const [respond, code, status] of cases) {
      const outcome = await refreshSubscription(subscription.id, {
        fetchImpl: serving(respond).fetchImpl,
        assertSafe,
        settings: DEFAULT_NOTES_SETTINGS,
      })
      expect(outcome).toEqual({ ok: false, code, httpStatus: status } as never)
      const stored = await getSubscription(subscription.id)
      expect(stored).toMatchObject({
        lastStatus: "error",
        lastErrorCode: code,
        lastErrorStatus: status,
      })
    }
    expect(await countStoredEvents(subscription.id)).toBe(5)
    const [row] = await db
      .select({
        lastError: calendarSubscriptions.lastError,
        failures: calendarSubscriptions.failureCount,
      })
      .from(calendarSubscriptions)
      .where(eq(calendarSubscriptions.id, subscription.id))
    expect(row?.failures).toBe(4)
    expect(row?.lastError).not.toContain("example.com")

    // A good answer clears the failure state.
    await refreshSubscription(subscription.id, {
      fetchImpl: serving(() => new Response(GOOGLE_ICS)).fetchImpl,
      assertSafe,
    })
    expect(await getSubscription(subscription.id)).toMatchObject({
      lastStatus: "ok",
      lastErrorCode: null,
    })
  })

  test("the owner is told once when a calendar keeps failing", async () => {
    const subscription = await add("notify")
    const failing = serving(() => new Response("down", { status: 503 }))
    for (let attempt = 0; attempt < SUBSCRIPTION_FAILURE_NOTIFY_AT + 2; attempt += 1) {
      await refreshSubscription(subscription.id, {
        fetchImpl: failing.fetchImpl,
        assertSafe,
        settings: DEFAULT_NOTES_SETTINGS,
      })
    }
    const sent = await db
      .select({ title: notifications.title, kind: notifications.kind, url: notifications.url })
      .from(notifications)
      .where(like(notifications.title, `%${RUN} notify%`))
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ kind: "sync", url: "/notes/settings?section=sync" })
  })

  test("hiding a calendar removes its events from the window; pausing stops refreshes", async () => {
    const subscription = await add("toggle")
    await refreshSubscription(subscription.id, {
      fetchImpl: serving(() => new Response(GOOGLE_ICS)).fetchImpl,
      assertSafe,
    })
    const shown = await listExternalOccurrences(decemberWindow)
    expect(shown.occurrences.some((o) => o.external.subscriptionId === subscription.id)).toBe(true)

    await updateSubscription(subscription.id, { showInCalendar: false })
    const hidden = await listExternalOccurrences(decemberWindow)
    expect(hidden.occurrences.some((o) => o.external.subscriptionId === subscription.id)).toBe(
      false,
    )
    expect(hidden.calendars.find((c) => c.id === subscription.id)?.showInCalendar).toBe(false)

    const paused = await updateSubscription(subscription.id, {
      enabled: false,
      name: `  ${RUN} renamed `,
    })
    expect(paused).toMatchObject({ enabled: false, name: `${RUN} renamed` })
    expect(
      isRefreshDue(
        { enabled: false, lastAttemptAt: null, refreshMinutes: 30, failureCount: 0 },
        new Date(),
      ),
    ).toBe(false)
  })

  test("only subscriptions whose interval has passed are refreshed, with a longer wait after failures", async () => {
    const now = new Date("2026-12-25T03:00:00Z")
    const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000)
    const base = { enabled: true, refreshMinutes: 30, failureCount: 0 }
    expect(isRefreshDue({ ...base, lastAttemptAt: null }, now)).toBe(true)
    expect(isRefreshDue({ ...base, lastAttemptAt: minutesAgo(10) }, now)).toBe(false)
    expect(isRefreshDue({ ...base, lastAttemptAt: minutesAgo(30) }, now)).toBe(true)
    expect(isRefreshDue({ ...base, failureCount: 2, lastAttemptAt: minutesAgo(60) }, now)).toBe(
      false,
    )
    expect(isRefreshDue({ ...base, failureCount: 2, lastAttemptAt: minutesAgo(120) }, now)).toBe(
      true,
    )

    const due = await add("due")
    const fresh = await add("fresh")
    await db
      .update(calendarSubscriptions)
      .set({ lastAttemptAt: minutesAgo(5) })
      .where(eq(calendarSubscriptions.id, fresh.id))
    // Everything else in the table is made "just refreshed" for the length of this test.
    const others = await db
      .select({ id: calendarSubscriptions.id, lastAttemptAt: calendarSubscriptions.lastAttemptAt })
      .from(calendarSubscriptions)
    const mine = new Set([due.id])
    const touched = others.filter((row) => !mine.has(row.id) && row.id !== fresh.id)
    for (const row of touched) {
      await db
        .update(calendarSubscriptions)
        .set({ lastAttemptAt: minutesAgo(1) })
        .where(eq(calendarSubscriptions.id, row.id))
    }
    try {
      const report = await refreshDueSubscriptions({
        now,
        fetchImpl: serving(() => new Response(GOOGLE_ICS)).fetchImpl,
        assertSafe,
      })
      expect(report).toEqual({ checked: 1, refreshed: 1, unchanged: 0, failed: 0 })
      expect(await countStoredEvents(due.id)).toBe(5)
      expect(await countStoredEvents(fresh.id)).toBe(0)
    } finally {
      for (const row of touched) {
        await db
          .update(calendarSubscriptions)
          .set({ lastAttemptAt: row.lastAttemptAt })
          .where(eq(calendarSubscriptions.id, row.id))
      }
    }
  })

  test("removing a subscription removes its events", async () => {
    const subscription = await add("remove")
    await refreshSubscription(subscription.id, {
      fetchImpl: serving(() => new Response(GOOGLE_ICS)).fetchImpl,
      assertSafe,
    })
    expect(await countStoredEvents(subscription.id)).toBe(5)
    expect(await deleteSubscription(subscription.id)).toBe(true)
    expect(await countStoredEvents(subscription.id)).toBe(0)
    expect(await getSubscription(subscription.id)).toBeNull()
    expect(await deleteSubscription(subscription.id)).toBe(false)
    expect(await deleteSubscription("not-a-uuid")).toBe(false)
  })
})
