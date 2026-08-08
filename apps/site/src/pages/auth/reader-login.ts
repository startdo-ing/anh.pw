import type { APIRoute } from "astro"
import { getReaderAuthConfig } from "../../lib/auth/config"
import {
  FLASH_ERROR_KEY,
  IDP_PARAM,
  READER_OIDC_CODE_VERIFIER_KEY,
  READER_OIDC_RETURN_TO_KEY,
  READER_OIDC_STATE_KEY,
  RETURN_TO_PARAM,
} from "../../lib/auth/constants"
import { generateCodeChallenge, generateCodeVerifier, generateState } from "../../lib/auth/pkce"
import { sanitizeReturnTo } from "../../lib/auth/returnTo"
import { flash, redirectTo } from "../../lib/auth/session"

export const GET: APIRoute = async ({ locals, url }) => {
  const session = locals.session
  const readerConfig = getReaderAuthConfig()

  if (!readerConfig) {
    flash(session, FLASH_ERROR_KEY, "Reader login is not configured.")
    return redirectTo(sanitizeReturnTo(url.searchParams.get(RETURN_TO_PARAM)))
  }

  if (session.readerAuth) {
    return redirectTo(sanitizeReturnTo(url.searchParams.get(RETURN_TO_PARAM)))
  }

  const returnTo = sanitizeReturnTo(url.searchParams.get(RETURN_TO_PARAM))
  const codeVerifier = generateCodeVerifier()
  const codeChallenge = generateCodeChallenge(codeVerifier)
  const state = generateState()

  session[READER_OIDC_STATE_KEY] = state
  session[READER_OIDC_CODE_VERIFIER_KEY] = codeVerifier
  session[READER_OIDC_RETURN_TO_KEY] = returnTo

  const authUrl = new URL(readerConfig.authEndpoint)
  authUrl.searchParams.set("client_id", readerConfig.clientId)
  authUrl.searchParams.set("redirect_uri", readerConfig.redirectUri)
  authUrl.searchParams.set("response_type", "code")
  authUrl.searchParams.set("scope", "openid profile email")
  authUrl.searchParams.set("state", state)
  authUrl.searchParams.set("code_challenge", codeChallenge)
  authUrl.searchParams.set("code_challenge_method", "S256")

  const idpHint = url.searchParams.get(IDP_PARAM)?.trim()
  if (idpHint) {
    authUrl.searchParams.set("kc_idp_hint", idpHint)
  }

  return redirectTo(authUrl.toString())
}
