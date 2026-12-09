import { describe, expect, it } from "bun:test"
import {
  buildHomeUrl,
  getPathForFilterType,
  parseHomeRouteState,
  shouldFetchFeedOnMount,
} from "./homeRoute"

describe("getPathForFilterType", () => {
  it("maps every filter type to its URL segment", () => {
    expect(getPathForFilterType("all")).toBe("/")
    expect(getPathForFilterType("post")).toBe("/posts")
    expect(getPathForFilterType("article")).toBe("/articles")
    expect(getPathForFilterType("image")).toBe("/images")
    expect(getPathForFilterType("link")).toBe("/links")
    expect(getPathForFilterType("code")).toBe("/code")
    expect(getPathForFilterType("video")).toBe("/videos")
    expect(getPathForFilterType("quote")).toBe("/quotes")
    expect(getPathForFilterType("note")).toBe("/public-notes")
  })
})

describe("parseHomeRouteState", () => {
  it("defaults to stream / all / auto", () => {
    expect(parseHomeRouteState({ searchParams: "" })).toEqual({
      initialView: "stream",
      initialType: "all",
      initialTag: undefined,
      initialDate: undefined,
      initialQuery: "",
      initialCols: "auto",
      hasExplicitCols: false,
    })
  })

  it("uses fixedType for type URL segments", () => {
    const links = parseHomeRouteState({ searchParams: "?tag=dev&cols=2", fixedType: "link" })
    expect(links.initialType).toBe("link")
    expect(links.initialTag).toBe("dev")
    expect(links.initialCols).toBe("2")
    expect(links.hasExplicitCols).toBe(true)

    const quotes = parseHomeRouteState({ searchParams: "?type=image", fixedType: "quote" })
    expect(quotes.initialType).toBe("quote")

    const code = parseHomeRouteState({ searchParams: "", fixedType: "code" })
    expect(code.initialType).toBe("code")
  })

  it("parses valid query params on /", () => {
    const parsed = parseHomeRouteState({
      searchParams: "?view=notes&type=code&tag=ts&date=2026-12-05&q=bun&cols=3",
    })
    expect(parsed).toEqual({
      initialView: "notes",
      initialType: "code",
      initialTag: "ts",
      initialDate: "2026-12-05",
      initialQuery: "bun",
      initialCols: "3",
      hasExplicitCols: true,
    })
  })

  it("ignores invalid date param", () => {
    const parsed = parseHomeRouteState({ searchParams: "?date=not-a-date" })
    expect(parsed.initialDate).toBeUndefined()
  })

  it("ignores invalid view, type, and cols", () => {
    const parsed = parseHomeRouteState({
      searchParams: "?view=invalid&type=unknown&cols=99",
    })
    expect(parsed.initialView).toBe("stream")
    expect(parsed.initialType).toBe("all")
    expect(parsed.initialCols).toBe("auto")
    expect(parsed.hasExplicitCols).toBe(false)
  })
})

describe("buildHomeUrl", () => {
  it("maps every stream filter type to its URL segment without ?type=", () => {
    expect(
      buildHomeUrl({
        activeView: "stream",
        activeType: "link",
        columnMode: "auto",
        searchQuery: "",
      }),
    ).toBe("/links")

    expect(
      buildHomeUrl({
        activeView: "stream",
        activeType: "quote",
        columnMode: "auto",
        searchQuery: "",
        activeTag: "design",
        lang: "en",
      }),
    ).toBe("/quotes?lang=en&tag=design")

    expect(
      buildHomeUrl({
        activeView: "stream",
        activeType: "code",
        columnMode: "2",
        searchQuery: "astro",
      }),
    ).toBe("/code?cols=2&q=astro")

    expect(
      buildHomeUrl({
        activeView: "stream",
        activeType: "image",
        columnMode: "auto",
        searchQuery: "",
      }),
    ).toBe("/images")

    expect(
      buildHomeUrl({
        activeView: "stream",
        activeType: "article",
        columnMode: "auto",
        searchQuery: "",
      }),
    ).toBe("/articles")

    expect(
      buildHomeUrl({
        activeView: "stream",
        activeType: "video",
        columnMode: "auto",
        searchQuery: "",
      }),
    ).toBe("/videos")

    expect(
      buildHomeUrl({
        activeView: "stream",
        activeType: "post",
        columnMode: "auto",
        searchQuery: "",
      }),
    ).toBe("/posts")

    expect(
      buildHomeUrl({
        activeView: "stream",
        activeType: "note",
        columnMode: "auto",
        searchQuery: "",
      }),
    ).toBe("/public-notes")
  })

  it("returns / when reset to unfiltered stream", () => {
    expect(
      buildHomeUrl({
        activeView: "stream",
        activeType: "all",
        columnMode: "auto",
        searchQuery: "",
      }),
    ).toBe("/")
  })

  it("does not keep type segments when switching away from stream view", () => {
    expect(
      buildHomeUrl({
        activeView: "films",
        activeType: "quote",
        columnMode: "auto",
        searchQuery: "",
      }),
    ).toBe("/?view=films")
  })
})

describe("shouldFetchFeedOnMount", () => {
  it("returns false when SSR already loaded matching filters", () => {
    expect(
      shouldFetchFeedOnMount(
        { type: "quote", tag: undefined, query: "" },
        { type: "quote", tag: undefined, query: "" },
      ),
    ).toBe(false)
  })

  it("returns false for note type", () => {
    expect(
      shouldFetchFeedOnMount(
        { type: "all", tag: undefined, query: "" },
        { type: "note", tag: undefined, query: "" },
      ),
    ).toBe(false)
  })

  it("returns true when client filter differs from SSR filter", () => {
    expect(
      shouldFetchFeedOnMount(
        { type: "all", tag: undefined, query: "" },
        { type: "link", tag: undefined, query: "" },
      ),
    ).toBe(true)
  })
})
