import { describe, expect, it } from "bun:test"
import { getBodyExcerpt } from "../contentDisplay"
import {
  deriveMemoTitleAndDescription,
  extractKnowledgeRefMatches,
  formatKnowledgeRefToken,
  parseUniqueKnowledgeRefs,
  replaceKnowledgeRefAt,
  replaceKnowledgeRefs,
  replaceKnowledgeRefsForPlainText,
} from "./refs"
import {
  buildKnowledgeRefHtml,
  restoreKnowledgeRefPlaceholders,
  substituteKnowledgeRefPlaceholders,
} from "./renderRef"

const NOTE_ID = "11111111-2222-3333-4444-555555555555"
const ARTICLE_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"

describe("knowledge refs parser", () => {
  it("extracts note and article references with optional metadata titles and labels", () => {
    const md = [
      `See [[note:${NOTE_ID}]]`,
      `and [[article:${ARTICLE_ID} "Target Article"]]`,
      `and [[article:${ARTICLE_ID}|My Custom Label]]`,
      `and [[note:${NOTE_ID} "Note Ref Title"|Custom Note Alias]].`,
    ].join(" ")
    const matches = extractKnowledgeRefMatches(md)
    expect(matches).toHaveLength(4)
    expect(matches[0]).toMatchObject({
      targetType: "memo",
      targetId: NOTE_ID,
      metaTitle: null,
      label: null,
    })
    expect(matches[1]).toMatchObject({
      targetType: "content",
      targetId: ARTICLE_ID,
      metaTitle: "Target Article",
      label: null,
    })
    expect(matches[2]).toMatchObject({
      targetType: "content",
      targetId: ARTICLE_ID,
      metaTitle: null,
      label: "My Custom Label",
    })
    expect(matches[3]).toMatchObject({
      targetType: "memo",
      targetId: NOTE_ID,
      metaTitle: "Note Ref Title",
      label: "Custom Note Alias",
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
    expect(formatKnowledgeRefToken("content", ARTICLE_ID, { metaTitle: 'My "Cool" [Post]' })).toBe(
      `[[article:${ARTICLE_ID} "My 'Cool' Post"]]`,
    )
    expect(
      formatKnowledgeRefToken("memo", NOTE_ID, { metaTitle: "Cached Title", label: "Alias" }),
    ).toBe(`[[note:${NOTE_ID} "Cached Title"|Alias]]`)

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

  it("uses resolved titles in deriveMemoTitleAndDescription and getBodyExcerpt instead of raw tokens", () => {
    const resolvedTitles = new Map<string, string>([
      [`content:${ARTICLE_ID}`, "Embed games anywhere"],
      [`memo:${NOTE_ID}`, "My linked note"],
    ])

    const md = `[[article:${ARTICLE_ID}]] [[note:${NOTE_ID}]] dd`
    expect(replaceKnowledgeRefsForPlainText(md, resolvedTitles)).toBe(
      "Embed games anywhere My linked note dd",
    )
    expect(getBodyExcerpt(md, 180, resolvedTitles)).toBe("Embed games anywhere My linked note dd")
    expect(getBodyExcerpt(md, 180)).toBe("dd")

    const noteOnlyRef = deriveMemoTitleAndDescription(`[[article:${ARTICLE_ID}]]`, resolvedTitles)
    expect(noteOnlyRef.title).toBe("Embed games anywhere")

    const personMd = `[[person:${NOTE_ID} "sss"]] hello world`
    expect(replaceKnowledgeRefsForPlainText(personMd)).toBe("@sss hello world")
    expect(deriveMemoTitleAndDescription(personMd).title).toBe("@sss hello world")
  })

  it("substitutes and restores knowledge ref HTML placeholders safely", () => {
    const md = `Before [[article:${ARTICLE_ID}]] and \`[[note:${NOTE_ID}]]\` after`
    const { markdown, tokens } = substituteKnowledgeRefPlaceholders(md, (ref) =>
      buildKnowledgeRefHtml(
        {
          targetType: ref.targetType,
          targetId: ref.targetId,
          status: "active",
          title: "Target Article",
          description: "Summary",
          href: "/posts/target-article",
          contentType: "article",
          maturity: null,
        },
        ref.label,
      ),
    )

    expect(markdown).not.toContain(`[[article:${ARTICLE_ID}]]`)
    expect(markdown).toContain(`\`[[note:${NOTE_ID}]]\``)

    const restored = restoreKnowledgeRefPlaceholders(markdown, tokens)
    expect(restored).toContain('href="/posts/target-article"')
    expect(restored).toContain('data-knowledge-ref="true"')
    expect(restored).toContain("Target Article")
    expect(restored).toContain(`\`[[note:${NOTE_ID}]]\``)
  })

  it("keeps live resolved title on render when only editor metaTitle is present", () => {
    const md = `See [[article:${ARTICLE_ID} "Stale Editor Title"]]`
    const [ref] = extractKnowledgeRefMatches(md)
    expect(ref?.metaTitle).toBe("Stale Editor Title")
    expect(ref?.label).toBeNull()

    const html = buildKnowledgeRefHtml(
      {
        targetType: "content",
        targetId: ARTICLE_ID,
        status: "active",
        title: "Fresh Live Title",
        description: "Summary",
        href: "/posts/fresh-live-title",
        contentType: "article",
        maturity: null,
      },
      ref?.label ?? null,
    )
    expect(html).toContain("Fresh Live Title")
    expect(html).not.toContain("Stale Editor Title")
  })

  it("replaces a single knowledge ref occurrence safely by position", () => {
    const md = `First [[article:${ARTICLE_ID} "Old"]] and second [[article:${ARTICLE_ID} "Old"]]`
    const matches = extractKnowledgeRefMatches(md)
    expect(matches).toHaveLength(2)
    const second = matches[1]
    expect(second).toBeDefined()
    if (!second) return

    const updated = replaceKnowledgeRefAt(md, second, `[[note:${NOTE_ID} "New Note"]]`)
    expect(updated).toBe(
      `First [[article:${ARTICLE_ID} "Old"]] and second [[note:${NOTE_ID} "New Note"]]`,
    )
    expect(replaceKnowledgeRefAt("Changed text", second, `[[note:${NOTE_ID}]]`)).toBeNull()
  })
})
