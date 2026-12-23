import type { APIRoute } from "astro"
import { jsonError } from "../../../lib/api/jsonResponse"
import {
  createSpace,
  deleteSpace,
  getMemosStats,
  mergeSpaces,
  renameSpace,
  setSpaceDefaultTemplate,
  setSpaceLocked,
} from "../../../lib/models/memos"
import { DEFAULT_UNSPACED_SPACE_ID, isReservedSpaceName } from "../../../lib/notes/listing"

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  const stats = await getMemosStats()
  return Response.json({
    ok: true,
    spaces: stats.spaces,
    stats,
  })
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const body = (await request.json()) as {
      action?: unknown
      name?: unknown
      oldName?: unknown
      newName?: unknown
      sourceName?: unknown
      targetName?: unknown
      spaceName?: unknown
      deleteNotes?: unknown
      locked?: unknown
      defaultTemplateId?: unknown
    }

    const action = typeof body.action === "string" ? body.action.toLowerCase() : ""

    if (action === "create") {
      const name = typeof body.name === "string" ? body.name.trim() : ""
      if (!name) return jsonError("Space name cannot be empty.")
      if (isReservedSpaceName(name)) {
        return jsonError(`"${name}" is reserved for the default unspaced notes space.`)
      }
      await createSpace(name, Boolean(body.locked))
    } else if (action === "set_locked") {
      const spaceName = typeof body.spaceName === "string" ? body.spaceName.trim() : ""
      if (!spaceName) return jsonError("Space name is required.")
      if (spaceName === DEFAULT_UNSPACED_SPACE_ID || isReservedSpaceName(spaceName)) {
        return jsonError("Default space cannot be locked.")
      }
      if (typeof body.locked !== "boolean") {
        return jsonError("Locked state must be a boolean.")
      }
      await setSpaceLocked(spaceName, body.locked)
    } else if (action === "set_template") {
      const spaceName = typeof body.spaceName === "string" ? body.spaceName.trim() : ""
      if (!spaceName) return jsonError("Space name is required.")
      const defaultTemplateId =
        typeof body.defaultTemplateId === "string" && body.defaultTemplateId.trim()
          ? body.defaultTemplateId.trim()
          : null
      await setSpaceDefaultTemplate(spaceName, defaultTemplateId)
    } else if (action === "rename") {
      const oldName = typeof body.oldName === "string" ? body.oldName.trim() : ""
      const newName = typeof body.newName === "string" ? body.newName.trim() : ""
      if (!oldName || !newName) return jsonError("Both old and new space names are required.")
      if (oldName === DEFAULT_UNSPACED_SPACE_ID) {
        return jsonError("Default space cannot be renamed.")
      }
      if (isReservedSpaceName(newName)) {
        return jsonError(`"${newName}" is reserved for the default unspaced notes space.`)
      }
      await renameSpace(oldName, newName)
    } else if (action === "merge") {
      const sourceName = typeof body.sourceName === "string" ? body.sourceName.trim() : ""
      const targetName = typeof body.targetName === "string" ? body.targetName.trim() : ""
      if (!sourceName || !targetName)
        return jsonError("Both source and target space names are required.")
      await mergeSpaces(sourceName, targetName)
    } else if (action === "delete") {
      const spaceName = typeof body.spaceName === "string" ? body.spaceName.trim() : ""
      if (!spaceName) return jsonError("Space name is required.")
      if (spaceName === DEFAULT_UNSPACED_SPACE_ID) {
        return jsonError("Default space cannot be removed.")
      }
      const deleteNotes = Boolean(body.deleteNotes)
      await deleteSpace(spaceName, deleteNotes)
    } else {
      return jsonError("Invalid space action.")
    }

    const stats = await getMemosStats()
    return Response.json({
      ok: true,
      spaces: stats.spaces,
      stats,
    })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to process space action."
    return jsonError(msg, { status: 500 })
  }
}
