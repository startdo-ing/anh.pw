import type { APIRoute } from "astro"
import { jsonError } from "../../../lib/api/jsonResponse"
import { unfurlUrl } from "../../../lib/unfurl"

export const POST: APIRoute = async ({ request }) => {
  let url = ""
  const contentType = request.headers.get("content-type") || ""

  try {
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as { url?: unknown }
      url = typeof body.url === "string" ? body.url.trim() : ""
    } else {
      const form = await request.formData()
      url = form.get("url")?.toString().trim() ?? ""
    }
  } catch {
    return jsonError("Invalid request body.")
  }

  if (!url) {
    return jsonError("URL is required.")
  }

  try {
    const result = await unfurlUrl(url)
    return Response.json({
      ok: true,
      title: result.title,
      description: result.description,
      imageAsset: result.imageAsset,
      finalUrl: result.finalUrl,
    })
  } catch (error) {
    const message =
      error instanceof Error && error.name === "AbortError"
        ? "Timed out loading that URL."
        : error instanceof Error
          ? error.message
          : "Could not load URL metadata."
    const status =
      message.includes("not allowed") ||
      message.includes("valid http") ||
      message.includes("resolve") ||
      message.includes("Timed out")
        ? 400
        : 502
    return jsonError(message, { status })
  }
}
