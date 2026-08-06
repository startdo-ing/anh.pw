import type { APIRoute } from "astro"
import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../lib/auth/constants"
import { flash, readSession, redirectWithSession } from "../../../../lib/auth/session"
import { createTag } from "../../../../lib/models/tags"

export const POST: APIRoute = async ({ request }) => {
  const session = readSession(request)
  const form = await request.formData()
  const name = form.get("name")?.toString().trim()

  if (!name) {
    flash(session, FLASH_ERROR_KEY, "Tag name is required.")
    return redirectWithSession("/dash/tags", session)
  }

  await createTag(name)
  flash(session, FLASH_NOTICE_KEY, `Tag "#${name}" created.`)
  return redirectWithSession("/dash/tags", session)
}
