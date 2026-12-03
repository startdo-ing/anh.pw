import type { APIRoute } from "astro"
import { isContentType, serializeAgentSearchHit } from "../../../../lib/agent/serialize"
import { jsonError, jsonOk, requireManagementToken } from "../../../../lib/auth/managementToken"
import type { ContentStatus } from "../../../../lib/models/content"
import { searchContentForAgent } from "../../../../lib/models/content"

/**
 * Agent workflow search — full admin payloads (not public UI card results).
 * Includes drafts by default so follow-up tools can act without guessing.
 */
export const GET: APIRoute = async ({ request, url }) => {
  const denied = await requireManagementToken(request, "content:read")
  if (denied) return denied

  const q = url.searchParams.get("q")?.trim() ?? ""
  if (q.length < 2) {
    return jsonError(400, "q must be at least 2 characters")
  }

  const statusParam = url.searchParams.get("status") ?? "all"
  if (
    !["all", "draft", "scheduled", "public", "unlisted", "protected", "published"].includes(
      statusParam,
    )
  ) {
    return jsonError(
      400,
      "Invalid status. Expected all, draft, scheduled, public, unlisted, protected, or published",
    )
  }

  const typeParam = url.searchParams.get("type")
  if (typeParam && !isContentType(typeParam)) {
    return jsonError(
      400,
      "Invalid type. Expected one of: post, article, image, link, code, video, quote",
    )
  }

  const limitRaw = url.searchParams.get("limit")
  const limit = limitRaw ? Number(limitRaw) : 25
  if (!Number.isFinite(limit) || limit < 1 || limit > 100) {
    return jsonError(400, "limit must be between 1 and 100")
  }

  const results = await searchContentForAgent({
    q,
    type: typeParam && isContentType(typeParam) ? typeParam : undefined,
    status: statusParam as ContentStatus | "all",
    limit,
  })

  return jsonOk({
    results: results.map(serializeAgentSearchHit),
  })
}
