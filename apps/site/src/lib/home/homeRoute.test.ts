import { describe, expect, it } from "bun:test"
import { buildHomeUrl, parseHomeRouteState, shouldFetchFeedOnMount } from "./homeRoute"

describe("parseHomeRouteState", () => {
  it("defaults to stream / all / auto", () => {
    expect(parseHomeRouteState({ searchParams: "" })).toEqual({
      initialView: "stream",
      initialType: "all",
      initialTag: undefined,
      initialQuery: "",
      initialCols: "auto",
      hasExplicitCols: false,
    })
  })

  it("uses fixedType for /links and /quotes segments", () => {
    const links = parseHomeRouteState({ searchParams: "?tag=dev&cols=2", fixedType: "link" })
    expect(links.initialType).toBe("link")
    expect(links.initialTag).toBe("dev")
    expect(links.initialCols).toBe("2")
    expect(links.hasExplicitCols).toBe(true)

    const quotes = parseHomeRouteState({ searchParams: "?type=image", fixedType: "quote" })
    expect(quotes.initialType).toBe("quote")
  })

  it("parses valid query params on /", () => {
    const parsed = parseHomeRouteState({
      searchParams: "?view=notes&type=code&tag=ts&q=bun&cols=3",
    })
    expect(parsed).toEqual({
      initialView: "notes",
      initialType: "code",
      initialTag: "ts",
      initialQuery: "bun",
      initialCols: "3",
      hasExplicitCols: true,
    })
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
  it("maps link and quote stream types to /links and /quotes URL segments", () => {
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
  })

  it("keeps other types on / with ?type=", () => {
    expect(
      buildHomeUrl({
        activeView: "stream",
        activeType: "code",
        columnMode: "2",
        searchQuery: "astro",
      }),
    ).toBe("/?type=code&cols=2&q=astro")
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

  it("does not keep /links or /quotes when switching away from stream view", () => {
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
