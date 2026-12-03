import type { APIRoute } from "astro"
import { serializeContent, serializeMemo } from "../../../lib/agent/serialize"
import { jsonOk, requireManagementToken } from "../../../lib/auth/managementToken"
import { getAllComments } from "../../../lib/models/comments"
import { getPublicTypeCounts, listAllContent } from "../../../lib/models/content"
import { getMemosStats, listMemos } from "../../../lib/models/memos"
import { getTagsWithCounts } from "../../../lib/models/tags"

export const GET: APIRoute = async ({ request, url }) => {
  const denied = await requireManagementToken(request, "site:read")
  if (denied) return denied

  const origin = (process.env.APP_URL?.trim() || url.origin).replace(/\/$/, "")

  const [allContent, publicTypeCounts, pendingComments, tags, memoStats, recentMemos] =
    await Promise.all([
      listAllContent(),
      getPublicTypeCounts(),
      getAllComments("pending"),
      getTagsWithCounts(),
      getMemosStats(),
      listMemos({ limit: 5 }),
    ])

  const published = allContent.filter(
    (c) => c.status === "public" || c.status === "published",
  ).length
  const scheduled = allContent.filter((c) => c.status === "scheduled").length
  const drafts = allContent.filter((c) => c.status === "draft").length
  const unlisted = allContent.filter((c) => c.status === "unlisted").length
  const protectedCount = allContent.filter((c) => c.status === "protected").length

  return jsonOk({
    content: {
      total: allContent.length,
      published,
      scheduled,
      drafts,
      unlisted,
      protected: protectedCount,
      publicByType: publicTypeCounts.byType,
      recent: allContent.slice(0, 10).map((item) => serializeContent(item)),
    },
    notes: {
      total: memoStats.total,
      pinnedCount: memoStats.pinnedCount,
      tasksCount: memoStats.tasksCount,
      spaces: memoStats.spaces,
      topTags: memoStats.tags.slice(0, 15),
      recent: recentMemos.map((memo) => serializeMemo(memo, origin)),
    },
    comments: {
      pendingCount: pendingComments.length,
    },
    tags: {
      total: tags.length,
      top: tags.slice(0, 15),
    },
  })
}
