import type { APIRoute } from "astro"
import { jsonError } from "../../../lib/api/jsonResponse"
import { isMemoMaturity } from "../../../lib/knowledge/refs"
import {
  countMemos,
  createMemo,
  getLockedSpaceNames,
  getMemosMonthStats,
  getMemosStats,
  getMemosTasksStats,
  getMemosTrashStats,
  listMemos,
} from "../../../lib/models/memos"
import { listLinkedPeopleForMemos } from "../../../lib/models/relationships"
import { parseNotesQueryParams } from "../../../lib/notes/listing"

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const {
      tag,
      space,
      search,
      date,
      month,
      onlyPinned,
      onlyTasks,
      onlyDeleted,
      excludeCompleted,
      includeContactNotes,
      taskScope,
      priority,
      hasGeo,
      limit,
      offset,
    } = parseNotesQueryParams(url.searchParams)
    const isTasksView = url.searchParams.get("view") === "tasks"
    const includeLinkedPeople = isTasksView || url.searchParams.get("includeLinkedPeople") === "1"
    const lockedSpaces = space ? [] : await getLockedSpaceNames()
    const filterOptions = {
      tag,
      space,
      lockedSpaces,
      search,
      date,
      month,
      onlyPinned,
      onlyTasks,
      onlyDeleted,
      excludeCompleted,
      includeContactNotes,
      taskScope,
      priority,
      hasGeo,
    }

    const [items, filteredTotal, stats, viewStats] = await Promise.all([
      listMemos({ ...filterOptions, limit, offset }),
      countMemos(filterOptions),
      getMemosStats(),
      month
        ? getMemosMonthStats(month)
        : isTasksView
          ? getMemosTasksStats()
          : onlyDeleted
            ? getMemosTrashStats()
            : Promise.resolve(null),
    ])

    const memoPeopleMap = includeLinkedPeople
      ? await listLinkedPeopleForMemos(items.map((m) => m.id))
      : undefined

    return Response.json({
      ok: true,
      memos: items,
      filteredTotal,
      stats,
      viewStats,
      ...(memoPeopleMap ? { memoPeopleMap } : {}),
    })
  } catch (err: unknown) {
    console.error("[GET /api/notes] failed:", err)
    const msg = err instanceof Error ? err.message : "Failed to load notes."
    return jsonError(msg, { status: 500 })
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const body = (await request.json()) as {
      content?: unknown
      visibility?: unknown
      maturity?: unknown
      isPinned?: unknown
      space?: unknown
      streamScope?: unknown
      personIds?: unknown
      metadata?: unknown
    }

    const content = typeof body.content === "string" ? body.content.trim() : ""
    if (!content) {
      return jsonError("Content cannot be empty.")
    }

    const rawVis = typeof body.visibility === "string" ? body.visibility.toLowerCase() : "private"
    const visibility = rawVis === "public" || rawVis === "protected" ? rawVis : "private"
    const maturity = isMemoMaturity(body.maturity) ? body.maturity : "seedling"
    const password =
      typeof (body as Record<string, unknown>).password === "string"
        ? ((body as Record<string, unknown>).password as string)
        : null
    const isPinned = Boolean(body.isPinned)
    const space = typeof body.space === "string" && body.space.trim() ? body.space.trim() : null
    const streamScope = body.streamScope === "contact" ? "contact" : "main"
    const personIds = Array.isArray(body.personIds)
      ? body.personIds.filter((id): id is string => typeof id === "string")
      : undefined
    const metadata =
      typeof body.metadata === "object" && body.metadata !== null
        ? (body.metadata as Record<string, unknown>)
        : undefined

    const memo = await createMemo({
      content,
      visibility,
      maturity,
      password,
      isPinned,
      space,
      streamScope,
      personIds,
      metadata,
    })

    return Response.json({ ok: true, memo }, { status: 201 })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to create memo."
    return jsonError(msg, { status: 500 })
  }
}
