import { describe, expect, test } from "bun:test"
import { parseMediaCursor } from "./storage"

describe("parseMediaCursor", () => {
  test("returns null for empty or malformed cursors", () => {
    expect(parseMediaCursor(null)).toBeNull()
    expect(parseMediaCursor(undefined)).toBeNull()
    expect(parseMediaCursor("")).toBeNull()
    expect(parseMediaCursor("not-a-cursor")).toBeNull()
    expect(parseMediaCursor("2024-01-01T00:00:00.000Z")).toBeNull()
  })

  test("parses ISO timestamp and id", () => {
    const id = "11111111-2222-3333-4444-555555555555"
    const iso = "2026-08-11T12:34:56.789Z"
    const parsed = parseMediaCursor(`${iso}_${id}`)
    expect(parsed).not.toBeNull()
    expect(parsed!.id).toBe(id)
    expect(parsed!.createdAt.toISOString()).toBe(iso)
  })

  test("rejects invalid date portion", () => {
    expect(parseMediaCursor("not-a-date_abc")).toBeNull()
  })
})
