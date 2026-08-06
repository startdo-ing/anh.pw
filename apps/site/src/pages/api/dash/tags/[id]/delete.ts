import type { APIRoute } from "astro"
import { FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, readSession, redirectWithSession } from "../../../../../lib/auth/session"
import { deleteTag } from "../../../../../lib/models/tags"

export const POST: APIRoute = async ({ request, params }) => {
  const session = readSession(request)
  const id = params.id ?? ""
  await deleteTag(id)
  flash(session, FLASH_NOTICE_KEY, "Tag deleted.")
  return redirectWithSession("/dash/tags", session)
}
