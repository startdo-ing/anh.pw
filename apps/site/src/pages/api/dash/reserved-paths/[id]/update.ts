import type { APIRoute } from "astro"
import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../../lib/auth/session"
import { updateReservedPath } from "../../../../../lib/models/slug"

export const POST: APIRoute = async ({ locals, request, params }) => {
  const session = locals.session
  const id = params.id ?? ""
  const form = await request.formData()
  const path = form.get("path")?.toString() ?? ""
  const noteRaw = form.get("note")
  const note = noteRaw === null ? undefined : noteRaw.toString()

  const result = await updateReservedPath(id, path, note)
  if (!result.ok) {
    const message =
      result.reason === "conflict"
        ? "That reserved path already exists."
        : result.reason === "invalid"
          ? "Invalid path."
          : "Reserved path not found."
    flash(session, FLASH_ERROR_KEY, message)
    return redirectTo("/dash/reserved-paths")
  }

  flash(session, FLASH_NOTICE_KEY, `Reserved path "${result.path.path}" updated.`)
  return redirectTo("/dash/reserved-paths")
}
