import { describe, expect, it } from "bun:test"
import {
  backoffDelay,
  classifyWrite,
  flushOutbox,
  isSessionLost,
  MAX_SERVER_FAILURES,
  planQueuedWrite,
  retried,
} from "./outbox"
import type { OfflineStore } from "./store"
import {
  cleanTaskStatusPatch,
  IDEMPOTENCY_HEADER,
  OFFLINE_LIMITS,
  type OfflineSnapshot,
  type OutboxItem,
  parseWrittenAt,
} from "./types"

const NOTE = "11111111-1111-4111-8111-111111111111"
const KEY = "22222222-2222-4222-8222-222222222222"

const snapshot = {
  spaces: ["Vườn"],
  habits: [{ id: NOTE, name: "Đọc sách" }],
  notes: [{ id: NOTE, content: "- [ ] một\n- [ ] hai", metadata: null }],
} as unknown as OfflineSnapshot

function plan(method: string, pathname: string, body: Record<string, unknown>) {
  return planQueuedWrite({ id: KEY, method, pathname, body }, snapshot, 1_000)
}

function item(id: string, seq: number, extra: Partial<OutboxItem> = {}): OutboxItem {
  return {
    id,
    seq,
    kind: "note.create",
    url: "/api/notes",
    method: "POST",
    body: { content: id },
    label: id,
    createdAt: 0,
    attempts: 0,
    nextAttemptAt: 0,
    state: "waiting",
    error: "",
    ...extra,
  }
}

function memoryStore(items: OutboxItem[]) {
  const map = new Map(items.map((entry) => [entry.id, entry]))
  const store = {
    listOutbox: async () => [...map.values()],
    updateOutbox: async (entry: OutboxItem) => void (map.has(entry.id) && map.set(entry.id, entry)),
    removeOutbox: async (id: string) => void map.delete(id),
  } as unknown as OfflineStore
  return { store, map }
}

const json = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers })

describe("what may be queued", () => {
  it("accepts creates, ticks and check-ins, and nothing else", () => {
    expect(classifyWrite("POST", "/api/notes", { content: "a" })).toBe("note.create")
    expect(classifyWrite("POST", "/api/notes/inbox", { text: "a" })).toBe("inbox.create")
    expect(classifyWrite("PUT", `/api/notes/habits/${NOTE}/checkins`, {})).toBe("habit.checkin")
    expect(
      classifyWrite("PATCH", `/api/notes/${NOTE}`, { taskIndex: 0, taskCompleted: true }),
    ).toBe("task.toggle")
    expect(classifyWrite("PATCH", `/api/notes/${NOTE}`, { content: "edit" })).toBeNull()
    expect(classifyWrite("DELETE", `/api/notes/${NOTE}`, {})).toBeNull()
    expect(classifyWrite("POST", "/api/notes/spaces", { content: "a" })).toBeNull()
  })

  it("refuses a Space that is locked or unknown, and a password", () => {
    expect(plan("POST", "/api/notes", { content: "a", space: "Khóa" })).toEqual({
      ok: false,
      reason: "space",
    })
    expect(plan("POST", "/api/notes", { content: "a", space: "Vườn" }).ok).toBe(true)
    expect(
      plan("POST", "/api/notes", { content: "a", visibility: "protected", password: "x" }),
    ).toEqual({ ok: false, reason: "protected" })
  })

  it("refuses a tick on a note this device has no copy of, and an oversized note", () => {
    expect(plan("PATCH", `/api/notes/${KEY}`, { taskIndex: 0, taskCompleted: true })).toEqual({
      ok: false,
      reason: "not_in_copy",
    })
    expect(
      plan("POST", "/api/notes", { content: "a".repeat(OFFLINE_LIMITS.outboxBodyBytes) }),
    ).toEqual({ ok: false, reason: "too_large" })
  })

  it("keeps the task's text, so the server ticks the right line later", () => {
    const decision = plan("PATCH", `/api/notes/${NOTE}`, { taskIndex: 1, taskCompleted: true })
    expect(decision.ok && decision.item.body).toEqual({
      taskIndex: 1,
      taskCompleted: true,
      taskText: "hai",
    })
  })

  it("only reads a status change as a tick", () => {
    expect(cleanTaskStatusPatch({ status: "done", priority: "high" })).toBeNull()
    expect(cleanTaskStatusPatch({ status: "todo", completedAt: "x" })).toEqual({
      status: "todo",
      completedAt: null,
    })
  })

  it("bounds the claimed writing time", () => {
    const now = Date.parse("2026-12-26T00:00:00Z")
    expect(parseWrittenAt("2027-01-01T00:00:00Z", now)?.getTime()).toBe(now)
    expect(parseWrittenAt("2020-01-01T00:00:00Z", now)).toBeUndefined()
  })
})

describe("sending", () => {
  it("sends in order with the item's own key", async () => {
    const { store, map } = memoryStore([item("c", 3), item("a", 1), item("b", 2)])
    const keys: (string | null)[] = []
    const result = await flushOutbox({
      store,
      fetcher: async (_, init) => {
        keys.push(new Headers(init.headers).get(IDEMPOTENCY_HEADER))
        return json(200)
      },
    })
    expect(keys).toEqual(["a", "b", "c"])
    expect(result).toEqual({ sent: 3, stopped: "done" })
    expect(map.size).toBe(0)
  })

  it("keeps the write and its key when the answer is lost, and does not overtake it", async () => {
    const { store, map } = memoryStore([item("a", 1), item("b", 2)])
    const calls: string[] = []
    let lost = true
    const fetcher = async (_: string, init: RequestInit) => {
      calls.push(new Headers(init.headers).get(IDEMPOTENCY_HEADER) ?? "")
      if (lost) throw new TypeError("Failed to fetch")
      return json(200)
    }
    expect(await flushOutbox({ store, fetcher, now: () => 0, random: () => 0 })).toEqual({
      sent: 0,
      stopped: "network",
    })
    expect(map.get("a")).toMatchObject({ attempts: 1, nextAttemptAt: 2_000, state: "waiting" })
    lost = false
    expect((await flushOutbox({ store, fetcher, now: () => 1_000 })).stopped).toBe("backoff")
    expect((await flushOutbox({ store, fetcher, now: () => 2_000 })).sent).toBe(2)
    expect(calls).toEqual(["a", "a", "b"])
  })

  it("never gives up because of a missing connection", async () => {
    const { store, map } = memoryStore([item("a", 1)])
    for (let i = 0; i < 30; i++) {
      await flushOutbox({
        store,
        force: true,
        fetcher: async () => {
          throw new TypeError("offline")
        },
      })
    }
    expect(map.get("a")).toMatchObject({ attempts: 30, state: "waiting" })
  })

  it("sets a refused write aside with the reason and sends the rest", async () => {
    const { store, map } = memoryStore([item("bad", 1), item("good", 2)])
    const result = await flushOutbox({
      store,
      fetcher: async (_, init) =>
        String(init.body).includes("bad") ? json(409, { message: "Task changed" }) : json(200),
    })
    expect(result).toEqual({ sent: 1, stopped: "done" })
    expect([...map.values()]).toMatchObject([{ id: "bad", state: "failed", error: "Task changed" }])
  })

  it("sets a write aside after the server failed on it repeatedly", async () => {
    const { store, map } = memoryStore([item("poison", 1), item("good", 2)])
    const fetcher = async (_: string, init: RequestInit) =>
      String(init.body).includes("poison") ? json(500) : json(200)
    for (let i = 1; i < MAX_SERVER_FAILURES; i++) {
      expect((await flushOutbox({ store, fetcher, force: true })).stopped).toBe("backoff")
      expect(map.has("good")).toBe(true)
    }
    expect((await flushOutbox({ store, fetcher, force: true })).sent).toBe(1)
    expect(map.get("poison")?.state).toBe("failed")
    expect(retried(map.get("poison") as OutboxItem)).toMatchObject({
      id: "poison",
      state: "waiting",
      attempts: 0,
    })
  })

  it("waits when the server is busy, for as long as it asks, without counting it as a failure", async () => {
    const { store, map } = memoryStore([item("a", 1, { attempts: 20 })])
    const fetcher = async () => json(409, { code: "in_progress" }, { "Retry-After": "900" })
    await flushOutbox({ store, fetcher, now: () => 0, random: () => 0 })
    expect(map.get("a")).toMatchObject({ state: "waiting", nextAttemptAt: 300_000 })
  })

  it("stops without touching the queue when signed out", async () => {
    const { store, map } = memoryStore([item("a", 1)])
    expect((await flushOutbox({ store, fetcher: async () => json(401) })).stopped).toBe("session")
    expect(map.get("a")?.attempts).toBe(0)
    expect(isSessionLost({ type: "opaqueredirect", status: 0 } as Response)).toBe(true)
  })

  it("backs off exponentially up to five minutes", () => {
    expect([1, 2, 3, 20].map((n) => backoffDelay(n, 0))).toEqual([2_000, 4_000, 8_000, 300_000])
    expect(backoffDelay(1, 1)).toBe(2_400)
  })
})
