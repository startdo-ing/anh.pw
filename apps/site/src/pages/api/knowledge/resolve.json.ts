import type { APIRoute } from "astro"
import { jsonError } from "../../../lib/api/jsonResponse"
import { CACHE_NO_STORE } from "../../../lib/http/cacheControl"
import { DEFAULT_LOCALE, isLocale } from "../../../lib/i18n"
import type { KnowledgeEntityType } from "../../../lib/knowledge/refs"
import { resolveKnowledgeRefsMap } from "../../../lib/models/knowledgeLinks"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_REFS_PER_BATCH = 100

interface ResolveRequestBody {
  refs?: Array<{ targetType?: unknown; targetId?: unknown }>
  locale?: unknown
}

export const POST: APIRoute = async ({ request, locals }) => {
  const body = (await request.json().catch(() => null)) as ResolveRequestBody | null
  if (!body || !Array.isArray(body.refs)) {
    return jsonError("Invalid payload. Expected { refs: [...] }.", { status: 400 })
  }

  const locale = isLocale(typeof body.locale === "string" ? body.locale : null)
    ? (body.locale as string)
    : (locals.locale ?? DEFAULT_LOCALE)

  const seen = new Set<string>()
  const validRefs: Array<{ targetType: KnowledgeEntityType; targetId: string }> = []

  for (const item of body.refs) {
    if (validRefs.length >= MAX_REFS_PER_BATCH) break
    if (!item || typeof item !== "object") continue
    const rawType = typeof item.targetType === "string" ? item.targetType.trim() : ""
    const rawId = typeof item.targetId === "string" ? item.targetId.trim().toLowerCase() : ""
    if ((rawType !== "content" && rawType !== "memo") || !UUID_RE.test(rawId)) continue
    const key = `${rawType}:${rawId}`
    if (seen.has(key)) continue
    seen.add(key)
    validRefs.push({ targetType: rawType, targetId: rawId })
  }

  if (validRefs.length === 0) {
    return new Response(JSON.stringify({ ok: true, refs: {} }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": CACHE_NO_STORE,
      },
    })
  }

  try {
    const resolvedMap = await resolveKnowledgeRefsMap(validRefs, {
      viewerIsAdmin: locals.isAdmin === true,
      locale,
    })
    return new Response(
      JSON.stringify({ ok: true, refs: Object.fromEntries(resolvedMap.entries()) }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": CACHE_NO_STORE,
        },
      },
    )
  } catch (err) {
    console.error("[POST /api/knowledge/resolve.json] failed:", err)
    return jsonError("Failed to resolve knowledge references.", { status: 500 })
  }
}
