import type { APIRoute } from "astro"
import { clearReaderSession, redirectTo } from "../../lib/auth/session"

export const GET: APIRoute = async ({ locals }) => {
  clearReaderSession(locals.session)
  return redirectTo("/")
}
