import { describe, expect, test } from "bun:test"
import { extractPersonMentionIds, formatPersonMentionToken } from "../knowledge/refs"
import { filterAndSortMemos, type MemoFilterable } from "../notes/listing"
import {
  applyMentionReplacement,
  detectActiveMention,
  enrichUnlinkedPersonMentionsHtml,
  filterPeopleForMention,
  restorePersonMentionPlaceholders,
  substitutePersonMentionPlaceholders,
} from "./mentions"

describe("mentions helpers", () => {
  test("detectActiveMention matches @query at start or after whitespace and ignores emails/code", () => {
    expect(detectActiveMention("@mai", 4)).toEqual({ start: 0, end: 4, query: "mai" })
    expect(detectActiveMention("Coffee with @Minh Ng", 20)).toEqual({
      start: 12,
      end: 20,
      query: "Minh Ng",
    })
    expect(detectActiveMention("email me at foo@bar", 19)).toBeNull()
    expect(detectActiveMention("`const x = @mai`", 15, { markdownMode: true })).toBeNull()
    expect(detectActiveMention("```\n@mai\n```", 8, { markdownMode: true })).toBeNull()
  })

  test("applyMentionReplacement replaces @query cleanly with trailing space", () => {
    const res = applyMentionReplacement("Meet @mai tomorrow", { start: 5, end: 9 }, "@Mai Nguyễn")
    expect(res.nextValue).toBe("Meet @Mai Nguyễn tomorrow")
    expect(res.nextCaret).toBe(16)

    const endRes = applyMentionReplacement("Meet @mai", { start: 5, end: 9 }, "@Mai")
    expect(endRes.nextValue).toBe("Meet @Mai ")
    expect(endRes.nextCaret).toBe(10)
  })

  test("filterPeopleForMention performs diacritic-insensitive matching", () => {
    const people = [
      { id: "1", name: "Mai Nguyễn", nickname: "Sunny", isArchived: false },
      { id: "2", name: "Minh Trần", nickname: null, isArchived: false },
      { id: "3", name: "Archived Mai", nickname: null, isArchived: true },
    ]
    const hits = filterPeopleForMention(people, "mai nguyen")
    expect(hits.map((p) => p.id)).toEqual(["1"])
    expect(filterPeopleForMention(people, "sun").map((p) => p.id)).toEqual(["1"])
  })

  test("person mention token roundtrip and HTML enrichment", () => {
    const id = "11111111-2222-3333-4444-555555555555"
    const token = formatPersonMentionToken(id, "Mai Nguyễn")
    expect(extractPersonMentionIds(`Met ${token} and @Lan`)).toEqual([id])

    const sub = substitutePersonMentionPlaceholders(`Met ${token} and @Lan`)
    expect(sub.tokens).toHaveLength(1)
    const restored = restorePersonMentionPlaceholders(`<p>${sub.markdown}</p>`, sub.tokens)
    const enriched = enrichUnlinkedPersonMentionsHtml(restored)
    expect(enriched).toContain('data-person-mention="linked"')
    expect(enriched).toContain(`data-person-id="${id}"`)
    expect(enriched).toContain('data-person-mention="unlinked"')
    expect(enriched).toContain('data-mention-name="Lan"')
  })
})

describe("streamScope filtering in listing", () => {
  const baseMemos: MemoFilterable[] = [
    {
      id: "m1",
      content: "Main note",
      space: null,
      streamScope: "main",
      isPinned: false,
      createdAt: "2026-12-01T00:00:00Z",
      metadata: null,
    },
    {
      id: "m2",
      content: "Private contact note",
      space: null,
      streamScope: "contact",
      isPinned: false,
      createdAt: "2026-12-02T00:00:00Z",
      metadata: null,
    },
    {
      id: "m3",
      content: "Contact follow-up task",
      space: null,
      streamScope: "contact",
      isPinned: false,
      createdAt: "2026-12-03T00:00:00Z",
      metadata: { task: { enabled: true, status: "todo" } },
    },
  ]

  test("hides contact-only notes from main Notes by default, but keeps contact tasks in Tasks view", () => {
    const mainFeed = filterAndSortMemos(baseMemos, {})
    expect(mainFeed.map((m) => m.id)).toEqual(["m1"])

    const withContacts = filterAndSortMemos(baseMemos, { includeContactNotes: true })
    expect(withContacts.map((m) => m.id)).toEqual(["m3", "m2", "m1"])

    const tasksFeed = filterAndSortMemos(baseMemos, { onlyTasks: true })
    expect(tasksFeed.map((m) => m.id)).toEqual(["m3"])
  })
})
