import type { APIRoute } from "astro"
import { FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, readSession, redirectWithSession } from "../../../../../lib/auth/session"
import { deleteReservedPath } from "../../../../../lib/models/slug"

export const POST: APIRoute = async ({ request, params }) => {
  const session = readSession(request)
  const id = params.id ?? ""

  await deleteReservedPath(id)
  flash(session, FLASH_NOTICE_KEY, "Reserved path removed.")
  return redirectWithSession("/dash/reserved-paths", session)
}
