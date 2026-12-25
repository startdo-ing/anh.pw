import { describe, expect, test } from "bun:test"
import {
  blankUrls,
  buildInboxSource,
  cleanHttpUrl,
  cleanText,
  extractUrls,
  foldText,
  inboxMetadata,
  isInboxMemo,
  oneLine,
  readInboxSource,
  sanitizeInboxSource,
} from "./model"

describe("inbox source", () => {
  test("builds a clean source", () => {
    const now = new Date("2026-12-25T03:00:00.000Z")
    expect(
      buildInboxSource(
        "email",
        { url: "https://example.com/a b", title: " Hello\r\nBcc: x@y ", from: "a@b.co" },
        now,
      ),
    ).toEqual({ kind: "email", at: now.toISOString(), title: "Hello Bcc: x@y", from: "a@b.co" })
  })

  test("drops unknown kinds, unsafe addresses and extra keys", () => {
    expect(sanitizeInboxSource({ kind: "sms", at: "2026-01-01" })).toBeNull()
    expect(sanitizeInboxSource(null)).toBeNull()
    expect(sanitizeInboxSource([])).toBeNull()
    const source = sanitizeInboxSource({
      kind: "share",
      at: "nonsense",
      url: "javascript:alert(1)",
      extra: { nested: true },
    })
    expect(source).toEqual({ kind: "share", at: new Date(0).toISOString() })
  })

  test("metadata helpers", () => {
    const source = buildInboxSource("voice")
    const metadata = inboxMetadata(source)
    expect(isInboxMemo({ metadata })).toBe(true)
    expect(isInboxMemo({ metadata: { ...metadata, inbox: false } })).toBe(false)
    expect(isInboxMemo({ metadata: { inbox: "true" } })).toBe(false)
    expect(isInboxMemo({ metadata: null })).toBe(false)
    expect(isInboxMemo(null)).toBe(false)
    expect(readInboxSource(metadata)).toEqual(source)
    expect(readInboxSource({})).toBeNull()
  })
})

describe("text helpers", () => {
  test("cleanHttpUrl", () => {
    expect(cleanHttpUrl(" https://example.com/x?y=1 ")).toBe("https://example.com/x?y=1")
    expect(cleanHttpUrl("http://localhost:3000")).toBe("http://localhost:3000/")
    for (const bad of [
      "ftp://example.com",
      "javascript:alert(1)",
      "data:text/html,x",
      "//example.com",
      "example.com",
      "https://user:pass@example.com/",
      "https://exa mple.com",
      "",
      5,
      `https://example.com/${"a".repeat(3000)}`,
    ]) {
      expect(cleanHttpUrl(bad)).toBeNull()
    }
  })

  test("oneLine and cleanText strip control characters and cap", () => {
    expect(oneLine("a\r\nb\tc\u0000d\u2028e", 100)).toBe("a b c d e")
    expect(oneLine("abcdef", 3)).toBe("abc")
    expect(oneLine(42, 10)).toBe("")
    expect(cleanText("a\r\nb\u0000\n\n\n\nc  \n")).toBe("a\nb\n\nc")
    expect(cleanText("x".repeat(30_000)).length).toBe(20_000)
  })

  test("extractUrls and blankUrls", () => {
    const text = "see https://a.example/x, and (https://b.example/y). again https://a.example/x"
    expect(extractUrls(text)).toEqual(["https://a.example/x", "https://b.example/y"])
    expect(blankUrls("go https://a.example/x now")).toBe(`go ${" ".repeat(19)} now`)
  })

  test("foldText keeps positions", () => {
    const text = "Thứ Sáu tuần sau, Đà Nẵng 😀 ok"
    const folded = foldText(text)
    expect(folded.length).toBe(text.normalize("NFC").length)
    expect(folded.startsWith("thu sau tuan sau, da nang ")).toBe(true)
  })
})
