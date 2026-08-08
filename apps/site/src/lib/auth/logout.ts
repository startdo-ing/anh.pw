import { getKeycloakLogoutUrl } from "./config"
import { KEYCLOAK_SESSION_KEY, type SessionState } from "./constants"
import { clearAdminSession, redirectTo } from "./session"

/** End the local admin session and redirect to Keycloak RP-initiated logout. */
export function adminLogoutResponse(session: SessionState): Response {
  const idToken = session[KEYCLOAK_SESSION_KEY]?.idToken
  clearAdminSession(session)

  const keycloakUrl = getKeycloakLogoutUrl(idToken)
  const location = keycloakUrl === "/" ? "/auth" : keycloakUrl
  return redirectTo(location, 303)
}
