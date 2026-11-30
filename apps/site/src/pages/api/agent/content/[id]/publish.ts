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
    status?: "draft" | "scheduled" | "public" | "unlisted" | "protected" | "published"
    password?: string
    scheduledAt?: string | null
  }>(request)
  if (!body.ok) return body.response

  let targetStatus: "draft" | "scheduled" | "public" | "unlisted" | "protected" | undefined
  if (body.data.status) {
    if (
      !["draft", "scheduled", "public", "unlisted", "protected", "published"].includes(
        body.data.status,
      )
    ) {
      return jsonError(400, "status must be draft, scheduled, public, unlisted, or protected")
    }
    targetStatus = body.data.status === "published" ? "public" : body.data.status
  } else if (typeof body.data.published === "boolean") {
    targetStatus = body.data.published ? "public" : "draft"
  } else {
    return jsonError(
      400,
      "published (boolean) or status (draft | scheduled | public | unlisted | protected) is required",
    )
  }

  let scheduledAt: Date | null | undefined
  if (targetStatus === "scheduled") {
    const raw = typeof body.data.scheduledAt === "string" ? body.data.scheduledAt.trim() : ""
    const parsed = raw ? new Date(raw) : existing.scheduledAt
    if (!parsed || Number.isNaN(parsed.getTime())) {
      return jsonError(400, "scheduledAt (ISO date string) is required for scheduled content")
    }
    if (parsed.getTime() <= Date.now()) {
      return jsonError(400, "scheduledAt must be in the future")
    }
    scheduledAt = parsed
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
  await setContentStatus(id, targetStatus, passwordHash, scheduledAt)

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
