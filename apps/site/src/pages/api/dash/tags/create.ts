import type { APIRoute } from "astro"
import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../lib/auth/session"
import { createTag } from "../../../../lib/models/tags"

export const POST: APIRoute = async ({ locals, request }) => {
  const session = locals.session
  const form = await request.formData()
  const name = form.get("name")?.toString().trim()

  if (!name) {
    flash(session, FLASH_ERROR_KEY, "Tag name is required.")
    return redirectTo("/dash/tags")
  }

  await createTag(name)
  flash(session, FLASH_NOTICE_KEY, `Tag "#${name}" created.`)
  return redirectTo("/dash/tags")
}
