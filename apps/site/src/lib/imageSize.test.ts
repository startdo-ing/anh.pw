import { describe, expect, test } from "bun:test"
import {
  applyImageSizesToHtml as pkgApplyImageSizesToHtml,
  parseImageAlt as pkgParseImageAlt,
} from "@startdoing/markdown-editor/render"
import {
  getAttachmentImageSizeInMarkdown,
  setAttachmentImageSizeInMarkdown,
} from "../../node_modules/@startdoing/markdown-editor/dist/core/attachment-refs.js"
import {
  applyImageSizesToHtml,
  escapeImageSizePipes,
  findMarkdownImagesInText,
  parseImageAlt,
  setImageSizeInText,
} from "./imageSize"

describe("imageSize", () => {
  test("parses presets and free widths", () => {
    expect(parseImageAlt("cat|inline")).toEqual({ alt: "cat", size: "inline", width: null })
    expect(parseImageAlt("cat|small")).toEqual({ alt: "cat", size: "small", width: 240 })
    expect(parseImageAlt("cat\\|small")).toEqual({ alt: "cat", size: "small", width: 240 })
    expect(parseImageAlt("|350")).toEqual({ alt: "", size: "350", width: 350 })
    expect(parseImageAlt("a|b")).toEqual({ alt: "a|b", size: null, width: null })
    expect(pkgParseImageAlt("icon|inline")).toEqual({ alt: "icon", size: "inline", width: null })
  })

  test("finds images and skips fenced code", () => {
    const md = "![a|tiny](u.png)\n```\n![b](x.png)\n```\n![c](v.png)"
    const found = findMarkdownImagesInText(md)
    expect(found.map((i) => i.alt)).toEqual(["a", "c"])
    expect(found[0]?.size).toBe("tiny")
  })

  test("sets and clears size", () => {
    const md = "x ![cat](u.png) y"
    const [img] = findMarkdownImagesInText(md)
    if (!img) throw new Error("no image")
    const sized = setImageSizeInText(md, img, "medium")
    expect(sized).toBe("x ![cat|medium](u.png) y")
    const [again] = findMarkdownImagesInText(sized)
    if (!again) throw new Error("no image")
    expect(setImageSizeInText(sized, again, null)).toBe(md)
  })

  test("applies width and inline size to rendered html", () => {
    const html = applyImageSizesToHtml('<p><img src="u.png" alt="cat|large"></p>')
    expect(html).toContain('alt="cat"')
    expect(html).toContain("width:720px")
    const inlineHtml = applyImageSizesToHtml(
      '<p>Hello <img src="u.png" alt="icon|inline"> world</p>',
    )
    expect(inlineHtml).toContain('alt="icon"')
    expect(inlineHtml).toContain('data-size="inline"')
    expect(inlineHtml).toContain("height:1.2em")
    expect(pkgApplyImageSizesToHtml('<p><img src="u.png" alt="icon|inline"></p>')).toContain(
      'data-size="inline"',
    )
    expect(applyImageSizesToHtml('<img src="u" alt="plain">')).toBe('<img src="u" alt="plain">')
  })

  test("gets and updates all image usages for an attachment url", () => {
    const md = [
      'First ![one|small](/a.png) and second ![two|large](/a.png "title")',
      "Other ![other|tiny](/b.png)",
      "```",
      "![ignored|small](/a.png)",
      "```",
    ].join("\n")

    expect(getAttachmentImageSizeInMarkdown(md, "/a.png")).toEqual({
      count: 2,
      size: null,
      mixed: true,
    })

    const updated = setAttachmentImageSizeInMarkdown(md, "/a.png", "inline")
    expect(updated).toContain(
      'First ![one|inline](/a.png) and second ![two|inline](/a.png "title")',
    )
    expect(updated).toContain("Other ![other|tiny](/b.png)")
    expect(updated).toContain("![ignored|small](/a.png)")

    expect(getAttachmentImageSizeInMarkdown(updated, "/a.png")).toEqual({
      count: 2,
      size: "inline",
      mixed: false,
    })

    const cleared = setAttachmentImageSizeInMarkdown(updated, "/a.png", null)
    expect(cleared).toContain('First ![one](/a.png) and second ![two](/a.png "title")')
  })

  test("escapes image size pipes outside code blocks and inline code", () => {
    const md = [
      "| a | b |",
      "|---|---|",
      "| ![x|small](u.png) | ![|300](v.png) |",
      "inline `![c|medium](w.png)` and already escaped ![d\\|tiny](y.png)",
      "```",
      "![e|large](z.png)",
      "```",
    ].join("\n")

    expect(escapeImageSizePipes(md)).toBe(
      [
        "| a | b |",
        "|---|---|",
        "| ![x\\|small](u.png) | ![\\|300](v.png) |",
        "inline `![c|medium](w.png)` and already escaped ![d\\|tiny](y.png)",
        "```",
        "![e|large](z.png)",
        "```",
      ].join("\n"),
    )
  })
})
