import type { APIRoute } from "astro"
import { jsonError } from "../../../lib/api/jsonResponse"
import { isMemoMaturity } from "../../../lib/knowledge/refs"
import {
  deleteMemoWithOutcome,
  getMemoById,
  reorderMemoTask,
  restoreMemo,
  toggleMemoTask,
  updateMemo,
} from "../../../lib/models/memos"
import { mergeIncomingMemoMetadata } from "../../../lib/notes/metadata"
import { locateTask } from "../../../lib/notes/taskList"
import { withIdempotency } from "../../../lib/offline/idempotency"
import { cleanTaskStatusPatch } from "../../../lib/offline/types"

export const GET: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  const { id } = params
  if (!id) return jsonError("Memo ID is required.", { status: 400 })

  const memo = await getMemoById(id)
  if (!memo || memo.deletedAt) return jsonError("Memo not found.", { status: 404 })

  return Response.json({ ok: true, memo })
}

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  const { id } = params
  if (!id) return jsonError("Memo ID is required.", { status: 400 })

  try {
    const body = (await request.json()) as {
      content?: unknown
      visibility?: unknown
      maturity?: unknown
      isPinned?: unknown
      isArchived?: unknown
      restore?: unknown
      space?: unknown
      streamScope?: unknown
      personIds?: unknown
      taskIndex?: unknown
      taskCompleted?: unknown
      taskText?: unknown
      taskPatch?: unknown
      reorderTask?: {
        fromIndex?: unknown
        targetIndex?: unknown
        position?: unknown
      }
      metadata?: unknown
    }

    // Direct in-place task toggle support
    if (typeof body.taskIndex === "number" && typeof body.taskCompleted === "boolean") {
      const { taskIndex, taskCompleted, taskText } = body
      return await withIdempotency(request, {
        scope: "task.toggle",
        async run() {
          let index: number | null = taskIndex
          if (typeof taskText === "string") {
            // Ticked on an offline copy: the list may have changed since.
            const memo = await getMemoById(id)
            if (!memo || memo.deletedAt) {
              return { response: jsonError("Memo not found.", { status: 404 }) }
            }
            index = locateTask(memo.content, taskIndex, taskText)
            if (index === null) {
              return {
                response: jsonError("This task changed since it was ticked.", { status: 409 }),
              }
            }
          }
          const updated = await toggleMemoTask(id, index, taskCompleted)
          if (!updated) return { response: jsonError("Memo not found.", { status: 404 }) }
          return { response: Response.json({ ok: true, memo: updated }), entityId: id }
        },
        async replay() {
          return Response.json({ ok: true, memo: await getMemoById(id), replayed: true })
        },
      })
    }

    // Task done / not done from an offline copy: only the status, on top of what is stored now.
    if (body.metadata === undefined && body.taskPatch !== undefined) {
      const patch = cleanTaskStatusPatch(body.taskPatch)
      if (!patch) return jsonError("taskPatch may only set status and completedAt.")
      return await withIdempotency(request, {
        scope: "task.status",
        async run() {
          const memo = await getMemoById(id)
          if (!memo || memo.deletedAt) {
            return { response: jsonError("Memo not found.", { status: 404 }) }
          }
          const task = (memo.metadata as { task?: Record<string, unknown> } | null)?.task ?? {}
          const updated = await updateMemo(id, {
            metadata: mergeIncomingMemoMetadata(memo.metadata, {
              task: { ...task, enabled: true, ...patch },
            }),
          })
          return { response: Response.json({ ok: true, memo: updated }), entityId: id }
        },
        async replay() {
          return Response.json({ ok: true, memo: await getMemoById(id), replayed: true })
        },
      })
    }

    // Direct in-place task checklist item reorder support
    if (
      body.reorderTask &&
      typeof body.reorderTask === "object" &&
      typeof body.reorderTask.fromIndex === "number" &&
      typeof body.reorderTask.targetIndex === "number" &&
      (body.reorderTask.position === "before" || body.reorderTask.position === "after")
    ) {
      const updated = await reorderMemoTask(
        id,
        body.reorderTask.fromIndex,
        body.reorderTask.targetIndex,
        body.reorderTask.position,
      )
      if (!updated) return jsonError("Memo not found.", { status: 404 })
      return Response.json({ ok: true, memo: updated })
    }

    if (body.restore === true) {
      const restored = await restoreMemo(id)
      if (!restored) return jsonError("Memo not found.", { status: 404 })
      return Response.json({ ok: true, memo: restored })
    }

    const updates: Parameters<typeof updateMemo>[1] = {}

    if (typeof body.content === "string") {
      updates.content = body.content
    }
    if (
      body.visibility === "private" ||
      body.visibility === "protected" ||
      body.visibility === "public"
    ) {
      updates.visibility = body.visibility
    }
    if (isMemoMaturity(body.maturity)) {
      updates.maturity = body.maturity
    }
    if (typeof (body as Record<string, unknown>).password === "string") {
      updates.password = ((body as Record<string, unknown>).password as string).trim() || null
    }
    if (typeof body.isPinned === "boolean") {
      updates.isPinned = body.isPinned
    }
    if (typeof body.isArchived === "boolean") {
      updates.isArchived = body.isArchived
    }
    if (body.space !== undefined) {
      updates.space = typeof body.space === "string" && body.space.trim() ? body.space.trim() : null
    }
    if (body.streamScope === "contact" || body.streamScope === "main") {
      updates.streamScope = body.streamScope
    }
    if (Array.isArray(body.personIds)) {
      updates.personIds = body.personIds.filter((p): p is string => typeof p === "string")
    }
    if (typeof body.metadata === "object" && body.metadata !== null) {
      updates.metadata = body.metadata as Record<string, unknown>
    }

    const updated = await updateMemo(id, updates)
    if (!updated) return jsonError("Memo not found.", { status: 404 })

    return Response.json({ ok: true, memo: updated })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to update memo."
    return jsonError(msg, { status: 500 })
  }
}

export const DELETE: APIRoute = async ({ params, locals, url }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  const { id } = params
  if (!id) return jsonError("Memo ID is required.", { status: 400 })

  const outcome = await deleteMemoWithOutcome(id, {
    deleteAttachments: url.searchParams.get("attachments") === "delete",
    permanent: url.searchParams.get("permanent") === "true",
  })
  if (!outcome.deleted) return jsonError("Memo not found.", { status: 404 })

  return Response.json({ ok: true, softDeleted: outcome.softDeleted, memo: outcome.memo })
}
