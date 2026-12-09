import type { APIRoute } from "astro"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireManagementToken,
} from "../../../../lib/auth/managementToken"
import { isLocale, LOCALES, type Locale } from "../../../../lib/i18n/locale"
import {
  isSitePageKey,
  listSitePages,
  resolveSitePage,
  SITE_PAGE_KEYS,
  type SitePage,
  upsertSitePage,
} from "../../../../lib/models/sitePages"

function serializePage(page: SitePage) {
  return {
    key: page.pageKey,
    path: `/${page.pageKey}`,
    locale: page.locale,
    eyebrow: page.eyebrow,
    title: page.title,
    lede: page.lede,
    body: page.body,
    updatedAt: page.updatedAt.toISOString(),
  }
}

export const GET: APIRoute = async ({ request, params, url }) => {
  const denied = await requireManagementToken(request, "pages:read")
  if (denied) return denied

  const key = params.key ?? ""
  if (!isSitePageKey(key)) {
    return jsonError(404, `Unknown page key. Expected one of: ${SITE_PAGE_KEYS.join(", ")}`)
  }

  const localeParam = url.searchParams.get("locale")
  if (localeParam) {
    if (!isLocale(localeParam)) {
      return jsonError(400, `Invalid locale. Expected one of: ${LOCALES.join(", ")}`)
    }
    const page = await resolveSitePage(key, localeParam)
    return jsonOk({ page: serializePage(page) })
  }

  const rows = await listSitePages(key)
  const byLocale = new Map(rows.map((r) => [r.locale, r] as const))
  const pages: ReturnType<typeof serializePage>[] = []
  for (const locale of LOCALES) {
    const existing = byLocale.get(locale)
    pages.push(serializePage(existing ?? (await resolveSitePage(key, locale))))
  }
  return jsonOk({ pages })
}

export const PATCH: APIRoute = async ({ request, params }) => {
  const denied = await requireManagementToken(request, "pages:write")
  if (denied) return denied

  const key = params.key ?? ""
  if (!isSitePageKey(key)) {
    return jsonError(404, `Unknown page key. Expected one of: ${SITE_PAGE_KEYS.join(", ")}`)
  }

  const body = await readJsonBody<{
    locale?: string
    eyebrow?: string | null
    title?: string
    lede?: string | null
    body?: string
  }>(request)
  if (!body.ok) return body.response

  const data = body.data
  if (!data.locale || !isLocale(data.locale)) {
    return jsonError(400, `locale is required. Expected one of: ${LOCALES.join(", ")}`)
  }

  const locale: Locale = data.locale
  if (
    data.title === undefined &&
    data.eyebrow === undefined &&
    data.lede === undefined &&
    data.body === undefined
  ) {
    return jsonError(400, "Provide at least one of: eyebrow, title, lede, body")
  }

  if (data.title !== undefined && !data.title.trim()) {
    return jsonError(400, "title cannot be empty")
  }

  const page = await upsertSitePage(key, locale, {
    eyebrow: data.eyebrow,
    title: data.title?.trim(),
    lede: data.lede,
    body: data.body,
  })

  return jsonOk({ page: serializePage(page) })
}
