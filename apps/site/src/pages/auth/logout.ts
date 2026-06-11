import type { APIRoute } from "astro"

import { getKeycloakLogoutUrl } from "../../lib/auth/config"
import { readSession, setSessionCookie } from "../../lib/auth/session"

export const POST: APIRoute = async ({ request }) => {
  const session = readSession(request)
  const idToken = session.keycloak?.idToken
  const logoutUrl = getKeycloakLogoutUrl(idToken)

  return new Response(null, {
    status: 302,
    headers: {
      Location: logoutUrl,
      "Set-Cookie": setSessionCookie({}),
    },
  })
}
