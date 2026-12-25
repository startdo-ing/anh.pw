import { describe, expect, test } from "bun:test"
import { parseAndStripLinkDetails } from "../notes/linkDetails"
import { composeCaptureContent, isEmptyCapture, parseCaptureParams } from "./compose"

describe("parseCaptureParams", () => {
  test("title, text and url", () => {
    expect(
      parseCaptureParams(
        "?title=TypeScript%207&text=Selected%20words&url=https%3A%2F%2Fexample.com%2Fts",
      ),
    ).toEqual({
      title: "TypeScript 7",
      url: "https://example.com/ts",
      text: "Selected words",
      note: "",
      via: "share",
    })
  })

  test("Android puts the address in the text", () => {
    const parsed = parseCaptureParams(
      new URLSearchParams({
        title: "Bài viết hay",
        text: "Bài viết hay https://example.com/a?b=1",
      }),
    )
    expect(parsed.url).toBe("https://example.com/a?b=1")
    expect(parsed.title).toBe("Bài viết hay")
    expect(parsed.text).toBe("")

    const onlyUrl = parseCaptureParams(new URLSearchParams({ text: "https://example.com/only" }))
    expect(onlyUrl).toMatchObject({ url: "https://example.com/only", text: "", title: "" })
  })

  test("only http(s) addresses survive", () => {
    for (const url of [
      "javascript:alert(1)",
      "data:text/html,<b>x</b>",
      "file:///etc/passwd",
      "//evil.example",
    ]) {
      expect(parseCaptureParams(new URLSearchParams({ url, title: "t" })).url).toBeNull()
    }
    expect(parseCaptureParams(new URLSearchParams({ text: "javascript:alert(1)" })).url).toBeNull()
  })

  test("caps, control characters, repeated and unknown parameters", () => {
    const params = new URLSearchParams()
    params.append("title", `Line one\r\nSet-Cookie: x=1 ${"t".repeat(1000)}`)
    params.append("title", "second title is ignored")
    params.set("text", `${"x".repeat(20_000)}\u0000`)
    params.set("via", "anything")
    params.set("redirect", "https://evil.example")
    const parsed = parseCaptureParams(params)
    expect(parsed.title.includes("\n")).toBe(false)
    expect(parsed.title.length).toBe(300)
    expect(parsed.text.length).toBe(8_000)
    expect(parsed.via).toBe("share")
    expect(Object.keys(parsed).sort()).toEqual(["note", "text", "title", "url", "via"])
  })

  test("the bookmarklet marks itself", () => {
    expect(parseCaptureParams("via=clipper&url=https://example.com").via).toBe("clipper")
  })

  test("empty", () => {
    expect(isEmptyCapture(parseCaptureParams(""))).toBe(true)
    expect(isEmptyCapture(parseCaptureParams("text=%20%20"))).toBe(true)
    expect(isEmptyCapture(parseCaptureParams("text=a"))).toBe(false)
  })
})

describe("composeCaptureContent", () => {
  test("a link with its preview card, the selection quoted, the owner's line first", () => {
    const content = composeCaptureContent(
      {
        title: "A [great] post",
        url: "https://example.com/post_(1)",
        text: "first line\n\nsecond line",
        note: "Đọc lại cuối tuần",
      },
      { description: "About things.\nMore.", image: "https://cdn.example/x.png" },
    )
    expect(content).toBe(
      [
        "Đọc lại cuối tuần",
        "",
        "[A \\[great\\] post](https://example.com/post_(1%29)",
        ":::link-details[https://example.com/post_(1)]",
        "title: A [great] post",
        "description: About things. More.",
        "image: https://cdn.example/x.png",
        ":::",
        "",
        "> first line",
        ">",
        "> second line",
      ].join("\n"),
    )
    const parsed = parseAndStripLinkDetails(content)
    expect(parsed.detailsList).toHaveLength(1)
    expect(parsed.detailsList[0].title).toBe("A [great] post")
  })

  test("a link without anything else", () => {
    expect(
      composeCaptureContent({ title: "", url: "https://example.com/", text: "", note: "" }),
    ).toBe("[https://example.com/](https://example.com/)")
  })

  test("fetched metadata fills a missing title; an unsafe image is dropped", () => {
    const content = composeCaptureContent(
      { title: "", url: "https://example.com/", text: "", note: "" },
      { title: "Fetched title", image: "javascript:alert(1)" },
    )
    expect(content).toContain("[Fetched title](https://example.com/)")
    expect(content).not.toContain("image:")
  })

  test("text without an address", () => {
    expect(composeCaptureContent({ title: "Subject", url: null, text: "Body", note: "" })).toBe(
      "**Subject**\n\nBody",
    )
    expect(composeCaptureContent({ title: "", url: null, text: "", note: "" })).toBe("")
  })

  test("an unsafe address is never written as a link", () => {
    const content = composeCaptureContent({
      title: "x",
      url: "javascript:alert(1)",
      text: "",
      note: "",
    })
    expect(content).toBe("**x**")
  })
})
