import type { APIRoute } from "astro"
import { jsonError, jsonOk, requireManagementToken } from "../../../../lib/auth/managementToken"
import {
  countMemos,
  createMemo,
  getLockedSpaceNames,
  getMemosStats,
  listMemos,
} from "../../../../lib/models/memos"
import { parseNotesQueryParams } from "../../../../lib/notes/listing"

export const GET: APIRoute = async ({ request, url }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const { tag, space, search, date, onlyPinned, onlyTasks, limit, offset } = parseNotesQueryParams(
    url.searchParams,
  )
  const lockedSpaces = space ? [] : await getLockedSpaceNames()
  const filterOptions = { tag, space, lockedSpaces, search, date, onlyPinned, onlyTasks }

  const [items, filteredTotal, stats] = await Promise.all([
    listMemos({ ...filterOptions, limit, offset }),
    countMemos(filterOptions),
    getMemosStats(),
  ])

  return jsonOk({
    total: stats.total,
    filteredTotal,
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
