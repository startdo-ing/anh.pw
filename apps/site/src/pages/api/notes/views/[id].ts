import type { APIRoute } from "astro"
import { jsonError } from "../../../../lib/api/jsonResponse"
import { deleteSpaceView, updateSpaceView } from "../../../../lib/models/noteSpaceViews"
import { sanitizeSpaceViewLayout } from "../../../../lib/notes/spaceViews"

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) return jsonError("Unauthorized", { status: 401 })
  const id = params.id
  if (!id) return jsonError("View ID is required.", { status: 400 })
  try {
    const body = (await request.json()) as Record<string, unknown>
    const view = await updateSpaceView(id, {
      name: typeof body.name === "string" ? body.name : undefined,
      layout:
        body.layout === "grid" || body.layout === "list" || body.layout === "table"
          ? sanitizeSpaceViewLayout(body.layout)
          : undefined,
      filter: body.filter,
      sort: body.sort,
      columns: body.columns,
      totals: body.totals,
    })
    if (!view) return jsonError("View not found.", { status: 404 })
    return Response.json({ ok: true, view })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to update view."
    return jsonError(msg, { status: 400 })
  }
}

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return jsonError("Unauthorized", { status: 401 })
  const id = params.id
  if (!id) return jsonError("View ID is required.", { status: 400 })
  const deleted = await deleteSpaceView(id)
  if (!deleted) return jsonError("View not found.", { status: 404 })
  return Response.json({ ok: true })
}
