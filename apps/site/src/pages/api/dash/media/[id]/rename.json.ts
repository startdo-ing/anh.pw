import type { APIRoute } from "astro"
import { jsonError } from "../../../../../lib/api/jsonResponse"
import {
  abortStagedRename,
  commitRenameMediaAsset,
  stageRenameMediaAsset,
} from "../../../../../lib/media/storage"

export const POST: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  const id = params.id?.trim()
  if (!id) {
    return jsonError("Asset ID is required.", { status: 400 })
  }

  let body: { filename?: unknown; mode?: unknown; stagedStoragePath?: unknown } | null = null
  try {
    body = (await request.json()) as {
      filename?: unknown
      mode?: unknown
      stagedStoragePath?: unknown
    }
  } catch {
    return jsonError("Invalid JSON.", { status: 400 })
  }

  const mode =
    body?.mode === "stage" || body?.mode === "abort" || body?.mode === "commit"
      ? body.mode
      : "commit"

  try {
    if (mode === "abort") {
      const stagedStoragePath =
        typeof body?.stagedStoragePath === "string" ? body.stagedStoragePath.trim() : ""
      if (!stagedStoragePath) {
        return jsonError("stagedStoragePath is required for abort.", { status: 400 })
      }
      await abortStagedRename(id, stagedStoragePath)
      return Response.json({ ok: true })
    }

    const filename = typeof body?.filename === "string" ? body.filename.trim() : ""
    if (!filename) {
      return jsonError("Filename is required.", { status: 400 })
    }

    if (mode === "stage") {
      const staged = await stageRenameMediaAsset(id, filename)
      if (!staged) {
        return jsonError("Asset not found.", { status: 404 })
      }
      return Response.json({ ok: true, ...staged })
    }

    const committed = await commitRenameMediaAsset(id, filename)
    if (!committed) {
      return jsonError("Asset not found.", { status: 404 })
    }
    return Response.json({
      ok: true,
      assetId: committed.asset.id,
      filename: committed.asset.filename,
      storagePath: committed.asset.storagePath,
      oldUrl: committed.oldUrl,
      newUrl: committed.newUrl,
    })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to rename asset."
    return jsonError(msg, { status: 500 })
  }
}
