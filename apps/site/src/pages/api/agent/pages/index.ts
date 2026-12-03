import type { APIRoute } from "astro"
import { jsonOk, requireManagementToken } from "../../../../lib/auth/managementToken"
import { LOCALES, localeLabel } from "../../../../lib/i18n/locale"
import { listSitePageSummaries, SITE_PAGE_KEYS } from "../../../../lib/models/sitePages"
import { defaultSitePageFields } from "../../../../lib/sitePages/defaults"

export const GET: APIRoute = async ({ request }) => {
  const denied = await requireManagementToken(request, "pages:read")
  if (denied) return denied

  const summaries = await listSitePageSummaries()

  const pages = SITE_PAGE_KEYS.map((pageKey) => {
    const summary = summaries.find((s) => s.pageKey === pageKey)
    const title =
      summary?.titleByLocale.en ??
      summary?.titleByLocale.vi ??
      summary?.titleByLocale.zh ??
      defaultSitePageFields(pageKey, "en").title
    return {
      key: pageKey,
      path: `/${pageKey}`,
      title,
      locales: LOCALES.map((locale) => ({
        locale,
        label: localeLabel(locale),
        present: summary?.locales.includes(locale) ?? false,
      })),
      updatedAt: summary?.updatedAt?.toISOString() ?? null,
    }
  })

  return jsonOk({ pages })
}
