import type { APIRoute } from "astro"
import { jsonError } from "../../../../lib/api/jsonResponse"
import {
  createNoteTemplate,
  installStarterNoteTemplates,
  listNoteTemplates,
} from "../../../../lib/models/noteTemplates"

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return jsonError("Unauthorized", { status: 401 })
  const templates = await listNoteTemplates()
  return Response.json({ ok: true, templates })
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return jsonError("Unauthorized", { status: 401 })
  try {
    const body = (await request.json()) as {
      action?: unknown
      name?: unknown
      description?: unknown
      properties?: unknown
      starterBody?: unknown
      tags?: unknown
    }
    if (body.action === "install_starters") {
      const templates = await installStarterNoteTemplates()
      return Response.json({ ok: true, templates })
    }
    const name = typeof body.name === "string" ? body.name : ""
    const template = await createNoteTemplate({
      name,
      description: typeof body.description === "string" ? body.description : "",
      properties: body.properties,
      starterBody: typeof body.starterBody === "string" ? body.starterBody : "",
      tags: body.tags,
    })
    return Response.json({ ok: true, template }, { status: 201 })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to save template."
    return jsonError(msg, { status: 400 })
  }
}
