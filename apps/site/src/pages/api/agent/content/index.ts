import type { APIRoute } from "astro"
import { asStringArray, isContentType, serializeContent } from "../../../../lib/agent/serialize"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireManagementToken,
} from "../../../../lib/auth/managementToken"
import type { ContentStatus, ContentType } from "../../../../lib/models/content"
import {
  createContent,
  getContentById,
  listAllContent,
  setPublished,
} from "../../../../lib/models/content"
import { checkSlugAvailability } from "../../../../lib/models/slug"
import { slugify } from "../../../../lib/slug"

export const GET: APIRoute = async ({ request, url }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const typeParam = url.searchParams.get("type")
  const statusParam = url.searchParams.get("status")

  if (typeParam && !isContentType(typeParam)) {
    return jsonError(
      400,
      `Invalid type. Expected one of: post, article, image, link, code, video, quote`,
    )
  }
  if (statusParam && statusParam !== "draft" && statusParam !== "published") {
    return jsonError(400, "Invalid status. Expected draft or published")
  }

  const items = await listAllContent({
    type: typeParam as ContentType | undefined,
    status: statusParam as ContentStatus | undefined,
  })

  return jsonOk({ items: items.map(serializeContent) })
}

export const POST: APIRoute = async ({ request }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const body = await readJsonBody<{
    type?: string
    title?: string
    slug?: string
    summary?: string
    body?: string
    externalUrl?: string
    tagNames?: unknown
    publish?: boolean
  }>(request)
  if (!body.ok) return body.response

  const data = body.data
  const title = data.title?.trim()
  if (!title) return jsonError(400, "title is required")

  const type = (data.type ?? "post").trim()
  if (!isContentType(type)) {
    return jsonError(
      400,
      "Invalid type. Expected one of: post, article, image, link, code, video, quote",
    )
  }

  const rawSlug = data.slug?.trim() || slugify(title)
  const slugCheck = await checkSlugAvailability(rawSlug)
  if (!slugCheck.ok) {
    return jsonError(409, "Slug is not available", { conflict: slugCheck.conflict, slug: rawSlug })
  }

  const tagNames = asStringArray(data.tagNames) ?? []
  const item = await createContent({
    type,
    slug: slugCheck.slug,
    title,
    summary: data.summary?.trim() || undefined,
    body: data.body ?? "",
    externalUrl: data.externalUrl?.trim() || undefined,
    tagNames,
  })

  if (data.publish === true) {
    await setPublished(item.id, true)
  }

  const saved = (await getContentById(item.id)) ?? item
  return jsonOk(serializeContent(saved), 201)
}
