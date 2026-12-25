import type { APIRoute } from "astro"
import { getAuthConfig } from "../../lib/auth/config"
import {
  ADMIN_OIDC_CODE_VERIFIER_KEY,
  ADMIN_OIDC_RETURN_TO_KEY,
  ADMIN_OIDC_STATE_KEY,
  FLASH_ERROR_KEY,
  RETURN_TO_PARAM,
} from "../../lib/auth/constants"
import { generateCodeChallenge, generateCodeVerifier, generateState } from "../../lib/auth/pkce"
import { sanitizeReturnTo } from "../../lib/auth/returnTo"
import { flash, redirectTo } from "../../lib/auth/session"

export const GET: APIRoute = async ({ locals, url }) => {
  const session = locals.session
  const authConfig = getAuthConfig()

  const code = url.searchParams.get("code")
  if (code) {
    const callbackUrl = new URL("/auth/callback", url.origin)
    callbackUrl.search = url.search
    return redirectTo(`${callbackUrl.pathname}${callbackUrl.search}`)
  }

  if (!authConfig) {
    flash(session, FLASH_ERROR_KEY, "Sign-in is not configured.")
    return redirectTo("/auth")
  }

  if (session.auth) {
    const returnTo = sanitizeReturnTo(url.searchParams.get(RETURN_TO_PARAM), "/dash")
    return redirectTo(returnTo)
  }

  const returnTo = sanitizeReturnTo(url.searchParams.get(RETURN_TO_PARAM), "/dash")
  const codeVerifier = generateCodeVerifier()
  const codeChallenge = generateCodeChallenge(codeVerifier)
  const state = generateState()

  session[ADMIN_OIDC_STATE_KEY] = state
  session[ADMIN_OIDC_CODE_VERIFIER_KEY] = codeVerifier
  session[ADMIN_OIDC_RETURN_TO_KEY] = returnTo

  const authUrl = new URL(authConfig.authEndpoint)
  authUrl.searchParams.set("client_id", authConfig.clientId)
  authUrl.searchParams.set("redirect_uri", authConfig.redirectUri)
  authUrl.searchParams.set("response_type", "code")
  authUrl.searchParams.set("scope", "openid profile email")
  authUrl.searchParams.set("state", state)
  authUrl.searchParams.set("code_challenge", codeChallenge)
  authUrl.searchParams.set("code_challenge_method", "S256")
  // Force the Keycloak login form (ignore any existing SSO session) so a different
  // account can be chosen after a rejected sign-in.
  if (url.searchParams.get("switch") === "1") {
    authUrl.searchParams.set("prompt", "login")
  }

  return redirectTo(authUrl.toString())
}
