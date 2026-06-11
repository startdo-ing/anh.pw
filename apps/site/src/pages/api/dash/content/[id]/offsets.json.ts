import type { APIRoute } from "astro"

import { updateContent } from "../../../../../lib/content/repository"

export const PATCH: APIRoute = async ({ params, request }) => {
  const id = params.id
  if (!id) {
    return new Response(JSON.stringify({ error: "Not found" }), { status: 404 })
  }

  const body = (await request.json()) as { canvasOffsetX?: number; canvasOffsetY?: number }
  const item = await updateContent(id, {
    canvasOffsetX: body.canvasOffsetX ?? 0,
    canvasOffsetY: body.canvasOffsetY ?? 0,
  })

  if (!item) {
    return new Response(JSON.stringify({ error: "Not found" }), { status: 404 })
  }

  return new Response(JSON.stringify({ ok: true, item }), {
    headers: { "Content-Type": "application/json" },
  })
}
