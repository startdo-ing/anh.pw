import type { APIRoute } from "astro"
import { jsonError } from "../../../../lib/api/jsonResponse"
import { createSpaceView, listSpaceViews } from "../../../../lib/models/noteSpaceViews"
import { sanitizeSpaceViewLayout } from "../../../../lib/notes/spaceViews"

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) return jsonError("Unauthorized", { status: 401 })
  const space = url.searchParams.get("space")?.trim() || undefined
  const views = await listSpaceViews(space)
  return Response.json({ ok: true, views })
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return jsonError("Unauthorized", { status: 401 })
  try {
    const body = (await request.json()) as Record<string, unknown>
    const view = await createSpaceView({
      space: typeof body.space === "string" ? body.space : "",
      name: typeof body.name === "string" ? body.name : "",
      layout: sanitizeSpaceViewLayout(body.layout, "grid"),
      filter: body.filter,
      sort: body.sort,
      columns: body.columns,
      totals: body.totals,
    })
    return Response.json({ ok: true, view }, { status: 201 })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to save view."
    return jsonError(msg, { status: 400 })
  }
}
