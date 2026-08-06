import type { APIRoute } from "astro"
import { FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, readSession, redirectWithSession } from "../../../../../lib/auth/session"
import { deleteContent } from "../../../../../lib/models/content"

export const POST: APIRoute = async ({ request, params }) => {
  const session = readSession(request)
  const id = params.id ?? ""
  await deleteContent(id)
  flash(session, FLASH_NOTICE_KEY, "Post deleted.")
  return redirectWithSession("/dash/posts", session)
}
