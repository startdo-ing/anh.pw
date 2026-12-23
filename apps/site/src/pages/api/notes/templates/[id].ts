import type { APIRoute } from "astro"
import { jsonError } from "../../../../lib/api/jsonResponse"
import {
  deleteNoteTemplate,
  getNoteTemplateById,
  updateNoteTemplate,
} from "../../../../lib/models/noteTemplates"

export const GET: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return jsonError("Unauthorized", { status: 401 })
  const id = params.id
  if (!id) return jsonError("Template ID is required.", { status: 400 })
  const template = await getNoteTemplateById(id)
  if (!template) return jsonError("Template not found.", { status: 404 })
  return Response.json({ ok: true, template })
}

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) return jsonError("Unauthorized", { status: 401 })
  const id = params.id
  if (!id) return jsonError("Template ID is required.", { status: 400 })
  try {
    const body = (await request.json()) as Record<string, unknown>
    const template = await updateNoteTemplate(id, {
      name: typeof body.name === "string" ? body.name : undefined,
      description: typeof body.description === "string" ? body.description : undefined,
      properties: body.properties,
      starterBody: typeof body.starterBody === "string" ? body.starterBody : undefined,
      tags: body.tags,
    })
    if (!template) return jsonError("Template not found.", { status: 404 })
    return Response.json({ ok: true, template })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to update template."
    return jsonError(msg, { status: 400 })
  }
}

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return jsonError("Unauthorized", { status: 401 })
  const id = params.id
  if (!id) return jsonError("Template ID is required.", { status: 400 })
  const deleted = await deleteNoteTemplate(id)
  if (!deleted) return jsonError("Template not found.", { status: 404 })
  return Response.json({ ok: true })
}
