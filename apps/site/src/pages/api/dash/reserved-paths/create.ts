import type { APIRoute } from "astro"
import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../lib/auth/session"
import { createReservedPath } from "../../../../lib/models/slug"

export const POST: APIRoute = async ({ locals, request }) => {
  const session = locals.session
  const form = await request.formData()
  const path = form.get("path")?.toString().trim()
  const note = form.get("note")?.toString().trim() || undefined

  if (!path) {
    flash(session, FLASH_ERROR_KEY, "Path is required.")
    return redirectTo("/dash/reserved-paths")
  }

  const created = await createReservedPath(path, note)
  if (!created) {
    flash(session, FLASH_ERROR_KEY, "Invalid path or it already exists.")
    return redirectTo("/dash/reserved-paths")
  }

  flash(session, FLASH_NOTICE_KEY, `Reserved path "${created.path}" added.`)
  return redirectTo("/dash/reserved-paths")
}
