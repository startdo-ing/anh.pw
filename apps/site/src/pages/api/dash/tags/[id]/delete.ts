import type { APIRoute } from "astro"
import { FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../../lib/auth/session"
import { deleteTag } from "../../../../../lib/models/tags"

export const POST: APIRoute = async ({ locals, request, params }) => {
  const session = locals.session
  const id = params.id ?? ""
  await deleteTag(id)
  flash(session, FLASH_NOTICE_KEY, "Tag deleted.")
  return redirectTo("/dash/tags")
}
