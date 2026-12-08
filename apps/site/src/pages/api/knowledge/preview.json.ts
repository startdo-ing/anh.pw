import type { APIRoute } from "astro"
import { jsonError } from "../../../lib/api/jsonResponse"
import { CACHE_NO_STORE, CACHE_SHORT } from "../../../lib/http/cacheControl"
import { DEFAULT_LOCALE, isLocale } from "../../../lib/i18n"
import { resolveKnowledgeRefsMap } from "../../../lib/models/knowledgeLinks"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const GET: APIRoute = async ({ url, locals }) => {
  const rawType = url.searchParams.get("type")?.trim()
  const rawId = url.searchParams.get("id")?.trim().toLowerCase()
  const langParam = url.searchParams.get("lang")
  const hasExplicitLang = isLocale(langParam)
  const locale = hasExplicitLang ? langParam : (locals.locale ?? DEFAULT_LOCALE)

  if (rawType !== "content" && rawType !== "memo") {
    return jsonError("Invalid type. Expected 'content' or 'memo'.", { status: 400 })
  }
  if (!rawId || !UUID_RE.test(rawId)) {
    return jsonError("Invalid UUID.", { status: 400 })
  }

  const isAdmin = locals.isAdmin === true
  const resolvedMap = await resolveKnowledgeRefsMap([{ targetType: rawType, targetId: rawId }], {
    viewerIsAdmin: isAdmin,
    locale,
  })
  const preview = resolvedMap.get(`${rawType}:${rawId}`)
  if (!preview) {
    return jsonError("Not found", { status: 404 })
  }

  const cacheControl =
    !isAdmin && (hasExplicitLang || locale === DEFAULT_LOCALE) ? CACHE_SHORT : CACHE_NO_STORE
  return new Response(JSON.stringify({ ok: true, preview }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": cacheControl,
    },
  })
}
