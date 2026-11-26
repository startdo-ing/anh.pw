import type { APIRoute } from "astro"
import { jsonError } from "../../../lib/api/jsonResponse"
import { createMemo, getMemosStats, listMemos } from "../../../lib/models/memos"

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  const tag = url.searchParams.get("tag") || undefined
  const space = url.searchParams.get("space") || undefined
  const search = url.searchParams.get("search") || undefined
  const date = url.searchParams.get("date") || undefined
  const limit = Math.min(Number(url.searchParams.get("limit") || 50), 200)
  const offset = Number(url.searchParams.get("offset") || 0)

  const [items, stats] = await Promise.all([
    listMemos({ tag, space, search, date, limit, offset }),
    getMemosStats(),
  ])

  return Response.json({
    ok: true,
    memos: items,
    stats,
  })
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const body = (await request.json()) as {
      content?: unknown
      visibility?: unknown
      isPinned?: unknown
      space?: unknown
      metadata?: unknown
    }

    const content = typeof body.content === "string" ? body.content.trim() : ""
    if (!content) {
      return jsonError("Content cannot be empty.")
    }

    const visibility =
      body.visibility === "public" || body.visibility === "protected" ? body.visibility : "private"
    const isPinned = Boolean(body.isPinned)
    const space = typeof body.space === "string" && body.space.trim() ? body.space.trim() : null
    const metadata =
      typeof body.metadata === "object" && body.metadata !== null
        ? (body.metadata as Record<string, unknown>)
        : undefined

    const memo = await createMemo({
      content,
      visibility,
      isPinned,
      space,
      metadata,
    })

    return Response.json({ ok: true, memo }, { status: 201 })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to create memo."
    return jsonError(msg, { status: 500 })
  }
}
