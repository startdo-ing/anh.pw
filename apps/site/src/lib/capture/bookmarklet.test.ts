import { describe, expect, test } from "bun:test"
import { buildBookmarklet } from "./bookmarklet"
import { parseCaptureParams } from "./compose"

/** Runs the bookmarklet against a fake page and returns the address it opened. */
function run(page: { title: string; href: string; selection: string; popupBlocked?: boolean }) {
  const code = decodeURIComponent(buildBookmarklet("https://anh.pw/").slice("javascript:".length))
  let opened = ""
  let openedName = ""
  const location = { href: page.href }
  const window = {
    getSelection: () => page.selection,
    open(url: string, name: string) {
      opened = url
      openedName = name
      return page.popupBlocked ? null : {}
    },
  }
  new Function("document", "window", "location", code)({ title: page.title }, window, location)
  return { opened, openedName, navigated: location.href !== page.href ? location.href : "" }
}

describe("bookmarklet", () => {
  test("is a javascript: URL that only mentions this site", () => {
    const href = buildBookmarklet("https://anh.pw")
    expect(href.startsWith("javascript:")).toBe(true)
    const code = decodeURIComponent(href.slice("javascript:".length))
    expect(code).toContain('"https://anh.pw/notes/capture"')
    expect(code.match(/https?:\/\/[^"']+/g)).toEqual(["https://anh.pw/notes/capture"])
    for (const banned of [
      "fetch(",
      "XMLHttpRequest",
      "cookie",
      "localStorage",
      "innerHTML",
      "eval(",
    ]) {
      expect(code).not.toContain(banned)
    }
  })

  test("opens the capture page in a popup with title, address and selection", () => {
    const { opened, openedName, navigated } = run({
      title: "Bài viết & ghi chú",
      href: "https://example.com/a?b=1#c",
      selection: "Đoạn được chọn\ndòng hai",
    })
    expect(openedName).toBe("anhpw-capture")
    expect(navigated).toBe("")
    const url = new URL(opened)
    expect(url.origin + url.pathname).toBe("https://anh.pw/notes/capture")
    expect(parseCaptureParams(url.search)).toEqual({
      title: "Bài viết & ghi chú",
      url: "https://example.com/a?b=1#c",
      text: "Đoạn được chọn\ndòng hai",
      note: "",
      via: "clipper",
    })
  })

  test("a huge selection is cut so the address stays short and still decodes", () => {
    const { opened } = run({
      title: "T".repeat(5_000),
      href: "https://example.com/",
      selection: "ệ".repeat(20_000),
    })
    expect(opened.length).toBeLessThan(8_000)
    const parsed = parseCaptureParams(new URL(opened).search)
    expect(parsed.text.length).toBeGreaterThan(400)
    expect(/^ệ+$/.test(parsed.text)).toBe(true)
    expect(parsed.title.length).toBe(300)

    // A cut in the middle of a character leaves no broken character behind.
    const odd = run({
      title: "t",
      href: "https://example.com/",
      selection: `ab${"ệ".repeat(2_000)}`,
    })
    expect(/^abệ+$/.test(parseCaptureParams(new URL(odd.opened).search).text)).toBe(true)
  })

  test("a blocked popup falls back to opening the capture page in the tab", () => {
    const { navigated } = run({
      title: "t",
      href: "https://example.com/",
      selection: "",
      popupBlocked: true,
    })
    expect(navigated.startsWith("https://anh.pw/notes/capture?via=share&")).toBe(true)
  })
})
