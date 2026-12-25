import { describe, expect, it } from "bun:test"
import { DASH_ICONS } from "./icons"
import { DASH_NAV, findDashNavLocation, isDashNavActive } from "./nav"

const items = DASH_NAV.flatMap((group) => group.items)

describe("dash navigation", () => {
  it("uses unique addresses and icons that exist", () => {
    const hrefs = items.map((item) => item.href)
    expect(new Set(hrefs).size).toBe(hrefs.length)
    for (const item of items) expect(Object.keys(DASH_ICONS)).toContain(item.icon)
  })

  it("marks exactly one item active for every section and its sub-pages", () => {
    const paths = [
      "/dash",
      "/dash/",
      "/dash/posts",
      "/dash/posts/abc/edit",
      "/dash/pages/about/edit",
      "/notes",
      "/dash/reserved-paths",
      "/dash/tokens",
    ]
    for (const path of paths) {
      expect(items.filter((item) => isDashNavActive(item, path))).toHaveLength(1)
    }
  })

  it("does not confuse sections that share a prefix", () => {
    const pages = items.find((item) => item.href === "/dash/pages")
    const posts = items.find((item) => item.href === "/dash/posts")
    expect(pages && isDashNavActive(pages, "/dash/pages-extra")).toBe(false)
    expect(posts && isDashNavActive(posts, "/dash/posts/new")).toBe(true)
    expect(findDashNavLocation("/dash/comments")?.group.label).toBe("Content")
    expect(findDashNavLocation("/somewhere/else")).toBeNull()
  })
})
