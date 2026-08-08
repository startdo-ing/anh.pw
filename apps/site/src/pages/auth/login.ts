import type { APIRoute } from "astro"
import { getAuthConfig } from "../../lib/auth/config"
import {
  FLASH_ERROR_KEY,
  OIDC_CODE_VERIFIER_KEY,
  OIDC_RETURN_TO_KEY,
  OIDC_STATE_KEY,
  RETURN_TO_PARAM,
} from "../../lib/auth/constants"
import { generateCodeChallenge, generateCodeVerifier, generateState } from "../../lib/auth/pkce"
import { sanitizeReturnTo } from "../../lib/auth/returnTo"
import { flash, readSession, redirectWithSession } from "../../lib/auth/session"

export const GET: APIRoute = async ({ request, url }) => {
  const session = readSession(request)
  const authConfig = getAuthConfig()

  if (!authConfig) {
    flash(session, FLASH_ERROR_KEY, "Keycloak is not configured.")
    return redirectWithSession("/auth", session)
  }

  // If already authenticated, skip login
  if (session.auth) {
    const returnTo = sanitizeReturnTo(url.searchParams.get(RETURN_TO_PARAM), "/dash")
    return redirectWithSession(returnTo, session)
  }

  const returnTo = sanitizeReturnTo(url.searchParams.get(RETURN_TO_PARAM), "/dash")

  // Generate PKCE + state
  const codeVerifier = generateCodeVerifier()
  const codeChallenge = generateCodeChallenge(codeVerifier)
  const state = generateState()

  // Store in session (temporary — cleared after callback)
  session[OIDC_STATE_KEY] = state
  session[OIDC_CODE_VERIFIER_KEY] = codeVerifier
  session[OIDC_RETURN_TO_KEY] = returnTo

  // Build Keycloak auth URL
  const authUrl = new URL(authConfig.authEndpoint)
  authUrl.searchParams.set("client_id", authConfig.clientId)
  authUrl.searchParams.set("redirect_uri", authConfig.redirectUri)
  authUrl.searchParams.set("response_type", "code")
  authUrl.searchParams.set("scope", "openid profile email")
  authUrl.searchParams.set("state", state)
  authUrl.searchParams.set("code_challenge", codeChallenge)
  authUrl.searchParams.set("code_challenge_method", "S256")

  return redirectWithSession(authUrl.toString(), session)
}
