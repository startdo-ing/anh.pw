import type { APIRoute } from "astro"

import { updateContent } from "../../../../../lib/content/repository"

export const POST: APIRoute = async ({ params, request }) => {
  const id = params.id
  if (!id) {
    return new Response("Not found", { status: 404 })
  }

  const form = await request.formData()
  const canvasOffsetX = Number(form.get("canvasOffsetX"))
  const canvasOffsetY = Number(form.get("canvasOffsetY"))

  const item = await updateContent(id, {
    canvasOffsetX: Number.isFinite(canvasOffsetX) ? canvasOffsetX : 0,
    canvasOffsetY: Number.isFinite(canvasOffsetY) ? canvasOffsetY : 0,
  })

  if (!item) {
    return new Response("Not found", { status: 404 })
  }

  return new Response(null, {
    status: 302,
    headers: { Location: `/dash/content/${id}/edit?tab=layout` },
  })
}
