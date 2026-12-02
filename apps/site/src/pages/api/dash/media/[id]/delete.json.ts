import type { APIRoute } from "astro"
import { jsonError } from "../../../../../lib/api/jsonResponse"
import { deleteMediaAsset, isMediaAssetUsedElsewhere } from "../../../../../lib/media/storage"

export const DELETE: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  const id = params.id?.trim()
  if (!id) {
    return jsonError("Asset ID is required.", { status: 400 })
  }

  const body = (await request.json().catch(() => null)) as { excludeMemoId?: unknown } | null
  const excludeMemoId =
    typeof body?.excludeMemoId === "string" && body.excludeMemoId.trim()
      ? body.excludeMemoId.trim()
      : null

  try {
    const usedElsewhere = await isMediaAssetUsedElsewhere(id, { excludeMemoId })
    if (usedElsewhere) {
      return Response.json(
        {
          ok: false,
          isShared: true,
          error: "Asset is still used in another note or post.",
        },
        { status: 409 },
      )
    }

    const deleted = await deleteMediaAsset(id)
    if (!deleted) {
      return jsonError("Asset not found.", { status: 404 })
    }

    return Response.json({ ok: true })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to delete asset."
    return jsonError(msg, { status: 500 })
  }
}
