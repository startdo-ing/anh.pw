import type { APIRoute } from "astro"
import { jsonError, jsonOk, requireManagementToken } from "../../../../lib/auth/managementToken"
import { createMemo, getMemosStats, listMemos } from "../../../../lib/models/memos"

export const GET: APIRoute = async ({ request, url }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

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

  return jsonOk({
    total: stats.total,
    memos: items,
    stats,
  })
}

export const POST: APIRoute = async ({ request }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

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
      return jsonError(400, "Content cannot be empty.")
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

    return jsonOk({ memo }, 201)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to create memo."
    return jsonError(500, msg)
  }
}
