import { describe, expect, it } from "bun:test"
import {
  deriveMemoTitleAndDescription,
  extractKnowledgeRefMatches,
  formatKnowledgeRefToken,
  parseUniqueKnowledgeRefs,
  replaceKnowledgeRefs,
} from "./refs"

const NOTE_ID = "11111111-2222-3333-4444-555555555555"
const ARTICLE_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"

describe("knowledge refs parser", () => {
  it("extracts note and article references with optional labels", () => {
    const md = `See [[note:${NOTE_ID}]] and [[article:${ARTICLE_ID}|My Custom Label]].`
    const matches = extractKnowledgeRefMatches(md)
    expect(matches).toHaveLength(2)
    expect(matches[0]).toMatchObject({
      targetType: "memo",
      targetId: NOTE_ID,
      label: null,
    })
    expect(matches[1]).toMatchObject({
      targetType: "content",
      targetId: ARTICLE_ID,
      label: "My Custom Label",
    })
  })

  it("ignores references inside fenced, empty-fenced, and inline code blocks", () => {
    const md = [
      "```",
      "```",
      `Inline \`[[note:${NOTE_ID}]]\` should be ignored.`,
      "```md",
      `[[article:${ARTICLE_ID}]]`,
      "```",
      `Real link: [[memo:${NOTE_ID}]]`,
    ].join("\n")

    const matches = extractKnowledgeRefMatches(md)
    expect(matches).toHaveLength(1)
    expect(matches[0]?.targetType).toBe("memo")
    expect(matches[0]?.targetId).toBe(NOTE_ID)
  })

  it("deduplicates unique references across multiple markdown strings", () => {
    const refs = parseUniqueKnowledgeRefs(
      `First [[note:${NOTE_ID}]] and [[memo:${NOTE_ID}|Alias]]`,
      `Second [[post:${ARTICLE_ID}]] and [[content:${ARTICLE_ID}]]`,
    )
    expect(refs).toEqual([
      { targetType: "memo", targetId: NOTE_ID },
      { targetType: "content", targetId: ARTICLE_ID },
    ])
  })

  it("formats canonical tokens and replaces only non-code refs", () => {
    expect(formatKnowledgeRefToken("memo", NOTE_ID)).toBe(`[[note:${NOTE_ID}]]`)
    expect(formatKnowledgeRefToken("content", ARTICLE_ID, "Hello")).toBe(
      `[[article:${ARTICLE_ID}|Hello]]`,
    )

    const replaced = replaceKnowledgeRefs(
      `Code \`[[note:${NOTE_ID}]]\` vs live [[note:${NOTE_ID}]]`,
      (ref) => `<ref:${ref.targetType}:${ref.targetId}>`,
    )
    expect(replaced).toBe(`Code \`[[note:${NOTE_ID}]]\` vs live <ref:memo:${NOTE_ID}>`)
  })

  it("derives clean title and description from memo markdown", () => {
    const { title, description } = deriveMemoTitleAndDescription(
      `# Caching Notes\n\nThis builds on [[article:${ARTICLE_ID}|Redis]] and **TTL** strategies.`,
    )
    expect(title).toBe("Caching Notes")
    expect(description).toBe("This builds on Redis and TTL strategies.")
  })
})
