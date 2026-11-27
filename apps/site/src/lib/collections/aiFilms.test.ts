import { describe, expect, test } from "bun:test"
import { buildAiFilmCollection, CURATED_AI_FILMS, type FilmSourceItem } from "./aiFilms"

describe("buildAiFilmCollection", () => {
  test("returns curated AI films when no DB videos exist", () => {
    const films = buildAiFilmCollection([])
    expect(films.length).toBe(CURATED_AI_FILMS.length)
    expect(films[0]?.source).toBe("curated")
    expect(films[0]?.watchUrl).toContain("youtube.com")
  })

  test("prepends published CMS video and film-tagged links with external watchUrl metadata", () => {
    const dbItems: FilmSourceItem[] = [
      {
        id: "1",
        type: "video",
        slug: "my-veo-pick",
        title: "Cool Veo Short",
        summary: "Found this impressive AI short on YouTube",
        externalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        publishedAt: "2026-10-01T00:00:00.000Z",
        tagNames: ["veo", "ai-film"],
        readingMinutes: 2,
      },
      {
        id: "2",
        type: "link",
        slug: "fb-ai-film-share",
        title: "Viral FB AI Short",
        summary: "Great sci-fi AI short shared on Facebook",
        externalUrl: "https://www.facebook.com/watch/?v=123456789",
        publishedAt: "2026-10-02T00:00:00.000Z",
        tagNames: ["ai-film"],
      },
      {
        id: "3",
        type: "post",
        slug: "ignore-non-video",
        title: "Text Post",
        summary: "Not a video",
        externalUrl: null,
        publishedAt: "2026-10-01T00:00:00.000Z",
        tagNames: [],
      },
    ]

    const films = buildAiFilmCollection(dbItems)
    expect(films[0]?.slug).toBe("my-veo-pick")
    expect(films[0]?.source).toBe("cms")
    expect(films[0]?.platform).toBe("YouTube")
    expect(films[0]?.sourceDomain).toBe("youtube.com")
    expect(films[0]?.creator).toBeNull()
    expect(films[0]?.youtubeId).toBe("dQw4w9WgXcQ")
    expect(films[0]?.thumbnailUrl).toBe("https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg")

    expect(films[1]?.slug).toBe("fb-ai-film-share")
    expect(films[1]?.platform).toBe("Facebook")
    expect(films[1]?.sourceDomain).toBe("facebook.com")
    expect(films[1]?.watchUrl).toBe("https://www.facebook.com/watch/?v=123456789")
    expect(films.length).toBe(CURATED_AI_FILMS.length + 2)
  })
})
