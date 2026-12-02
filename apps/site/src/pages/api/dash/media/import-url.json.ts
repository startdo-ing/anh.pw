import type { APIRoute } from "astro"
import { jsonError } from "../../../../lib/api/jsonResponse"
import { importRemoteImage } from "../../../../lib/unfurl"

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  let url = ""
  try {
    const body = (await request.json()) as { url?: unknown }
    url = typeof body.url === "string" ? body.url.trim() : ""
  } catch {
    return jsonError("Invalid request body.")
  }

  if (!url) {
    return jsonError("Image URL is required.")
  }

  const asset = await importRemoteImage(url)
  if (!asset) {
    return jsonError("Could not import image from URL.", { status: 422 })
  }

  return Response.json({
    ok: true,
    ...asset,
  })
}
