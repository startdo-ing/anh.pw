import { expect, test } from "bun:test"
import { buildInboxSource } from "./model"
import { describeInboxContent } from "./preview"

test("a clipped link: title from the owner's line, link card from the details block", () => {
  const content = [
    "Đọc lại cuối tuần",
    "",
    "[Introducing runes](https://svelte.dev/blog/runes)",
    ":::link-details[https://svelte.dev/blog/runes]",
    "title: Introducing runes",
    "description: Rethinking reactivity",
    "image: https://cdn.example/cover.png",
    ":::",
    "",
    "> Runes are symbols.",
  ].join("\n")
  const preview = describeInboxContent(
    content,
    null,
    buildInboxSource("clipper", { url: "https://svelte.dev/blog/runes" }),
  )
  expect(preview.title).toBe("Đọc lại cuối tuần")
  expect(preview.link).toEqual({
    url: "https://svelte.dev/blog/runes",
    host: "svelte.dev",
    title: "Introducing runes",
    description: "Rethinking reactivity",
    image: "https://cdn.example/cover.png",
  })
  expect(preview.excerpt).not.toContain(":::")
  expect(preview.images).toEqual([])
})

test("pictures, recordings and checklists are found; unsafe addresses are dropped", () => {
  const preview = describeInboxContent(
    [
      "Hoá đơn",
      "![a](https://picsum.photos/seed/x/640/480)",
      "![b](/media/photo.jpg)",
      "![c](javascript:alert(1))",
      "![d](data:image/svg+xml;base64,AAAA)",
      "[Audio recording](https://cdn.example/media/voice.webm)",
      "[a pdf](https://cdn.example/file.pdf)",
      "- [ ] một",
      "- [x] hai",
      "```\n![in code](https://cdn.example/code.png)\n```",
    ].join("\n"),
  )
  expect(preview.images).toEqual(["https://picsum.photos/seed/x/640/480", "/media/photo.jpg"])
  expect(preview.audio).toEqual([
    { url: "https://cdn.example/media/voice.webm", label: "Audio recording" },
  ])
  expect(preview.checklist).toBe(2)
  expect(preview.link).toBeNull()
})

test("plain text, empty text and long text", () => {
  expect(describeInboxContent("Chỉ một dòng")).toMatchObject({
    title: "Chỉ một dòng",
    excerpt: "Chỉ một dòng",
    link: null,
    images: [],
    audio: [],
    checklist: 0,
  })
  expect(describeInboxContent("").excerpt).toBe("")
  expect(describeInboxContent("x".repeat(5_000)).excerpt.length).toBeLessThanOrEqual(320)
})
