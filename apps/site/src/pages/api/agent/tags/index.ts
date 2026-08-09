import type { APIRoute } from "astro"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireManagementToken,
} from "../../../../lib/auth/managementToken"
import { createTag, listTags } from "../../../../lib/models/tags"

export const GET: APIRoute = async ({ request }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const tags = await listTags()
  return jsonOk({
    items: tags.map((tag) => ({
      id: tag.id,
      name: tag.name,
      createdAt: tag.createdAt.toISOString(),
    })),
  })
}

export const POST: APIRoute = async ({ request }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const body = await readJsonBody<{ name?: string }>(request)
  if (!body.ok) return body.response

  const name = body.data.name?.trim()
  if (!name) return jsonError(400, "name is required")

  try {
    const tag = await createTag(name)
    return jsonOk(
      {
        id: tag.id,
        name: tag.name,
        createdAt: tag.createdAt.toISOString(),
      },
      201,
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create tag"
    return jsonError(400, message)
  }
}
