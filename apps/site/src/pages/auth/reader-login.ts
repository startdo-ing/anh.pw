import type { APIRoute } from "astro"
import { getReaderAuthConfig } from "../../lib/auth/config"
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
  const readerConfig = getReaderAuthConfig()

  if (!readerConfig) {
    flash(session, FLASH_ERROR_KEY, "Reader login is not configured.")
    return redirectWithSession(sanitizeReturnTo(url.searchParams.get(RETURN_TO_PARAM)), session)
  }

  // Already has reader auth — just redirect back
  if (session.readerAuth) {
    return redirectWithSession(sanitizeReturnTo(url.searchParams.get(RETURN_TO_PARAM)), session)
  }

  const returnTo = sanitizeReturnTo(url.searchParams.get(RETURN_TO_PARAM))

  const codeVerifier = generateCodeVerifier()
  const codeChallenge = generateCodeChallenge(codeVerifier)
  const state = generateState()

  // Store PKCE + returnTo in session (temporary)
  // Use the same session keys as admin flow; only one OIDC flow can be in-flight at a time
  session[OIDC_STATE_KEY] = state
  session[OIDC_CODE_VERIFIER_KEY] = codeVerifier
  session[OIDC_RETURN_TO_KEY] = returnTo

  const authUrl = new URL(readerConfig.authEndpoint)
  authUrl.searchParams.set("client_id", readerConfig.clientId)
  authUrl.searchParams.set("redirect_uri", readerConfig.redirectUri)
  authUrl.searchParams.set("response_type", "code")
  authUrl.searchParams.set("scope", "openid profile email")
  authUrl.searchParams.set("state", state)
  authUrl.searchParams.set("code_challenge", codeChallenge)
  authUrl.searchParams.set("code_challenge_method", "S256")

  return redirectWithSession(authUrl.toString(), session)
}
