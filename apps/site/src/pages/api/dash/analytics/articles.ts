import type { APIRoute } from "astro"
import { fetchArticleAnalytics } from "../../../../lib/analytics/stats"
import { listAllContent } from "../../../../lib/models/content"

export const GET: APIRoute = async ({ url }) => {
  const range = url.searchParams.get("range") || "30daysAgo"
  const stats = await fetchArticleAnalytics({ dateRange: range })

  // Enrich top articles with title and type from database
  try {
    const allContent = await listAllContent()
    const contentBySlug = new Map(allContent.map((c) => [c.slug, c]))

    stats.topArticles = stats.topArticles.map((art) => {
      const match = contentBySlug.get(art.slug)
      return {
        ...art,
        title: match?.title || art.slug,
      }
    })

    stats.recentTrending = stats.recentTrending.map((art) => {
      const match = contentBySlug.get(art.slug)
      return {
        ...art,
        title: match?.title || art.slug,
      }
    })
  } catch (_err) {
    // Non-fatal if DB query fails
  }

  return Response.json({ ok: true, stats })
}
