import { getKeycloakLogoutUrl } from "./config"
import { KEYCLOAK_SESSION_KEY, type SessionState } from "./constants"
import { clearAdminSession, redirectTo } from "./session"

/**
 * End the local admin session and send the browser to Keycloak RP-initiated logout.
 *
 * Chromium applies `form-action` to HTTP redirects that follow a form POST. A 303
 * to the IdP is therefore blocked when CSP is `form-action 'self'`. Same-origin
 * targets still use a normal redirect; external IdP URLs use a tiny HTML page
 * with client-side navigation instead.
 */
export function adminLogoutResponse(session: SessionState): Response {
  const idToken = session[KEYCLOAK_SESSION_KEY]?.idToken
  clearAdminSession(session)

  const keycloakUrl = getKeycloakLogoutUrl(idToken)
  const location = keycloakUrl === "/" ? "/auth" : keycloakUrl

  if (location.startsWith("/") && !location.startsWith("//")) {
    return redirectTo(location, 303)
  }

  return clientRedirect(location)
}

/** HTML + JS navigation that is not subject to CSP `form-action`. */
function clientRedirect(location: string): Response {
  const href = escapeHtmlAttr(location)
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0;url=${href}">
<title>Signing out</title>
</head>
<body>
<p>Signing out… <a href="${href}">Continue</a></p>
<script>location.replace(${JSON.stringify(location)})</script>
</body>
</html>`

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  })
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}
