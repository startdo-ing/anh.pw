import { describe, expect, test } from "bun:test"
import { slugifyMediaTag } from "./mediaTags"

describe("slugifyMediaTag", () => {
  test("lowercases and hyphenates", () => {
    expect(slugifyMediaTag("OG Image")).toBe("og-image")
  })

  test("strips non-alphanumeric characters", () => {
    expect(slugifyMediaTag("Logo!!! 2024")).toBe("logo-2024")
  })

  test("trims whitespace", () => {
    expect(slugifyMediaTag("  archive  ")).toBe("archive")
  })

  test("returns empty for symbols-only names", () => {
    expect(slugifyMediaTag("!!!")).toBe("")
  })
})
