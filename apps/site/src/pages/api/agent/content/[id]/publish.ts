import type { APIRoute } from "astro"
import { serializeContent } from "../../../../../lib/agent/serialize"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireManagementToken,
} from "../../../../../lib/auth/managementToken"
import {
  getContentById,
  listTranslations,
  setContentStatus,
  updateContent,
} from "../../../../../lib/models/content"
import { getMediaAssetForCover, listContentMedia } from "../../../../../lib/models/contentMedia"
import { getAliasesForContent } from "../../../../../lib/models/slug"
import { crossPost, formatPosseResults } from "../../../../../lib/posse/index"

export const POST: APIRoute = async ({ params, request }) => {
  const denied = await requireManagementToken(request, "content:write")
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
    posseChannels?: { x?: boolean; facebook?: boolean; zalo?: boolean; linkedin?: boolean } | null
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
  if (body.data.posseChannels !== undefined) {
    const nextChannels =
      body.data.posseChannels && typeof body.data.posseChannels === "object"
        ? {
            x: Boolean(body.data.posseChannels.x),
            facebook: Boolean(body.data.posseChannels.facebook),
            zalo: Boolean(body.data.posseChannels.zalo),
            linkedin: Boolean(body.data.posseChannels.linkedin),
          }
        : null
    await updateContent(id, { posseChannels: nextChannels })
  }
  await setContentStatus(id, targetStatus, passwordHash, scheduledAt)

  const refreshed = (await getContentById(id)) ?? existing
  let posseMessage: string | undefined
  if (targetStatus === "public" && !wasPublic && refreshed.posseChannels) {
    const results = await crossPost(refreshed, refreshed.posseChannels)
    const formatted = formatPosseResults(results)
    if (formatted) posseMessage = formatted
  }

  const [translations, media, aliases, cover] = await Promise.all([
    listTranslations(id),
    listContentMedia(id),
    getAliasesForContent(id),
    getMediaAssetForCover(refreshed.coverMediaAssetId),
  ])
  return jsonOk({
    ...serializeContent(refreshed, translations, { media, aliases, cover }),
    ...(posseMessage ? { posse: posseMessage } : {}),
  })
}
