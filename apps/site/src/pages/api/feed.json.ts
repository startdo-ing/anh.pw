import type { APIRoute } from "astro"
import { isContentType } from "../../lib/contentTypes"
import { CACHE_FEED, CACHE_NO_STORE } from "../../lib/http/cacheControl"
import { DEFAULT_LOCALE, isLocale } from "../../lib/i18n"
import { getFeedPage } from "../../lib/models/content"

export const GET: APIRoute = async ({ url, locals }) => {
  const rawType = url.searchParams.get("type")
  const type = rawType && isContentType(rawType) ? rawType : undefined
  const tag = url.searchParams.get("tag") ?? undefined
  const q = url.searchParams.get("q") ?? undefined
  const cursor = url.searchParams.get("cursor") ?? undefined
  const rawDate = url.searchParams.get("date")?.trim()
  const date = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : undefined
  const before = rawDate && !date ? new Date(rawDate) : undefined
  const limitParam = Number(url.searchParams.get("limit"))
  const limit = Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined
  const langParam = url.searchParams.get("lang")
  const hasExplicitLang = isLocale(langParam)
  const locale = hasExplicitLang ? langParam : (locals.locale ?? DEFAULT_LOCALE)

  const { items, nextCursor } = await getFeedPage({
    type,
    tag,
    date,
    q,
    limit,
    cursor,
    before,
    locale,
  })

  const cacheControl = hasExplicitLang || locale === DEFAULT_LOCALE ? CACHE_FEED : CACHE_NO_STORE
  return Response.json({ items, nextCursor }, { headers: { "Cache-Control": cacheControl } })
}
