import type { APIRoute } from "astro"
import { serializeContent } from "../../../../../lib/agent/serialize"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireManagementToken,
} from "../../../../../lib/auth/managementToken"
import { getContentById, setPublished } from "../../../../../lib/models/content"
import { crossPost, formatPosseResults } from "../../../../../lib/posse/index"

export const POST: APIRoute = async ({ params, request }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const id = params.id
  if (!id) return jsonError(400, "id is required")

  const existing = await getContentById(id)
  if (!existing) return jsonError(404, "Content not found")

  const body = await readJsonBody<{ published?: boolean }>(request)
  if (!body.ok) return body.response

  if (typeof body.data.published !== "boolean") {
    return jsonError(400, "published (boolean) is required")
  }

  const wasPublished = existing.status === "published"
  await setPublished(id, body.data.published)

  let posseMessage: string | undefined
  if (body.data.published && !wasPublished && existing.posseChannels) {
    const results = await crossPost(existing, existing.posseChannels)
    const formatted = formatPosseResults(results)
    if (formatted) posseMessage = formatted
  }

  const updated = await getContentById(id)
  if (!updated) return jsonError(404, "Content not found")
  return jsonOk({
    ...serializeContent(updated),
    ...(posseMessage ? { posse: posseMessage } : {}),
  })
}
