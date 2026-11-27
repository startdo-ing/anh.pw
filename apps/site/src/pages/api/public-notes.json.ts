import type { APIRoute } from "astro"
import { CACHE_FEED } from "../../lib/http/cacheControl"
import { listPublicMemos } from "../../lib/models/memos"
import { renderMarkdown } from "../../lib/renderMarkdown"

export const GET: APIRoute = async ({ url }) => {
  const limitParam = Number(url.searchParams.get("limit") || 30)
  const offsetParam = Number(url.searchParams.get("offset") || 0)

  const { notes, total } = await listPublicMemos({
    limit: Number.isFinite(limitParam) ? limitParam : 30,
    offset: Number.isFinite(offsetParam) ? offsetParam : 0,
  })

  const enriched = await Promise.all(
    notes.map(async (note) => {
      const bodyHtml = note.content ? await renderMarkdown(note.content) : ""
      const firstLine =
        note.content
          .split("\n")
          .map((l) => l.replace(/^#+\s*/, "").trim())
          .find(Boolean) ?? "Public Note"
      const excerpt = note.content.replace(/\s+/g, " ").trim().slice(0, 180)
      return {
        id: note.id,
        title: firstLine.length > 72 ? `${firstLine.slice(0, 72)}…` : firstLine,
        excerpt,
        rawContent: note.content,
        bodyHtml,
        isPinned: note.isPinned,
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
