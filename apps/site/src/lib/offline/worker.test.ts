import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import { createNotesWorker } from "./worker"

const build = { id: "b1", assets: ["/_astro/NotesApp.B1.js"] }
const realFetch = globalThis.fetch
const realCaches = (globalThis as { caches?: unknown }).caches
let stored: Map<string, Map<string, Response>>

/** Cache Storage, as far as the worker uses it. */
const fakeCaches = {
  keys: async () => [...stored.keys()],
  delete: async (name: string) => stored.delete(name),
  match: async (path: string) =>
    [...stored.values()]
      .map((cache) => cache.get(path))
      .find(Boolean)
      ?.clone(),
  open: async (name: string) => {
    const cache = stored.get(name) ?? new Map<string, Response>()
    stored.set(name, cache)
    return {
      match: async (path: string) => cache.get(path)?.clone(),
      put: async (path: string, response: Response) => void cache.set(path, response),
      delete: async (path: string) => cache.delete(path),
    }
  },
}

function worker(registration: { installing: unknown; waiting: unknown }) {
  return createNotesWorker(
    {
      location: { origin: "https://anh.pw" },
      registration,
      clients: { matchAll: async () => [{ url: "https://anh.pw/notes", postMessage() {} }] },
    },
    build,
  )
}

function serve(html: string, headers: Record<string, string>) {
  globalThis.fetch = (async () => new Response(html, { headers })) as unknown as typeof fetch
}

beforeEach(() => {
  stored = new Map(
    ["notes-assets-b0", "notes-assets-b2", "notes-shell-b2"].map((n) => [n, new Map()]),
  )
  Object.assign(globalThis, { caches: fakeCaches })
  serve('<x component-url="/_astro/NotesApp.B1.js">', { "X-Notes-Shell": "1" })
})
afterEach(() => {
  globalThis.fetch = realFetch
  Object.assign(globalThis, { caches: realCaches })
})

describe("NOTES_READY", () => {
  it("leaves the caches of a newer build alone while that build waits", async () => {
    await worker({ installing: null, waiting: {} }).handleMessage({ type: "NOTES_READY" })
    expect([...stored.keys()]).toContain("notes-assets-b2")
    expect([...stored.keys()]).toContain("notes-shell-b2")
  })

  it("drops every other build once this one is the newest", async () => {
    await worker({ installing: null, waiting: null }).handleMessage({ type: "NOTES_READY" })
    expect([...stored.keys()].sort()).toEqual(["notes-assets-b1", "notes-shell-b1"])
  })

  it("stores the page only when the server confirms it left the notes out", async () => {
    serve('<x component-url="/_astro/NotesApp.B1.js"> private', {})
    const ready = { type: "NOTES_READY" }
    expect(await worker({ installing: null, waiting: null }).handleMessage(ready)).toBe(false)
    expect(stored.get("notes-shell-b1")?.has("/notes") ?? false).toBe(false)
  })
})
