import type { APIRoute } from "astro"
import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../../lib/auth/session"
import { updateTag } from "../../../../../lib/models/tags"

export const POST: APIRoute = async ({ locals, request, params }) => {
  const session = locals.session
  const id = params.id ?? ""
  const form = await request.formData()
  const name = form.get("name")?.toString() ?? ""

  const result = await updateTag(id, name)
  if (!result.ok) {
    const message =
      result.reason === "conflict"
        ? "A tag with that name or slug already exists."
        : result.reason === "invalid"
          ? "Tag name is required."
          : "Tag not found."
    flash(session, FLASH_ERROR_KEY, message)
    return redirectTo("/dash/tags")
  }

  flash(session, FLASH_NOTICE_KEY, `Tag "#${result.tag.name}" updated.`)
  return redirectTo("/dash/tags")
}
