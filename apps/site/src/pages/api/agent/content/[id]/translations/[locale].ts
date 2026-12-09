import type { APIRoute } from "astro"
import { serializeTranslation } from "../../../../../../lib/agent/serialize"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireConfirm,
  requireManagementToken,
} from "../../../../../../lib/auth/managementToken"
import {
  deleteTranslation,
  getContentById,
  updateContent,
  upsertTranslation,
} from "../../../../../../lib/models/content"

export const PUT: APIRoute = async ({ params, request }) => {
  const denied = await requireManagementToken(request, "content:write")
  if (denied) return denied

  const id = params.id?.trim() ?? ""
  const locale = params.locale?.trim() ?? ""
  if (!id || !locale) return jsonError(400, "id and locale are required")

  const existing = await getContentById(id)
  if (!existing) return jsonError(404, "Content not found")

  if (locale === (existing.primaryLanguage || "vi")) {
    return jsonError(
      400,
      `locale cannot match primaryLanguage ("${existing.primaryLanguage}"). Update the main content fields directly via PATCH /content/:id.`,
    )
  }

  const body = await readJsonBody<{
    title?: string
    summary?: string | null
    body?: string
    seoTitle?: string | null
    seoDescription?: string | null
  }>(request)
  if (!body.ok) return body.response

  const title = body.data.title?.trim() ?? ""
  const trBody = typeof body.data.body === "string" ? body.data.body : ""
  if (existing.type === "quote") {
    if (!trBody.trim())
      return jsonError(400, "body (quote content) is required for quote translations")
  } else if (!title) {
    return jsonError(400, "title is required")
  }

  const tr = await upsertTranslation({
    contentItemId: id,
    locale,
    title,
    summary:
      body.data.summary === null
        ? null
        : typeof body.data.summary === "string"
          ? body.data.summary.trim() || null
          : undefined,
    body: trBody,
    seoTitle:
      body.data.seoTitle === null
        ? null
        : typeof body.data.seoTitle === "string"
          ? body.data.seoTitle.trim() || null
          : undefined,
    seoDescription:
      body.data.seoDescription === null
        ? null
        : typeof body.data.seoDescription === "string"
          ? body.data.seoDescription.trim() || null
          : undefined,
  })

  const allowed = existing.allowedLanguages ?? ["vi", "en", "zh"]
  if (!allowed.includes(locale)) {
    await updateContent(id, { allowedLanguages: [...allowed, locale] })
  }

  return jsonOk({ translation: serializeTranslation(tr) })
}

export const DELETE: APIRoute = async ({ params, request, url }) => {
  const denied = await requireManagementToken(request, "content:write")
  if (denied) return denied

  const id = params.id?.trim() ?? ""
  const locale = params.locale?.trim() ?? ""
  if (!id || !locale) return jsonError(400, "id and locale are required")

  const body = await readJsonBody(request)
  if (!body.ok) return body.response
  const confirmError = requireConfirm(body.data, url)
  if (confirmError) return confirmError

  const existing = await getContentById(id)
  if (!existing) return jsonError(404, "Content not found")

  await deleteTranslation(id, locale)
  return jsonOk({ deleted: true, contentItemId: id, locale })
}
