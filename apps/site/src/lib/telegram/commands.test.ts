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

  it("parses /person with memory cue and tags", () => {
    expect(
      parseTelegramCaptureText(
        "/person Lan Nguyen | Product designer @ Figma, round glasses #design #saigon",
      ),
    ).toEqual({
      kind: "person",
      name: "Lan Nguyen",
      memoryCue: "Product designer @ Figma, round glasses",
      tags: ["design", "saigon"],
    })
  })

  it("parses /mr appointments with optional date, time, and @mentions", () => {
    expect(
      parseTelegramCaptureText("/mr 2026-12-15 14:30 Coffee catch-up with @Lan and @Minh"),
    ).toEqual({
      kind: "mr",
      dateStr: "2026-12-15",
      startTime: "14:30",
      title: "Coffee catch-up with @Lan and @Minh",
      mentions: ["Lan", "Minh"],
    })

    expect(parseTelegramCaptureText("/mr Quick sync @Minh")).toEqual({
      kind: "mr",
      dateStr: null,
      startTime: null,
      title: "Quick sync @Minh",
      mentions: ["Minh"],
    })
  })

  it("parses /event for both Solar YYYY-MM-DD and Lunar DD/MM ÂL with #yearly", () => {
    expect(parseTelegramCaptureText("/event 23/11 ÂL Giỗ ông nội #yearly")).toEqual({
      kind: "event",
      solarDateStr: null,
      lunarDay: 23,
      lunarMonth: 11,
      recurring: true,
      title: "Giỗ ông nội",
      mentions: [],
    })

    expect(parseTelegramCaptureText("/event 2026-12-20 Team dinner @Minh")).toEqual({
      kind: "event",
      solarDateStr: "2026-12-20",
      lunarDay: null,
      lunarMonth: null,
      recurring: false,
      title: "Team dinner @Minh",
      mentions: ["Minh"],
    })
  })

  it("parses /diary entries with optional headline and mood", () => {
    expect(
      parseTelegramCaptureText("/diary hl: Sunset river run | Ran 8km feeling clear mood:5"),
    ).toEqual({
      kind: "diary",
      headline: "Sunset river run",
      content: "Ran 8km feeling clear",
      mood: 5,
    })

    expect(parseTelegramCaptureText("/journal Quiet rainy afternoon reading")).toEqual({
      kind: "diary",
      headline: null,
      content: "Quiet rainy afternoon reading",
      mood: null,
    })
  })

  it("parses /goal with optional horizon period and pillar tag", () => {
    expect(parseTelegramCaptureText("/goal 2027-Q1 Run sub-55m 10K #health")).toEqual({
      kind: "goal",
      horizon: "quarter",
      periodKey: "2027-Q1",
      pillar: "health",
      title: "Run sub-55m 10K",
    })

    expect(parseTelegramCaptureText("/goal 2027 Read 12 books #mind")).toEqual({
      kind: "goal",
      horizon: "year",
      periodKey: "2027",
      pillar: "mind",
      title: "Read 12 books",
    })

    expect(parseTelegramCaptureText("/goal Ship personal OS")).toEqual({
      kind: "goal",
      horizon: "quarter",
      periodKey: null,
      pillar: "craft",
      title: "Ship personal OS",
    })

    expect(parseTelegramCaptureText("/goal 5000 steps daily #health")).toEqual({
      kind: "goal",
      horizon: "quarter",
      periodKey: null,
      pillar: "health",
      title: "5000 steps daily",
    })

    expect(parseTelegramCaptureText("/goal 2000 pushups this month #health")).toEqual({
      kind: "goal",
      horizon: "quarter",
      periodKey: null,
      pillar: "health",
      title: "2000 pushups this month",
    })

    expect(parseTelegramCaptureText("/mr 2026-02-31 10:00 Coffee")).toBeNull()
    expect(parseTelegramCaptureText("/event 2026-02-31 Bad date")).toBeNull()
  })
})
