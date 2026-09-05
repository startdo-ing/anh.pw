import { describe, expect, it } from "bun:test"
import { createPreviewToken, verifyPreviewToken } from "./preview"

describe("preview tokens", () => {
  it("creates and verifies valid tokens for content items", () => {
    const contentId = "post-uuid-1234-5678"
    const token = createPreviewToken(contentId)

    expect(typeof token).toBe("string")
    expect(verifyPreviewToken(contentId, token)).toBe(true)
    expect(verifyPreviewToken("different-post-id", token)).toBe(false)
  })

  it("rejects tampered or malformed tokens", () => {
    const contentId = "post-uuid-1234-5678"
    const token = createPreviewToken(contentId)

    expect(verifyPreviewToken(contentId, `${token}tampered`)).toBe(false)
    expect(verifyPreviewToken(contentId, "invalid-token-without-dot")).toBe(false)
    expect(verifyPreviewToken(contentId, "invalid.format.extra")).toBe(false)
  })
})
