import type { APIRoute } from "astro"
import { READER_AUTH_KEY } from "../../lib/auth/constants"
import { readSession, redirectWithSession } from "../../lib/auth/session"

export const GET: APIRoute = async ({ request }) => {
  const session = readSession(request)

  session[READER_AUTH_KEY] = undefined

  return redirectWithSession("/", session)
}
