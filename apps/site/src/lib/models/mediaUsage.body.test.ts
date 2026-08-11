import { describe, expect, test } from "bun:test"
import { bodyMentionsAsset } from "./mediaUsage"

describe("bodyMentionsAsset", () => {
  const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
  const cdn = "https://assets.anh.pw/media/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee-photo.png"

  test("returns false for empty body", () => {
    expect(bodyMentionsAsset("", id, cdn)).toBe(false)
  })

  test("matches full CDN URL", () => {
    expect(bodyMentionsAsset(`Hello ![x](${cdn})`, id, cdn)).toBe(true)
  })

  test("matches legacy /media/{id} path", () => {
    expect(bodyMentionsAsset(`See [/media/${id}](/media/${id})`, id, cdn)).toBe(true)
  })

  test("does not match unrelated bodies", () => {
    expect(bodyMentionsAsset("no media here", id, cdn)).toBe(false)
    expect(bodyMentionsAsset("https://assets.anh.pw/media/other-file.png", id, cdn)).toBe(false)
  })

  test("CDN match works even when cdnUrl is the only signal", () => {
    expect(bodyMentionsAsset(cdn, "different-id", cdn)).toBe(true)
  })
})
