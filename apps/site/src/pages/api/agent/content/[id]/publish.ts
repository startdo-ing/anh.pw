import type { APIRoute } from "astro"
import { serializeContent } from "../../../../../lib/agent/serialize"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireManagementToken,
} from "../../../../../lib/auth/managementToken"
import { getContentById } from "../../../../../lib/models/content"
import { crossPost, formatPosseResults } from "../../../../../lib/posse/index"

export const POST: APIRoute = async ({ params, request }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const id = params.id
  if (!id) return jsonError(400, "id is required")

  const existing = await getContentById(id)
  if (!existing) return jsonError(404, "Content not found")

  const body = await readJsonBody<{
    published?: boolean
    status?: "draft" | "public" | "unlisted" | "protected" | "published"
    password?: string
  }>(request)
  if (!body.ok) return body.response

  let targetStatus: "draft" | "public" | "unlisted" | "protected" | undefined
  if (body.data.status) {
    if (!["draft", "public", "unlisted", "protected", "published"].includes(body.data.status)) {
      return jsonError(400, "status must be draft, public, unlisted, or protected")
    }
    targetStatus = body.data.status === "published" ? "public" : body.data.status
  } else if (typeof body.data.published === "boolean") {
    targetStatus = body.data.published ? "public" : "draft"
  } else {
    return jsonError(
      400,
      "published (boolean) or status (draft | public | unlisted | protected) is required",
    )
  }

  let passwordHash: string | null | undefined
  if (targetStatus === "protected") {
    if (body.data.password) {
      const { hashPostPassword } = await import("../../../../../lib/auth/postPassword")
      passwordHash = await hashPostPassword(body.data.password)
    } else if (!existing.passwordHash) {
      return jsonError(400, "password is required for protected content")
    }
  } else {
    passwordHash = null
  }

  const wasPublic = existing.status === "public" || existing.status === "published"
  const { setContentStatus } = await import("../../../../../lib/models/content")
  await setContentStatus(id, targetStatus, passwordHash)

  let posseMessage: string | undefined
  if (targetStatus === "public" && !wasPublic && existing.posseChannels) {
    const results = await crossPost(existing, existing.posseChannels)
    const formatted = formatPosseResults(results)
    if (formatted) posseMessage = formatted
  }

  const updated = await getContentById(id)
  if (!updated) return jsonError(404, "Content not found")
  const { listTranslations } = await import("../../../../../lib/models/content")
  const translations = await listTranslations(id)
  return jsonOk({
    ...serializeContent(updated, translations),
    ...(posseMessage ? { posse: posseMessage } : {}),
  })
}
