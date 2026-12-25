import { existsSync } from "node:fs"
import path from "node:path"
import { BetaAnalyticsDataClient } from "@google-analytics/data"

const DEFAULT_PROPERTY_ID = "549936515"

export interface ArticleStatItem {
  slug: string
  title?: string
  views: number
  uniqueVisitors: number
  avgTimeSeconds: number
  viewsByLanguage: Record<string, number>
}

export interface AggregatedArticleStats {
  totalViews: number
  totalUniqueVisitors: number
  avgTimeSeconds: number
  viewsByLanguage: Record<string, number>
  topArticles: ArticleStatItem[]
  recentTrending: ArticleStatItem[]
}

function candidateKeyFiles(): string[] {
  return [
    process.env.GA_KEY_FILE,
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    "/etc/startdoing/google-analytics.json",
    path.resolve(process.cwd(), ".credentials/google-analytics.json"),
    path.resolve(process.cwd(), "../../.credentials/google-analytics.json"),
    "/home/brian/notes-with-ai/.credentials/google-analytics.json",
  ].filter((p): p is string => typeof p === "string" && p.trim().length > 0)
}

/**
 * True when Google Analytics Data API credentials can be located (env JSON or a key
 * file). Only checks presence: it never reads, parses or returns the credentials.
 */
export function hasArticleAnalyticsCredentials(): boolean {
  if (process.env.GA_CREDENTIALS_JSON?.trim()) return true
  return candidateKeyFiles().some((keyPath) => existsSync(keyPath))
}

function getGaClient(): { client: BetaAnalyticsDataClient | null; propertyId: string } {
  const propertyId =
    process.env.GA_PROPERTY_ID?.trim() ||
    process.env.PUBLIC_GA_PROPERTY_ID?.trim() ||
    DEFAULT_PROPERTY_ID

  if (process.env.GA_CREDENTIALS_JSON) {
    try {
      const credentials = JSON.parse(process.env.GA_CREDENTIALS_JSON)
      const client = new BetaAnalyticsDataClient({ credentials })
      return { client, propertyId }
    } catch {
      // ignore
    }
  }

  for (const keyPath of candidateKeyFiles()) {
    if (!existsSync(keyPath)) continue
    try {
      const client = new BetaAnalyticsDataClient({ keyFilename: keyPath })
      return { client, propertyId }
    } catch {
      // try next
    }
  }

  return { client: null, propertyId }
}

export async function fetchArticleAnalytics(options?: {
  dateRange?: string // "7daysAgo" | "30daysAgo" | "90daysAgo"
  limit?: number
}): Promise<AggregatedArticleStats> {
  const { client, propertyId } = getGaClient()
  const startDate = options?.dateRange || "30daysAgo"
  const limit = options?.limit || 100

  const fallback: AggregatedArticleStats = {
    totalViews: 0,
    totalUniqueVisitors: 0,
    avgTimeSeconds: 0,
    viewsByLanguage: { vi: 0, en: 0, zh: 0 },
    topArticles: [],
    recentTrending: [],
  }

  if (!client) {
    return fallback
  }

  try {
    const [response] = await client.runReport({
      property: `properties/${propertyId}`,
      dateRanges: [{ startDate, endDate: "today" }],
      metrics: [
        { name: "screenPageViews" },
        { name: "activeUsers" },
        { name: "userEngagementDuration" },
      ],
      dimensions: [{ name: "pagePath" }],
      limit,
    })

    const articleMap = new Map<string, ArticleStatItem>()
    let totalViews = 0
    let totalUsers = 0
    let totalDuration = 0
    const globalLangMap: Record<string, number> = { vi: 0, en: 0, zh: 0 }

    for (const row of response.rows ?? []) {
      const rawPath = row.dimensionValues?.[0]?.value ?? ""
      const views = Number(row.metricValues?.[0]?.value ?? 0)
      const users = Number(row.metricValues?.[1]?.value ?? 0)
      const duration = Number(row.metricValues?.[2]?.value ?? 0)

      totalViews += views
      totalUsers += users
      totalDuration += duration

      // Extract slug and lang from path (e.g. /my-post?lang=en or /my-post)
      const [pathname, search] = rawPath.split("?")
      const cleanSlug = pathname.replace(/^\/+/, "").replace(/\/+$/, "")

      // Skip non-post paths like admin, auth, images, or home
      if (
        !cleanSlug ||
        cleanSlug === "dash" ||
        cleanSlug.startsWith("dash/") ||
        cleanSlug.startsWith("api/") ||
        cleanSlug.startsWith("auth/") ||
        cleanSlug.startsWith("tags") ||
        cleanSlug.startsWith("media")
      ) {
        continue
      }

      // Determine language
      let lang = "vi"
      if (search) {
        const params = new URLSearchParams(search)
        const l = params.get("lang")
        if (l) lang = l
      }

      globalLangMap[lang] = (globalLangMap[lang] || 0) + views

      let item = articleMap.get(cleanSlug)
      if (!item) {
        item = {
          slug: cleanSlug,
          views: 0,
          uniqueVisitors: 0,
          avgTimeSeconds: 0,
          viewsByLanguage: {},
        }
        articleMap.set(cleanSlug, item)
      }

      item.views += views
      item.uniqueVisitors += users
      item.avgTimeSeconds = item.uniqueVisitors > 0 ? Math.round(duration / item.uniqueVisitors) : 0
      item.viewsByLanguage[lang] = (item.viewsByLanguage[lang] || 0) + views
    }

    const articles = Array.from(articleMap.values()).sort((a, b) => b.views - a.views)
    const avgTimeSeconds = totalUsers > 0 ? Math.round(totalDuration / totalUsers) : 0

    return {
      totalViews,
      totalUniqueVisitors: totalUsers,
      avgTimeSeconds,
      viewsByLanguage: globalLangMap,
      topArticles: articles.slice(0, 10),
      recentTrending: articles.slice(0, 5),
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error("Google Analytics Fetch Error:", msg)
    return fallback
  }
}

export async function fetchSingleArticleAnalytics(
  slug: string,
  dateRange = "30daysAgo",
): Promise<ArticleStatItem | null> {
  const stats = await fetchArticleAnalytics({ dateRange, limit: 200 })
  return stats.topArticles.find((a) => a.slug === slug) ?? null
}
