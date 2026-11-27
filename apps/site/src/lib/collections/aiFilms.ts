import type { ContentType, FeedPreviewImage } from "../models/content"

export interface FilmSourceItem {
  id: string
  type: ContentType | "note"
  slug: string
  title: string
  summary: string | null
  externalUrl: string | null
  publishedAt: Date | string | null
  tagNames: string[]
  previewImages?: FeedPreviewImage[]
  excerpt?: string | null
  readingMinutes?: number
}

export interface AiFilmItem {
  id: string
  slug: string
  title: string
  creator: string | null
  platform: string
  sourceDomain: string
  duration: string | null
  youtubeId: string | null
  embedUrl: string | null
  watchUrl: string
  thumbnailUrl: string | null
  logline: string
  tags: string[]
  source: "curated" | "cms"
  postSlug?: string
}

const FILM_TAG_SET = new Set(["ai-film", "ai-films", "aifilm", "film", "films", "ai-cinema"])

export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return url
  }
}

export function detectFilmPlatform(url: string): string {
  const host = extractDomain(url).toLowerCase()
  if (host === "youtu.be" || host.endsWith("youtube.com")) return "YouTube"
  if (host === "fb.watch" || host.endsWith("facebook.com")) return "Facebook"
  if (host.endsWith("vimeo.com")) return "Vimeo"
  if (host.endsWith("tiktok.com")) return "TikTok"
  if (host === "x.com" || host === "twitter.com") return "X"
  if (host.endsWith("instagram.com")) return "Instagram"
  if (host.endsWith("threads.net") || host.endsWith("threads.com")) return "Threads"
  return host || "Web"
}

export const CURATED_AI_FILMS: AiFilmItem[] = [
  {
    id: "curated-air-head",
    slug: "air-head",
    title: "air head",
    creator: "shy kids",
    platform: "YouTube",
    sourceDomain: "youtube.com",
    duration: "1:23",
    youtubeId: "G4wJ4WeJrz4",
    embedUrl: "https://www.youtube-nocookie.com/embed/G4wJ4WeJrz4",
    watchUrl: "https://www.youtube.com/watch?v=G4wJ4WeJrz4",
    thumbnailUrl: "https://i.ytimg.com/vi/G4wJ4WeJrz4/hqdefault.jpg",
    logline:
      "A surreal, deadpan mockumentary about a man whose head is literally a yellow balloon floating through everyday life.",
    tags: ["surreal", "mockumentary", "short-film"],
    source: "curated",
  },
  {
    id: "curated-the-cleaner",
    slug: "the-cleaner",
    title: "THE CLEANER",
    creator: "Dave Clark",
    platform: "YouTube",
    sourceDomain: "youtube.com",
    duration: "1:45",
    youtubeId: "pD4q9zwWvRg",
    embedUrl: "https://www.youtube-nocookie.com/embed/pD4q9zwWvRg",
    watchUrl: "https://www.youtube.com/watch?v=pD4q9zwWvRg",
    thumbnailUrl: "https://i.ytimg.com/vi/pD4q9zwWvRg/hqdefault.jpg",
    logline:
      "Atmospheric noir thriller pairing moody rainy cinematography with synchronized audio.",
    tags: ["noir", "thriller", "short-film"],
    source: "curated",
  },
  {
    id: "curated-feast",
    slug: "feast",
    title: "Feast",
    creator: "Alex Naghavi",
    platform: "YouTube",
    sourceDomain: "youtube.com",
    duration: "2:30",
    youtubeId: "yZefgqg2OU8",
    embedUrl: "https://www.youtube-nocookie.com/embed/yZefgqg2OU8",
    watchUrl: "https://www.youtube.com/watch?v=yZefgqg2OU8",
    thumbnailUrl: "https://i.ytimg.com/vi/yZefgqg2OU8/hqdefault.jpg",
    logline: "A haunting silent-opera fable exploring ritual and visual tension.",
    tags: ["experimental", "drama", "short-film"],
    source: "curated",
  },
  {
    id: "curated-the-frost",
    slug: "the-frost",
    title: "The Frost",
    creator: "Waymark / Josh Rubin",
    platform: "YouTube",
    sourceDomain: "youtube.com",
    duration: "4:12",
    youtubeId: "DNyxZi9Gp_4",
    embedUrl: "https://www.youtube-nocookie.com/embed/DNyxZi9Gp_4",
    watchUrl: "https://www.youtube.com/watch?v=DNyxZi9Gp_4",
    thumbnailUrl: "https://i.ytimg.com/vi/DNyxZi9Gp_4/hqdefault.jpg",
    logline: "A landmark two-part sci-fi expedition across a frozen wasteland.",
    tags: ["sci-fi", "classic", "short-film"],
    source: "curated",
  },
  {
    id: "curated-mission-nowhere",
    slug: "mission-nowhere",
    title: "MISSION NOWHERE",
    creator: "Nico Pan",
    platform: "YouTube",
    sourceDomain: "youtube.com",
    duration: "2:08",
    youtubeId: "nQHzgLxwTHA",
    embedUrl: "https://www.youtube-nocookie.com/embed/nQHzgLxwTHA",
    watchUrl: "https://www.youtube.com/watch?v=nQHzgLxwTHA",
    thumbnailUrl: "https://i.ytimg.com/vi/nQHzgLxwTHA/hqdefault.jpg",
    logline:
      "Deep-space cinematic short driven by custom sound design and sweeping orbital visuals.",
    tags: ["space", "cinematic", "short-film"],
    source: "curated",
  },
  {
    id: "curated-cameo",
    slug: "cameo",
    title: "CAMEO",
    creator: "Theoretically Media",
    platform: "YouTube",
    sourceDomain: "youtube.com",
    duration: "2:15",
    youtubeId: "XS1S1N08IgU",
    embedUrl: "https://www.youtube-nocookie.com/embed/XS1S1N08IgU",
    watchUrl: "https://www.youtube.com/watch?v=XS1S1N08IgU",
    thumbnailUrl: "https://i.ytimg.com/vi/XS1S1N08IgU/hqdefault.jpg",
    logline:
      "A meta-narrative short exploring identity and cameo appearances in AI short filmmaking.",
    tags: ["meta", "narrative", "short-film"],
    source: "curated",
  },
]

function extractYoutubeId(url: string): string | null {
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\./, "")
    if (host === "youtu.be") return u.pathname.slice(1).split("/")[0] || null
    if (host === "youtube.com" || host === "m.youtube.com") {
      return (
        u.searchParams.get("v") ||
        u.pathname.split("/embed/")[1]?.split("/")[0] ||
        u.pathname.split("/shorts/")[1]?.split("/")[0] ||
        null
      )
    }
  } catch {
    return null
  }
  return null
}

function isSharedFilmCandidate(item: FilmSourceItem): boolean {
  if (!item.externalUrl) return false
  if (item.type === "video") return true
  if (item.type === "link") {
    return item.tagNames.some((tag) => FILM_TAG_SET.has(tag.toLowerCase()))
  }
  return false
}

/** Merge shared CMS video/film-link posts into the AI Films collection ahead of curated picks. */
export function buildAiFilmCollection(dbItems: FilmSourceItem[]): AiFilmItem[] {
  const cmsFilms: AiFilmItem[] = dbItems.filter(isSharedFilmCandidate).map((item) => {
    const watchUrl = item.externalUrl ?? ""
    const ytId = extractYoutubeId(watchUrl)
    const platform = detectFilmPlatform(watchUrl)
    const sourceDomain = extractDomain(watchUrl)

    return {
      id: `cms-${item.id}`,
      slug: item.slug,
      title: item.title,
      creator: null,
      platform,
      sourceDomain,
      duration: null,
      youtubeId: ytId,
      embedUrl: ytId ? `https://www.youtube-nocookie.com/embed/${ytId}` : null,
      watchUrl,
      thumbnailUrl:
        item.previewImages?.[0]?.thumbnailUrl ||
        item.previewImages?.[0]?.url ||
        (ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : null),
      logline: item.summary || item.excerpt || `Shared film link on ${sourceDomain}.`,
      tags: item.tagNames.length > 0 ? item.tagNames : ["ai-film"],
      source: "cms",
      postSlug: item.slug,
    }
  })

  const seenSlugs = new Set(cmsFilms.map((f) => f.slug))
  return [...cmsFilms, ...CURATED_AI_FILMS.filter((f) => !seenSlugs.has(f.slug))]
}
