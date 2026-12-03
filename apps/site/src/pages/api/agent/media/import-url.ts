import type { APIRoute } from "astro"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireManagementToken,
} from "../../../../lib/auth/managementToken"
import { importRemoteImage } from "../../../../lib/unfurl"

export const POST: APIRoute = async ({ request }) => {
  const denied = await requireManagementToken(request, "media:write")
  if (denied) return denied

  const body = await readJsonBody<{ url?: unknown }>(request)
  if (!body.ok) return body.response

  const url = typeof body.data.url === "string" ? body.data.url.trim() : ""
  if (!url) return jsonError(400, "url is required")

  const asset = await importRemoteImage(url)
  if (!asset) {
    return jsonError(422, "Could not import image from URL")
  }

  return jsonOk(asset, 201)
}
