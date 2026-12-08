import type { APIRoute } from "astro"
import { jsonError } from "../../../lib/api/jsonResponse"
import { getBodyExcerpt } from "../../../lib/contentDisplay"
import { CACHE_NO_STORE, CACHE_SHORT } from "../../../lib/http/cacheControl"
import { DEFAULT_LOCALE, isLocale, resolveContentLocalization } from "../../../lib/i18n"
import { deriveMemoTitleAndDescription, isMemoMaturity } from "../../../lib/knowledge/refs"
import { getContentById, isPublicContent, listTranslations } from "../../../lib/models/content"
import { getBacklinksForEntity } from "../../../lib/models/knowledgeLinks"
import { getMemoById } from "../../../lib/models/memos"
import { renderMarkdown } from "../../../lib/renderMarkdown"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const GET: APIRoute = async ({ url, locals }) => {
  const rawType = url.searchParams.get("type")?.trim()
  const rawId = url.searchParams.get("id")?.trim().toLowerCase()
  const langParam = url.searchParams.get("lang")
  const hasExplicitLang = isLocale(langParam)
  const locale = hasExplicitLang ? langParam : (locals.locale ?? DEFAULT_LOCALE)
  const isAdmin = locals.isAdmin === true
  const cacheControl =
    !isAdmin && (hasExplicitLang || locale === DEFAULT_LOCALE) ? CACHE_SHORT : CACHE_NO_STORE

  if (rawType !== "content" && rawType !== "memo") {
    return jsonError("Invalid type. Expected 'content' or 'memo'.", { status: 400 })
  }
  if (!rawId || !UUID_RE.test(rawId)) {
    return jsonError("Invalid UUID.", { status: 400 })
  }

  if (rawType === "content") {
    const item = await getContentById(rawId)
    if (!item || (!isAdmin && !isPublicContent(item.status))) {
      return jsonError("Not found.", { status: 404 })
    }

    const [translations, backlinks] = await Promise.all([
      listTranslations(item.id),
      getBacklinksForEntity("content", item.id, { viewerIsAdmin: isAdmin, locale }),
    ])
    const loc = resolveContentLocalization(item, translations, locale)
    const active = loc.activeContent
    const bodyHtml = await renderMarkdown(active.body || item.body, {
      viewerIsAdmin: isAdmin,
      locale: loc.activeLocale,
    })

    const href = item.type === "quote" ? `/quotes/${item.slug}` : `/posts/${item.slug}`
    const description =
      active.summary?.trim() ||
      active.seoDescription?.trim() ||
      getBodyExcerpt(active.body || item.body, 180) ||
      ""

    return new Response(
      JSON.stringify({
        ok: true,
        detail: {
          entityType: "content",
          id: item.id,
          contentType: item.type,
          slug: item.slug,
          title: active.title,
          description,
          bodyHtml,
          href,
          tags: item.tagNames,
          maturity: null,
          publishedAt: item.publishedAt ? item.publishedAt.toISOString() : null,
          updatedAt: item.updatedAt.toISOString(),
          backlinks,
        },
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": cacheControl,
        },
      },
    )
  }

  const memo = await getMemoById(rawId)
  const isPublic = Boolean(
    memo && memo.visibility === "public" && !memo.isArchived && !memo.deletedAt,
  )
  if (!memo || memo.deletedAt || (!isAdmin && !isPublic)) {
    return jsonError("Not found.", { status: 404 })
  }

  const [bodyHtml, backlinks] = await Promise.all([
    renderMarkdown(memo.content, { viewerIsAdmin: isAdmin, locale }),
    getBacklinksForEntity("memo", memo.id, { viewerIsAdmin: isAdmin, locale }),
  ])
  const derived = deriveMemoTitleAndDescription(memo.content)
  const tags = ((memo.metadata as { tags?: string[] } | null)?.tags ?? []).filter(
    (t): t is string => typeof t === "string",
  )

  return new Response(
    JSON.stringify({
      ok: true,
      detail: {
        entityType: "memo",
        id: memo.id,
        contentType: null,
        slug: null,
        title: derived.title,
        description: derived.description,
        bodyHtml,
        href: `/notes/${memo.id}`,
        tags,
        maturity: isMemoMaturity(memo.maturity) ? memo.maturity : "seedling",
        publishedAt: memo.createdAt.toISOString(),
        updatedAt: memo.updatedAt.toISOString(),
        backlinks,
      },
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": cacheControl,
      },
    },
  )
}
