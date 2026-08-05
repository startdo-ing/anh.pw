import type { APIRoute } from "astro"
import { deleteTag } from "../../../../../lib/models/tags"
import { flash, readSession, redirectWithSession } from "../../../../../lib/auth/session"
import { FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"

export const POST: APIRoute = async ({ request, params }) => {
  const session = readSession(request)
  const id = params.id!
  await deleteTag(id)
  flash(session, FLASH_NOTICE_KEY, "Tag deleted.")
  return redirectWithSession("/dash/tags", session)
}
