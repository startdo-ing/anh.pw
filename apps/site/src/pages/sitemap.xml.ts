import type { APIRoute } from "astro"
import { cachedPublicXml, loadSitemapUrls, resolveSiteUrl } from "../lib/home/publicIndex"
import { buildSitemapXml } from "../lib/home/syndication"
import { CACHE_HEATMAP } from "../lib/http/cacheControl"

/** Sitemap of public pages, posts, quotes and public notes. */
export const GET: APIRoute = async ({ url }) => {
  const siteUrl = resolveSiteUrl(url)
  try {
    const xml = await cachedPublicXml(`${siteUrl}/sitemap.xml`, async () =>
      buildSitemapXml(await loadSitemapUrls(siteUrl)),
    )
    return new Response(xml, {
      headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": CACHE_HEATMAP },
    })
  } catch (err) {
    console.error("[sitemap.xml] Failed to build sitemap:", err)
    return new Response("Sitemap temporarily unavailable", { status: 503 })
  }
}
