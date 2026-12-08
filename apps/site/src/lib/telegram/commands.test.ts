import { describe, expect, it } from "bun:test"
import { parseLinkPayload, parseQuotePayload, parseTelegramCaptureText } from "./commands"

describe("telegram capture command parser", () => {
  it("parses plain text as private seedling note by default", () => {
    const cmd = parseTelegramCaptureText("Remember to benchmark pgvector HNSW")
    expect(cmd).toEqual({
      kind: "note",
      content: "Remember to benchmark pgvector HNSW",
      visibility: "private",
      maturity: "seedling",
      space: null,
    })
  })

  it("extracts #public, maturity stage, and space directives while preserving newlines", () => {
    const cmd = parseTelegramCaptureText(
      "/note Caching principles\nLine two #public #evergreen space:engineering #architecture",
    )
    expect(cmd).toEqual({
      kind: "note",
      content: "Caching principles\nLine two #architecture",
      visibility: "public",
      maturity: "evergreen",
      space: "engineering",
    })
  })

  it("parses /daily entries", () => {
    const cmd = parseTelegramCaptureText("/daily Shipped Knowledge Graph Phase 1")
    expect(cmd).toEqual({
      kind: "daily",
      content: "Shipped Knowledge Graph Phase 1",
      visibility: "private",
    })
  })

  it("parses /link with commentary and trims trailing punctuation", () => {
    const parsed = parseLinkPayload("https://anh.pw/notes, great digital garden setup")
    expect(parsed).toEqual({
      url: "https://anh.pw/notes",
      commentary: "great digital garden setup",
    })

    const cmd = parseTelegramCaptureText(
      "/link https://example.com/post Must read on distributed locks",
    )
    expect(cmd).toEqual({
      kind: "link",
      url: "https://example.com/post",
      commentary: "Must read on distributed locks",
    })
  })

  it("parses /quote with quotes and em-dash or multiline author", () => {
    expect(
      parseQuotePayload('"Simplicity is prerequisite for reliability." — Edsger Dijkstra'),
    ).toEqual({
      quote: "Simplicity is prerequisite for reliability.",
      author: "Edsger Dijkstra",
    })

    expect(parseQuotePayload("Make it work, make it right, make it fast.\n- Kent Beck")).toEqual({
      quote: "Make it work, make it right, make it fast.",
      author: "Kent Beck",
    })
  })

  it("parses /help and /start", () => {
    expect(parseTelegramCaptureText("/help")).toEqual({ kind: "help" })
    expect(parseTelegramCaptureText("/start@anhpw_bot")).toEqual({ kind: "help" })
  })
})
