import type { APIRoute } from "astro"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireManagementToken,
} from "../../../../lib/auth/managementToken"
import { createReservedPath, listReservedPaths } from "../../../../lib/models/slug"

export const GET: APIRoute = async ({ request }) => {
  const denied = await requireManagementToken(request, "site:read")
  if (denied) return denied

  const items = await listReservedPaths()
  return jsonOk({
    items: items.map((item) => ({
      id: item.id,
      path: item.path,
      note: item.note,
      createdAt: item.createdAt.toISOString(),
    })),
  })
}

export const POST: APIRoute = async ({ request }) => {
  const denied = await requireManagementToken(request, "site:write")
  if (denied) return denied

  const body = await readJsonBody<{ path?: unknown; note?: unknown }>(request)
  if (!body.ok) return body.response

  const path = typeof body.data.path === "string" ? body.data.path.trim() : ""
  const note = typeof body.data.note === "string" ? body.data.note.trim() || undefined : undefined
  if (!path) return jsonError(400, "path is required")

  const created = await createReservedPath(path, note)
  if (!created) {
    return jsonError(409, "Invalid slug format or reserved path already exists")
  }

  return jsonOk(
    {
      id: created.id,
      path: created.path,
      note: created.note,
      createdAt: created.createdAt.toISOString(),
    },
    201,
  )
}
