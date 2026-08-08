import type { APIRoute } from "astro"
import { getKeycloakLogoutUrl } from "../../lib/auth/config"
import { KEYCLOAK_SESSION_KEY, READER_AUTH_KEY, type SessionState } from "../../lib/auth/constants"
import { readSession, redirectWithSession } from "../../lib/auth/session"

export const POST: APIRoute = async ({ request }) => {
  const session = readSession(request)
  const kcSession = session[KEYCLOAK_SESSION_KEY]
  const idToken = kcSession?.idToken
  const readerAuth = session[READER_AUTH_KEY]

  // Clear admin session; preserve reader identity for public-site commenting
  const cleared: SessionState = readerAuth ? { [READER_AUTH_KEY]: readerAuth } : {}
  const keycloakLogoutUrl = getKeycloakLogoutUrl(idToken)
  const logoutUrl = keycloakLogoutUrl === "/" ? "/auth" : keycloakLogoutUrl

  return redirectWithSession(logoutUrl, cleared, 303)
}
