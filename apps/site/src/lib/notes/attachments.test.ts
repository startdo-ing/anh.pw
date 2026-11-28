import { describe, expect, test } from "bun:test"
import {
  classifyAttachmentCategory,
  extractFileExtension,
  extractMemoAttachmentRefs,
  formatAttachmentExtLabel,
  stripMarkdownForPreview,
} from "./attachments"

describe("notes attachment helpers", () => {
  test("extractFileExtension and formatAttachmentExtLabel handle URLs with query strings", () => {
    expect(extractFileExtension("https://cdn.example.com/media/photo.png?width=400")).toBe("png")
    expect(extractFileExtension("document.PDF")).toBe("pdf")
    expect(formatAttachmentExtLabel("vector.svg", "image/svg+xml")).toBe("SVG")
    expect(formatAttachmentExtLabel("noext", "audio/mpeg")).toBe("MPEG")
  })

  test("classifyAttachmentCategory separates media, audio, and documents", () => {
    expect(classifyAttachmentCategory("shot.png", "image/png")).toBe("media")
    expect(classifyAttachmentCategory("clip.mp4", "video/mp4")).toBe("media")
    expect(classifyAttachmentCategory("voice.mp3", "audio/mpeg")).toBe("audio")
    expect(classifyAttachmentCategory("spec.pdf", "application/pdf")).toBe("documents")
    expect(classifyAttachmentCategory("notes.webp")).toBe("media")
    expect(classifyAttachmentCategory("podcast.m4a")).toBe("audio")
  })

  test("extractMemoAttachmentRefs extracts markdown images and attachment files while ignoring web URLs and code blocks", () => {
    const content = [
      "Check this website [GitHub](https://github.com/RivoLink/leaf)",
      "![screenshot](https://assets.anh.pw/media/123/image.png)",
      "Download [report](https://assets.anh.pw/files/q4-report.pdf)",
      "```md",
      "![ignored](https://example.com/inside-code.png)",
      "```",
    ].join("\n")

    const refs = extractMemoAttachmentRefs(content, {
      attachments: [{ url: "https://assets.anh.pw/audio/note.mp3", filename: "note.mp3" }],
    })

    expect(refs).toEqual([
      {
        url: "https://assets.anh.pw/media/123/image.png",
        filename: "screenshot",
        mime: undefined,
      },
      {
        url: "https://assets.anh.pw/files/q4-report.pdf",
        filename: "report",
        mime: undefined,
      },
      {
        url: "https://assets.anh.pw/audio/note.mp3",
        filename: "note.mp3",
        mime: undefined,
      },
    ])
  })

  test("stripMarkdownForPreview cleans markdown formatting for calendar cells", () => {
    const md = "## Meeting\n- [ ] buy sugar\nCheck [link](https://example.com) ![img](a.png)"
    expect(stripMarkdownForPreview(md)).toBe("Meeting buy sugar Check link [img]")
  })
})
