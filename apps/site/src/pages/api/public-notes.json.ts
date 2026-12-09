import type { APIRoute } from "astro"
import { markdownResponse, wantsMarkdownResponse } from "../../lib/agent/markdownNegotiation"
import { CACHE_FEED } from "../../lib/http/cacheControl"
import { deriveMemoTitleAndDescription, parseUniqueKnowledgeRefs } from "../../lib/knowledge/refs"
import { resolveKnowledgeRefsMap } from "../../lib/models/knowledgeLinks"
import { listPublicMemos } from "../../lib/models/memos"
import { renderMarkdown } from "../../lib/renderMarkdown"

export const GET: APIRoute = async ({ request, url }) => {
  const limitParam = Number(url.searchParams.get("limit") || 30)
  const offsetParam = Number(url.searchParams.get("offset") || 0)
  const tag = url.searchParams.get("tag")?.trim() || undefined
  const space = url.searchParams.get("space")?.trim() || undefined
  const search = (url.searchParams.get("search") ?? url.searchParams.get("q"))?.trim() || undefined

  const { notes, total } = await listPublicMemos({
    limit: Number.isFinite(limitParam) ? limitParam : 30,
    offset: Number.isFinite(offsetParam) ? offsetParam : 0,
    tag,
    space,
    search,
  })

  if (wantsMarkdownResponse(request, url)) {
    const origin = (process.env.APP_URL?.trim() || url.origin).replace(/\/$/, "")
    const lines = [
      `# Public Notes — anh.pw (${notes.length} of ${total})`,
      "",
      ...notes.flatMap((note) => {
        const tags = note.metadata?.tags?.length
          ? ` (${note.metadata.tags.map((t) => `#${t}`).join(" ")})`
          : ""
        const created = new Date(note.createdAt).toISOString()
        return [
          `## ${created}${note.space ? ` [${note.space}]` : ""}${tags}`,
          `URL: ${origin}/notes/${note.id}`,
          "",
          note.content.trim(),
          "",
          "---",
          "",
        ]
      }),
    ]
    return markdownResponse(lines.join("\n"), CACHE_FEED)
  }

  const allRefs = parseUniqueKnowledgeRefs(...notes.map((n) => n.content))
  const resolvedRefsMap =
    allRefs.length > 0
      ? await resolveKnowledgeRefsMap(allRefs, { viewerIsAdmin: false })
      : undefined

  const resolvedTitles = new Map<string, string>()
  if (resolvedRefsMap) {
    for (const [key, ref] of resolvedRefsMap) {
      if (ref.status === "active" && ref.title) resolvedTitles.set(key, ref.title)
    }
  }

  const enriched = await Promise.all(
    notes.map(async (note) => {
      const bodyHtml = note.content
        ? await renderMarkdown(note.content, { viewerIsAdmin: false, resolvedRefsMap })
        : ""
      const derived = deriveMemoTitleAndDescription(note.content, resolvedTitles)
      const firstLine =
        derived.title && derived.title !== "Untitled note" ? derived.title : "Public Note"
      const excerpt = derived.description || firstLine
      return {
        id: note.id,
        title: firstLine.length > 72 ? `${firstLine.slice(0, 72)}…` : firstLine,
        excerpt,
        rawContent: note.content,
        bodyHtml,
        isPinned: note.isPinned,
        maturity: note.maturity ?? "seedling",
        space: note.space,
        tags: note.metadata?.tags ?? [],
        links: note.metadata?.links ?? [],
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
        fullUrl: `/notes/${note.id}`,
      }
    }),
  )

  return Response.json({ notes: enriched, total }, { headers: { "Cache-Control": CACHE_FEED } })
}
