import type { APIRoute } from "astro"
import { FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../../lib/auth/session"
import { deleteReservedPath } from "../../../../../lib/models/slug"

export const POST: APIRoute = async ({ locals, request, params }) => {
  const session = locals.session
  const id = params.id ?? ""

  await deleteReservedPath(id)
  flash(session, FLASH_NOTICE_KEY, "Reserved path removed.")
  return redirectTo("/dash/reserved-paths")
}
