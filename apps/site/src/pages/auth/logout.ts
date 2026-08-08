import type { APIRoute } from "astro"
import { getKeycloakLogoutUrl } from "../../lib/auth/config"
import { KEYCLOAK_SESSION_KEY, READER_AUTH_KEY, type SessionState } from "../../lib/auth/constants"
import { adminLoginUrl } from "../../lib/auth/returnTo"
import { buildSetCookie, readSession, redirectWithSession } from "../../lib/auth/session"

function handleLogout(request: Request): Response {
  const session = readSession(request)
  const kcSession = session[KEYCLOAK_SESSION_KEY]
  const idToken = kcSession?.idToken
  const readerAuth = session[READER_AUTH_KEY]

  // Clear admin session; preserve reader identity for public-site commenting
  const cleared: SessionState = readerAuth ? { [READER_AUTH_KEY]: readerAuth } : {}
  const keycloakLogoutUrl = getKeycloakLogoutUrl(idToken)

  if (keycloakLogoutUrl === "/") {
    return redirectWithSession(adminLoginUrl(), cleared)
  }

  // Replace the dash page immediately, then continue to Keycloak. A bare 302 to an
  // external IdP after POST can clear the cookie but leave PWA / mobile browsers on
  // /dash with no visible navigation.
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Signing out…</title>
  <meta http-equiv="refresh" content="0;url=${encodeURI(keycloakLogoutUrl)}" />
  <script>location.replace(${JSON.stringify(keycloakLogoutUrl)})</script>
</head>
<body><p>Signing out…</p></body>
</html>`

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Set-Cookie": buildSetCookie(cleared),
    },
  })
}

export const GET: APIRoute = async ({ request }) => handleLogout(request)

export const POST: APIRoute = async ({ request }) => handleLogout(request)
