import type { APIRoute } from "astro"
import { jsonError } from "../../../../lib/api/jsonResponse"
import { CACHE_NO_STORE } from "../../../../lib/http/cacheControl"
import { reindexAllPublicKnowledge } from "../../../../lib/models/knowledgeEmbeddings"

export const POST: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const result = await reindexAllPublicKnowledge()
    return Response.json({ ok: true, ...result }, { headers: { "Cache-Control": CACHE_NO_STORE } })
  } catch (err) {
    console.error("[POST /api/dash/knowledge/reindex] failed:", err)
    return jsonError("Failed to reindex knowledge embeddings.", { status: 500 })
  }
}
