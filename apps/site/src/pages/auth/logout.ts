import type { APIRoute } from "astro"
import { adminLogoutResponse } from "../../lib/auth/logout"

export const POST: APIRoute = async ({ locals }) => adminLogoutResponse(locals.session)
