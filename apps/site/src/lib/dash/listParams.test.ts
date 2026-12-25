import { describe, expect, it } from "bun:test"
import {
  buildListUrl,
  COMMENTS_DEFAULTS,
  hasActiveFilters,
  POSTS_DEFAULTS,
  paginate,
  parseCommentsListParams,
  parsePostsListParams,
  parseTagsListParams,
} from "./listParams"

const qs = (query: string) => new URLSearchParams(query)

describe("parsePostsListParams", () => {
  it("falls back to defaults for an empty or hostile query", () => {
    expect(parsePostsListParams(qs(""))).toEqual(POSTS_DEFAULTS)
    expect(parsePostsListParams(qs("status=nope&type=<script>&sort=drop&page=-4"))).toEqual(
      POSTS_DEFAULTS,
    )
  })

  it("reads every filter", () => {
    expect(
      parsePostsListParams(
        qs("status=draft&type=article&q=%20hello%20%20world%20&tag=meta&sort=oldest&page=3"),
      ),
    ).toEqual({
      status: "draft",
      type: "article",
      q: "hello world",
      tag: "meta",
      sort: "oldest",
      page: 3,
    })
  })

  it("accepts the legacy published status", () => {
    expect(parsePostsListParams(qs("status=published")).status).toBe("public")
  })

  it("caps the length of free text", () => {
    expect(parsePostsListParams(qs(`q=${"a".repeat(500)}`)).q.length).toBe(120)
  })
})

describe("parseCommentsListParams and parseTagsListParams", () => {
  it("defaults comments to the pending queue", () => {
    expect(parseCommentsListParams(qs(""))).toEqual(COMMENTS_DEFAULTS)
    expect(parseCommentsListParams(qs("status=spam&sort=oldest&q=x&page=2"))).toEqual({
      status: "spam",
      sort: "oldest",
      q: "x",
      page: 2,
    })
  })

  it("validates the tag sort", () => {
    expect(parseTagsListParams(qs("sort=most&q=Dev"))).toEqual({ q: "Dev", sort: "most" })
    expect(parseTagsListParams(qs("sort=random")).sort).toBe("name")
  })
})

describe("buildListUrl", () => {
  const current = { ...POSTS_DEFAULTS, status: "draft" as const, q: "bun", page: 3 }

  it("leaves default values out of the address", () => {
    expect(buildListUrl("/dash/posts", POSTS_DEFAULTS, POSTS_DEFAULTS)).toBe("/dash/posts")
    expect(buildListUrl("/dash/posts", current, POSTS_DEFAULTS)).toBe(
      "/dash/posts?status=draft&q=bun&page=3",
    )
  })

  it("goes back to page 1 when a filter changes", () => {
    expect(buildListUrl("/dash/posts", current, POSTS_DEFAULTS, { status: "public" })).toBe(
      "/dash/posts?status=public&q=bun",
    )
  })

  it("keeps the other filters when only the page changes", () => {
    expect(buildListUrl("/dash/posts", current, POSTS_DEFAULTS, { page: 4 })).toBe(
      "/dash/posts?status=draft&q=bun&page=4",
    )
  })

  it("encodes text safely", () => {
    expect(buildListUrl("/dash/posts", POSTS_DEFAULTS, POSTS_DEFAULTS, { q: "a&b=c #d" })).toBe(
      "/dash/posts?q=a%26b%3Dc+%23d",
    )
  })

  it("keeps a non-default status that is the default elsewhere", () => {
    expect(
      buildListUrl("/dash/comments", COMMENTS_DEFAULTS, COMMENTS_DEFAULTS, { status: "all" }),
    ).toBe("/dash/comments?status=all")
  })
})

describe("hasActiveFilters", () => {
  it("ignores page and sort", () => {
    expect(hasActiveFilters({ ...POSTS_DEFAULTS, page: 4, sort: "title" }, POSTS_DEFAULTS)).toBe(
      false,
    )
    expect(hasActiveFilters({ ...POSTS_DEFAULTS, tag: "meta" }, POSTS_DEFAULTS)).toBe(true)
  })
})

describe("paginate", () => {
  it("handles an empty list", () => {
    expect(paginate(0, 1, 25)).toMatchObject({
      page: 1,
      pageCount: 1,
      from: 0,
      to: 0,
      offset: 0,
      hasPrev: false,
      hasNext: false,
      pages: [1],
    })
  })

  it("computes ranges and neighbours", () => {
    expect(paginate(132, 2, 25)).toMatchObject({
      page: 2,
      pageCount: 6,
      from: 26,
      to: 50,
      offset: 25,
      hasPrev: true,
      hasNext: true,
    })
    expect(paginate(132, 6, 25)).toMatchObject({ from: 126, to: 132, hasNext: false })
  })

  it("clamps a page past the end", () => {
    expect(paginate(30, 99, 25).page).toBe(2)
    expect(paginate(30, Number.NaN, 25).page).toBe(1)
  })

  it("collapses long ranges with gaps", () => {
    expect(paginate(500, 10, 25).pages).toEqual([1, "gap", 9, 10, 11, "gap", 20])
    expect(paginate(500, 1, 25).pages).toEqual([1, 2, "gap", 20])
    expect(paginate(100, 3, 25).pages).toEqual([1, 2, 3, 4])
  })
})
