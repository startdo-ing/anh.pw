import type { APIRoute } from "astro"
import { cachedPublicXml, loadSyndicationEntries, resolveSiteUrl } from "../lib/home/publicIndex"
import { buildAtomXml } from "../lib/home/syndication"
import { CACHE_FEED } from "../lib/http/cacheControl"
import { createTranslator, DEFAULT_LOCALE, isLocale, localeToHtmlLang } from "../lib/i18n"

/** Atom 1.0 feed of public posts and public notes. `?lang=` picks a translation. */
export const GET: APIRoute = async ({ url }) => {
  const langParam = url.searchParams.get("lang")
  const locale = isLocale(langParam) ? langParam : DEFAULT_LOCALE
  const i18n = createTranslator(locale)
  const siteUrl = resolveSiteUrl(url)

  const selfUrl = `${siteUrl}/atom.xml${isLocale(langParam) ? `?lang=${locale}` : ""}`

  let xml: string
  try {
    xml = await cachedPublicXml(selfUrl, async () =>
      buildAtomXml({
        title: i18n.t("site.title"),
        description: i18n.t("site.description"),
        siteUrl,
        selfUrl,
        language: localeToHtmlLang(locale),
        author: "Brian Cao (Cao Hồng Anh)",
        entries: await loadSyndicationEntries({ siteUrl, locale }),
      }),
    )
  } catch (err) {
    console.error("[atom.xml] Failed to load entries:", err)
    return new Response("Feed temporarily unavailable", { status: 503 })
  }

  return new Response(xml, {
    headers: { "Content-Type": "application/atom+xml; charset=utf-8", "Cache-Control": CACHE_FEED },
  })
}
