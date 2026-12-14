import { describe, expect, test } from "bun:test"
import {
  appendClipboardContent,
  type ClipboardUploadProgress,
  combineClipboardParts,
  dataUriToImageFile,
  extensionForImageMime,
  formatClipboardProgressLabel,
  getClipboardPermissionDeniedMessage,
  isClipboardPermissionError,
  normalizeClipboardText,
  readClipboardContent,
  replaceHtmlImagePlaceholder,
  resolveClipboardPayloadToMarkdown,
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
    expect(result.htmlImages).toEqual([])
    expect(result.images).toHaveLength(1)
    expect(result.images[0]?.name).toBe("clipboard-image.png")
    expect(result.images[0]?.type).toBe("image/png")
  })

  test("decodes base64 and utf8 data URI images into File objects", () => {
    const pngFile = dataUriToImageFile("data:image/png;base64,aGVsbG8=", 0)
    expect(pngFile).not.toBeNull()
    expect(pngFile?.name).toBe("clipboard-image.png")
    expect(pngFile?.type).toBe("image/png")

    const svgFile = dataUriToImageFile("data:image/svg+xml,%3Csvg%3E%3C%2Fsvg%3E", 1)
    expect(svgFile).not.toBeNull()
    expect(svgFile?.name).toBe("clipboard-image-2.svg")
  })

  test("replaces html image placeholders in-place and falls back cleanly on failed imports", async () => {
    const payload = {
      text: "Intro\n\n![Chart](__ANH_CLIP_IMG_0__)\n\nMiddle\n\n![Inline](__ANH_CLIP_IMG_1__)\n\n![BrokenData](__ANH_CLIP_IMG_2__)",
      images: [],
      htmlImages: [
        {
          placeholder: "__ANH_CLIP_IMG_0__",
          src: "https://remote.example/chart.png",
          alt: "Chart",
        },
        {
          placeholder: "__ANH_CLIP_IMG_1__",
          src: "https://blocked.example/secret.png",
          alt: "Inline",
        },
        {
          placeholder: "__ANH_CLIP_IMG_2__",
          src: "data:image/png;base64,aGVsbG8=",
          alt: "BrokenData",
        },
      ],
      permissionDenied: false,
      unsupported: false,
    }

    const resolved = await resolveClipboardPayloadToMarkdown(payload, {
      importUrl: async (url) =>
        url === "https://remote.example/chart.png" ? "https://assets.anh.pw/media/chart.png" : null,
      uploadFile: async () => null,
    })

    expect(resolved.uploadedCount).toBe(1)
    expect(resolved.failedCount).toBe(2)
    expect(resolved.markdown).toBe(
      [
        "Intro",
        "",
        "![Chart](https://assets.anh.pw/media/chart.png)",
        "",
        "Middle",
        "",
        "![Inline](https://blocked.example/secret.png)",
      ].join("\n"),
    )
  })

  test("replaceHtmlImagePlaceholder handles both replacement URL and removal", () => {
    const md = "A ![pic](__ANH_CLIP_IMG_0__) B"
    expect(replaceHtmlImagePlaceholder(md, "__ANH_CLIP_IMG_0__", "https://cdn/pic.png")).toBe(
      "A ![pic](https://cdn/pic.png) B",
    )
    expect(replaceHtmlImagePlaceholder(md, "__ANH_CLIP_IMG_0__", null)).toBe("A  B")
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
      htmlImages: [],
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
      htmlImages: [],
      permissionDenied: true,
      unsupported: false,
    })
  })

  test("reports unsupported when clipboard API is missing", async () => {
    const result = await readClipboardContent({})
    expect(result).toEqual({
      text: "",
      images: [],
      htmlImages: [],
      permissionDenied: false,
      unsupported: true,
    })
  })

  test("returns device-appropriate permission denied guidance", () => {
    expect(getClipboardPermissionDeniedMessage(true)).toContain("Tap and hold")
    expect(getClipboardPermissionDeniedMessage(false)).toContain("⌘V / Ctrl+V")
  })

  test("uploads concurrently, emits progress updates, and preserves direct image order", async () => {
    const progressEvents: ClipboardUploadProgress[] = []
    let activeWorkers = 0
    let maxConcurrentWorkers = 0

    const payload = {
      text: "A ![One](__ANH_CLIP_IMG_0__) B ![Two](__ANH_CLIP_IMG_1__)",
      images: [
        new File(["1"], "first.png", { type: "image/png" }),
        new File(["2"], "second.png", { type: "image/png" }),
      ],
      htmlImages: [
        { placeholder: "__ANH_CLIP_IMG_0__", src: "https://ex.com/1.png", alt: "One" },
        { placeholder: "__ANH_CLIP_IMG_1__", src: "https://ex.com/2.png", alt: "Two" },
      ],
      permissionDenied: false,
      unsupported: false,
    }

    const result = await resolveClipboardPayloadToMarkdown(payload, {
      concurrency: 2,
      importUrl: async (url) => {
        activeWorkers += 1
        maxConcurrentWorkers = Math.max(maxConcurrentWorkers, activeWorkers)
        await new Promise((r) => setTimeout(r, url.endsWith("1.png") ? 15 : 5))
        activeWorkers -= 1
        return url.replace("https://ex.com/", "https://cdn/")
      },
      uploadFile: async (file) => {
        activeWorkers += 1
        maxConcurrentWorkers = Math.max(maxConcurrentWorkers, activeWorkers)
        await new Promise((r) => setTimeout(r, file.name === "first.png" ? 15 : 2))
        activeWorkers -= 1
        return `https://cdn/${file.name}`
      },
      onProgress: (p) => progressEvents.push(p),
    })

    expect(maxConcurrentWorkers).toBe(2)
    expect(result.cancelled).toBe(false)
    expect(result.uploadedCount).toBe(4)
    expect(result.markdown).toBe(
      [
        "A ![One](https://cdn/1.png) B ![Two](https://cdn/2.png)",
        "",
        "![first.png](https://cdn/first.png)",
        "",
        "![second.png](https://cdn/second.png)",
      ].join("\n"),
    )
    expect(progressEvents[0]?.percent).toBe(0)
    expect(progressEvents[progressEvents.length - 1]).toMatchObject({
      completed: 4,
      total: 4,
      percent: 100,
      cancelled: false,
    })
  })

  test("cancels cleanly via AbortSignal and resolves unstarted placeholders to fallbacks", async () => {
    const controller = new AbortController()
    const payload = {
      text: "![A](__ANH_CLIP_IMG_0__) ![B](__ANH_CLIP_IMG_1__) ![C](__ANH_CLIP_IMG_2__)",
      images: [],
      htmlImages: [
        { placeholder: "__ANH_CLIP_IMG_0__", src: "https://ex.com/a.png", alt: "A" },
        { placeholder: "__ANH_CLIP_IMG_1__", src: "https://ex.com/b.png", alt: "B" },
        { placeholder: "__ANH_CLIP_IMG_2__", src: "data:image/png;base64,aGVsbG8=", alt: "C" },
      ],
      permissionDenied: false,
      unsupported: false,
    }

    const result = await resolveClipboardPayloadToMarkdown(payload, {
      concurrency: 1,
      signal: controller.signal,
      importUrl: async (url) => {
        controller.abort()
        return url.replace("https://ex.com/", "https://cdn/")
      },
    })

    expect(result.cancelled).toBe(true)
    expect(result.uploadedCount).toBe(1)
    expect(result.markdown).toBe("![A](https://cdn/a.png) ![B](https://ex.com/b.png)")
  })

  test("formats progress labels for single and multi-image uploads", () => {
    expect(
      formatClipboardProgressLabel({
        completed: 0,
        total: 1,
        uploaded: 0,
        failed: 0,
        percent: 64,
        cancelled: false,
      }),
    ).toBe("Uploading clipboard image (64%)...")

    expect(
      formatClipboardProgressLabel(
        {
          completed: 3,
          total: 10,
          uploaded: 3,
          failed: 0,
          percent: 30,
          cancelled: false,
        },
        "pasted",
      ),
    ).toBe("Uploading pasted images (3/10 · 30%)...")
  })
})
