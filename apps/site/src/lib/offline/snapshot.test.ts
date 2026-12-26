import { describe, expect, it } from "bun:test"
import type { DailyBriefData, StoredBrief } from "../proactive/types"
import type { PersonSummaryDto } from "../relationships/peopleHelpers"
import { boundNotes, redactBrief, toOfflinePerson } from "./snapshot"
import type { OfflineMemo } from "./types"

const memo = (id: string, length: number) =>
  ({ id, content: "x".repeat(length), metadata: null }) as OfflineMemo

describe("boundNotes", () => {
  it("keeps the first group first, once each, and skips only what does not fit", () => {
    const notes = boundNotes(
      [
        [memo("a", 10), memo("huge", 5_000)],
        [memo("a", 10), memo("b", 10)],
      ],
      1_000,
    )
    expect(notes.map((note) => note.id)).toEqual(["a", "b"])
  })
})

describe("toOfflinePerson", () => {
  it("drops everything written about a person", () => {
    const person = {
      id: "p",
      name: "Lan",
      notes: "BIMAT",
      memoryCue: "BIMAT",
      howWeMet: "BIMAT",
      quickFacts: ["BIMAT"],
      tags: ["BIMAT"],
      location: "BIMAT",
    } as unknown as PersonSummaryDto
    const kept = toOfflinePerson(person)
    expect(kept.name).toBe("Lan")
    expect(JSON.stringify(kept)).not.toContain("BIMAT")
  })
})

const sectionsOf = (brief: ReturnType<typeof redactBrief>) =>
  (brief?.data as DailyBriefData | undefined)?.sections

describe("redactBrief", () => {
  const line = (title: string, space: string | null) => ({ title, space })
  const brief = (tasks: unknown[], documents = 0) =>
    ({
      periodKey: "2026-12-26",
      summary: "tóm tắt",
      updatedAt: "",
      data: {
        sections: {
          tasks: { today: { items: tasks, total: tasks.length }, overdue: { items: [], total: 0 } },
          documents: { items: [], total: documents },
        },
      },
    }) as unknown as StoredBrief

  it("removes lines of a Space locked since, and the summary that may repeat them", () => {
    const kept = redactBrief(brief([line("mở", null), line("BIMAT", " Khóa ")]), new Set(["khóa"]))
    expect(JSON.stringify(kept)).not.toContain("BIMAT")
    expect(sectionsOf(kept)?.tasks?.today.total).toBe(1)
    expect(kept?.summary).toBe("")
  })

  it("never keeps vault documents", () => {
    const kept = redactBrief(brief([], 2), new Set())
    expect(sectionsOf(kept)?.documents).toBeUndefined()
    expect(kept?.summary).toBe("")
  })

  it("keeps the summary when nothing was hidden", () => {
    expect(redactBrief(brief([line("mở", null)]), new Set())?.summary).toBe("tóm tắt")
  })
})
