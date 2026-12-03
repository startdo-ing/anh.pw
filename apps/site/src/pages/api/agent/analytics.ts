import type { APIRoute } from "astro"
import { fetchArticleAnalytics } from "../../../lib/analytics/stats"
import { jsonOk, requireManagementToken } from "../../../lib/auth/managementToken"
import { listAllContent } from "../../../lib/models/content"

export const GET: APIRoute = async ({ request, url }) => {
  const denied = await requireManagementToken(request, "site:read")
  if (denied) return denied

  const range = url.searchParams.get("range") || "30daysAgo"
  const stats = await fetchArticleAnalytics({ dateRange: range })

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
  } catch {
    // Non-fatal if DB lookup fails
  }

  return jsonOk({ range, stats })
}
