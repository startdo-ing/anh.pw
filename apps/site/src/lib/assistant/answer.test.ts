import { describe, expect, test } from "bun:test"
import { parseAnswer, parseInline, sourceHref } from "./answer"
import type { SourceRef } from "./types"

const NOTE: SourceRef = { type: "note", id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", title: "Bank" }
const EVENT: SourceRef = {
  type: "event",
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  title: "Dentist",
  date: "2026-12-26",
}

describe("parseAnswer", () => {
  test("paragraphs, lists, bold, code and citations become parts", () => {
    const blocks = parseAnswer(
      [
        `You have **two** things [note:${NOTE.id}].`,
        "still the same paragraph",
        "",
        `- Dentist at \`15:00\` [event:${EVENT.id}]`,
        "* Call the bank",
        "",
        "1. first",
        "2) second",
        "## Next",
      ].join("\n"),
      [NOTE, EVENT],
    )
    expect(blocks).toEqual([
      {
        type: "paragraph",
        parts: [
          { type: "text", text: "You have " },
          { type: "bold", text: "two" },
          { type: "text", text: " things " },
          { type: "cite", index: 0, source: NOTE },
          { type: "text", text: ". still the same paragraph" },
        ],
      },
      {
        type: "list",
        ordered: false,
        items: [
          [
            { type: "text", text: "Dentist at " },
            { type: "code", text: "15:00" },
            { type: "text", text: " " },
            { type: "cite", index: 1, source: EVENT },
          ],
          [{ type: "text", text: "Call the bank" }],
        ],
      },
      {
        type: "list",
        ordered: true,
        items: [[{ type: "text", text: "first" }], [{ type: "text", text: "second" }]],
      },
      { type: "paragraph", parts: [{ type: "bold", text: "Next" }] },
    ])
  })

  test("markup, unknown citations and link targets never get through", () => {
    const parts = parseInline(
      `<img src=x onerror=alert(1)> [click](javascript:void) [note:${EVENT.id}] [goal:12345678]`,
      [NOTE],
    )
    // Everything is plain text; the link keeps its label only; the citations are gone.
    expect(parts).toEqual([{ type: "text", text: "<img src=x onerror=alert(1)> click  " }])
    expect(parseAnswer("")).toEqual([])
  })
})

describe("sourceHref", () => {
  test("every kind of source opens inside /notes", () => {
    expect(sourceHref(NOTE)).toBe(`/notes?note=${NOTE.id}`)
    expect(sourceHref(EVENT)).toBe("/notes?view=calendar&month=2026-12&day=2026-12-26")
    expect(sourceHref({ type: "event", id: EVENT.id, title: "x", date: "javascript:1" })).toBe(
      "/notes?view=calendar",
    )
    expect(sourceHref({ type: "person", id: "p1", title: "Minh" })).toBe(
      "/notes?view=people&person=p1",
    )
    expect(sourceHref({ type: "goal", id: "g1", title: "Run" })).toBe("/notes?view=goals&goal=g1")
    expect(
      sourceHref({ type: "journal", id: "j1", title: "Day", date: "2026-12-24", hint: "day" }),
    ).toBe("/notes?view=journal&horizon=day&period=2026-12-24")
    expect(sourceHref({ type: "journal", id: "j1", title: "Day", hint: "//evil" })).toBe(
      "/notes?view=journal",
    )
  })
})
