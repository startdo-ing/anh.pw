import type { APIRoute } from "astro"
import { getKeycloakLogoutUrl } from "../../lib/auth/config"
import { KEYCLOAK_SESSION_KEY } from "../../lib/auth/constants"
import { readSession, redirectWithSession } from "../../lib/auth/session"

export const POST: APIRoute = async ({ request }) => {
  const session = readSession(request)
  const kcSession = session[KEYCLOAK_SESSION_KEY]
  const idToken = kcSession?.idToken

  // Clear session
  const cleared = {}
  const logoutUrl = getKeycloakLogoutUrl(idToken)

  return redirectWithSession(logoutUrl, cleared)
}
