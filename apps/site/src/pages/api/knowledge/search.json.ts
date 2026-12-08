import type { APIRoute } from "astro"
import { jsonError } from "../../../lib/api/jsonResponse"
import { CACHE_NO_STORE } from "../../../lib/http/cacheControl"
import { searchKnowledgeTargets } from "../../../lib/models/knowledgeLinks"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  const q = (url.searchParams.get("q") ?? "").slice(0, 120)
  const rawExcludeId = url.searchParams.get("excludeId")?.trim() || undefined
  if (rawExcludeId && !UUID_RE.test(rawExcludeId)) {
    return jsonError("Invalid excludeId UUID.", { status: 400 })
  }

  const limitRaw = Number(url.searchParams.get("limit") ?? "12")
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 30) : 12

  try {
    const items = await searchKnowledgeTargets(q, { limit, excludeId: rawExcludeId })
    return new Response(JSON.stringify({ ok: true, items }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": CACHE_NO_STORE,
      },
    })
  } catch (err) {
    console.error("[GET /api/knowledge/search.json] failed:", err)
    return jsonError("Failed to search knowledge targets.", { status: 500 })
  }
}
