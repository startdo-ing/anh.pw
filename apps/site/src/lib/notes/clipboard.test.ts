import { describe, expect, test } from "bun:test"
import {
  appendClipboardContent,
  combineClipboardParts,
  extensionForImageMime,
  isClipboardPermissionError,
  normalizeClipboardText,
  readClipboardContent,
} from "./clipboard"

describe("notes clipboard helpers", () => {
  test("normalizes whitespace and converts iframe embeds to markdown", () => {
    expect(normalizeClipboardText("   hello world \n ")).toBe("hello world")
    expect(
      normalizeClipboardText(
        '  <iframe src="https://www.youtube.com/embed/abc123" width="560"></iframe>  ',
      ),
    ).toBe("@[embed](https://www.youtube.com/embed/abc123)")
    expect(normalizeClipboardText("   \n\t  ")).toBe("")
  })

  test("combines and appends clipboard markdown cleanly without clobbering drafts", () => {
    expect(combineClipboardParts(["  first  ", "", "  second "])).toBe("first\n\nsecond")
    expect(appendClipboardContent("", "new snippet")).toBe("new snippet")
    expect(appendClipboardContent("existing draft\n", "new snippet")).toBe(
      "existing draft\n\nnew snippet",
    )
    expect(appendClipboardContent("existing draft", "")).toBe("existing draft")
  })

  test("maps image mime types and permission error names", () => {
    expect(extensionForImageMime("image/png")).toBe("png")
    expect(extensionForImageMime("image/jpeg")).toBe("jpg")
    expect(extensionForImageMime("image/svg+xml")).toBe("svg")
    expect(extensionForImageMime("image/unknown")).toBe("png")

    expect(isClipboardPermissionError(new DOMException("Denied", "NotAllowedError"))).toBe(true)
    expect(isClipboardPermissionError({ name: "SecurityError" })).toBe(true)
    expect(isClipboardPermissionError(new Error("Generic"))).toBe(false)
  })

  test("reads images and text via clipboard.read()", async () => {
    const pngBlob = new Blob(["fake-png"], { type: "image/png" })
    const textBlob = new Blob(["  Caption text  "], { type: "text/plain" })
    const mockClipboard: Partial<Clipboard> = {
      read: async () =>
        [
          {
            types: ["image/png", "text/plain"],
            getType: async (type: string) => (type === "image/png" ? pngBlob : textBlob),
          },
        ] as unknown as ClipboardItems,
    }

    const result = await readClipboardContent(mockClipboard)
    expect(result.unsupported).toBe(false)
    expect(result.permissionDenied).toBe(false)
    expect(result.text).toBe("Caption text")
    expect(result.images).toHaveLength(1)
    expect(result.images[0]?.name).toBe("clipboard-image.png")
    expect(result.images[0]?.type).toBe("image/png")
  })

  test("falls back to readText() when clipboard.read() is unavailable or throws non-permission error", async () => {
    const result = await readClipboardContent({
      read: async () => {
        throw new DOMException("Unsupported", "NotSupportedError")
      },
      readText: async () => "  copied link https://anh.pw  ",
    })

    expect(result).toEqual({
      text: "copied link https://anh.pw",
      images: [],
      permissionDenied: false,
      unsupported: false,
    })
  })

  test("reports permissionDenied when clipboard.read() throws NotAllowedError", async () => {
    let readTextCalled = false
    const result = await readClipboardContent({
      read: async () => {
        throw new DOMException("Permission denied", "NotAllowedError")
      },
      readText: async () => {
        readTextCalled = true
        return "should not run"
      },
    })

    expect(readTextCalled).toBe(false)
    expect(result).toEqual({
      text: "",
      images: [],
      permissionDenied: true,
      unsupported: false,
    })
  })

  test("reports unsupported when clipboard API is missing", async () => {
    const result = await readClipboardContent({})
    expect(result).toEqual({
      text: "",
      images: [],
      permissionDenied: false,
      unsupported: true,
    })
  })
})
