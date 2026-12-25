import { describe, expect, test } from "bun:test"
import { loadTestEnv } from "../../test/loadEnv"

loadTestEnv()
process.env.DATABASE_URL ??= "postgres://unused:unused@127.0.0.1:1/unused"

const { isActiveContentType } = await import("./storage")

describe("isActiveContentType", () => {
  test("flags types a browser would execute when the CDN URL is opened directly", () => {
    for (const type of [
      "text/html",
      "TEXT/HTML; charset=utf-8",
      "image/svg+xml",
      "application/xhtml+xml",
      "application/xml",
      "text/javascript",
    ]) {
      expect(isActiveContentType(type)).toBe(true)
    }
  })

  test("leaves ordinary media and documents inline", () => {
    for (const type of [
      "image/png",
      "image/jpeg",
      "image/webp",
      "video/mp4",
      "audio/ogg",
      "application/pdf",
      "text/plain",
      "application/octet-stream",
      "",
    ]) {
      expect(isActiveContentType(type)).toBe(false)
    }
  })
})
