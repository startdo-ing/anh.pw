import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../lib/api/jsonResponse"
import { isMemoMaturity } from "../../../../../lib/knowledge/refs"
import { createMemo } from "../../../../../lib/models/memos"
import { getPersonById } from "../../../../../lib/models/relationships"

export const POST: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  const id = params.id ?? ""
  const person = await getPersonById(id)
  if (!person) return jsonError("Person not found.", { status: 404 })

  try {
    const body = (await request.json()) as {
      content?: unknown
      isTask?: unknown
      dueAt?: unknown
      priority?: unknown
      streamScope?: unknown
      maturity?: unknown
      space?: unknown
    }

    const content = typeof body.content === "string" ? body.content.trim() : ""
    if (!content) return jsonError("Content cannot be empty.", { status: 400 })

    const isTask = Boolean(body.isTask)
    const streamScope = body.streamScope === "main" ? "main" : "contact"
    const maturity = isMemoMaturity(body.maturity) ? body.maturity : "seedling"
    const space = typeof body.space === "string" && body.space.trim() ? body.space.trim() : null

    const dueAt = typeof body.dueAt === "string" && body.dueAt.trim() ? body.dueAt.trim() : null
    const priority =
      body.priority === "low" ||
      body.priority === "medium" ||
      body.priority === "high" ||
      body.priority === "urgent"
        ? body.priority
        : null

    const memo = await createMemo({
      content,
      visibility: "private",
      maturity,
      space,
      streamScope,
      personIds: [person.id],
      metadata: isTask
        ? {
            task: {
              enabled: true,
              status: "todo",
              dueAt,
              priority,
            },
          }
        : undefined,
    })

    return jsonData({ ok: true, memo }, 201)
  } catch (err: unknown) {
    console.error("[POST /api/notes/people/[id]/memos] failed:", err)
    const msg = err instanceof Error ? err.message : "Failed to create contact note."
    return jsonError(msg, { status: 500 })
  }
}
