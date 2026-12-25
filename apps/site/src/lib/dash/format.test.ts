import { describe, expect, it } from "bun:test"
import {
  countLabel,
  formatBytes,
  formatRelativeTime,
  formatShortDate,
  pluralize,
  truncate,
} from "./format"

const NOW = new Date("2026-12-25T03:00:00Z")
const ago = (ms: number) => new Date(NOW.getTime() - ms)
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

describe("formatRelativeTime", () => {
  it("covers the past", () => {
    expect(formatRelativeTime(ago(10_000), NOW)).toBe("just now")
    expect(formatRelativeTime(ago(5 * MIN), NOW)).toBe("5 min ago")
    expect(formatRelativeTime(ago(3 * HOUR), NOW)).toBe("3 h ago")
    expect(formatRelativeTime(ago(30 * HOUR), NOW)).toBe("yesterday")
    expect(formatRelativeTime(ago(4 * DAY), NOW)).toBe("4 days ago")
    expect(formatRelativeTime(ago(21 * DAY), NOW)).toBe("3 weeks ago")
    expect(formatRelativeTime(ago(90 * DAY), NOW)).toBe("3 months ago")
    expect(formatRelativeTime(ago(365 * DAY), NOW)).toBe("1 year ago")
    expect(formatRelativeTime(ago(800 * DAY), NOW)).toBe("2 years ago")
  })

  it("covers the future", () => {
    expect(formatRelativeTime(ago(-30 * HOUR), NOW)).toBe("tomorrow")
    expect(formatRelativeTime(ago(-3 * DAY - HOUR), NOW)).toBe("in 3 days")
    expect(formatRelativeTime(ago(-2 * HOUR - MIN), NOW)).toBe("in 2 h")
  })
})

describe("formatShortDate", () => {
  it("drops the year when it is the current one", () => {
    expect(formatShortDate(new Date("2026-03-05T05:00:00Z"), NOW, "UTC")).toBe("5 Mar")
    expect(formatShortDate(new Date("2025-03-05T05:00:00Z"), NOW, "UTC")).toBe("5 Mar 2025")
  })
})

describe("formatBytes", () => {
  it("uses binary units", () => {
    expect(formatBytes(0)).toBe("0 B")
    expect(formatBytes(-5)).toBe("0 B")
    expect(formatBytes(900)).toBe("900 B")
    expect(formatBytes(1536)).toBe("1.5 KB")
    expect(formatBytes(48 * 1024 * 1024)).toBe("48 MB")
    expect(formatBytes(3.25 * 1024 ** 3)).toBe("3.3 GB")
  })
})

describe("text helpers", () => {
  it("pluralizes", () => {
    expect(pluralize(1, "draft")).toBe("draft")
    expect(pluralize(0, "draft")).toBe("drafts")
    expect(countLabel(1200, "reply", "replies")).toBe("1,200 replies")
    expect(countLabel(1, "reply", "replies")).toBe("1 reply")
  })

  it("truncates without breaking emoji and collapses whitespace", () => {
    expect(truncate("  short\n text ", 20)).toBe("short text")
    expect(truncate("abcdefghij", 5)).toBe("abcd…")
    expect(truncate("😀😀😀😀😀😀", 4)).toBe("😀😀😀…")
  })
})
