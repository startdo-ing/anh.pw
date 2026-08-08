import type { APIRoute } from "astro"
import { getAuthConfig } from "../../lib/auth/config"
import {
  ADMIN_OIDC_CODE_VERIFIER_KEY,
  ADMIN_OIDC_RETURN_TO_KEY,
  ADMIN_OIDC_STATE_KEY,
  FLASH_ERROR_KEY,
  FLASH_NOTICE_KEY,
  KEYCLOAK_SESSION_KEY,
  SESSION_AUTH_KEY,
} from "../../lib/auth/constants"
import { exchangeCodeForProfile } from "../../lib/auth/keycloak"
import { formatAuthError, missingConfigurationMessage } from "../../lib/auth/messages"
import { flash, readSession, redirectWithSession } from "../../lib/auth/session"
import { countLocalUsers, upsertViewerFromKeycloak } from "../../lib/models/user"

export const GET: APIRoute = async ({ request, url }) => {
  const session = readSession(request)
  const authConfig = getAuthConfig()

  if (authConfig == null) {
    flash(session, FLASH_ERROR_KEY, missingConfigurationMessage())
    return redirectWithSession("/auth", session)
  }

  const state = url.searchParams.get("state")
  const code = url.searchParams.get("code")
  const expectedState = session[ADMIN_OIDC_STATE_KEY]
  const codeVerifier = session[ADMIN_OIDC_CODE_VERIFIER_KEY]
  const returnTo = session[ADMIN_OIDC_RETURN_TO_KEY]

  if (!state || !code || !expectedState || state !== expectedState || !codeVerifier) {
    flash(session, FLASH_ERROR_KEY, "Invalid or expired login state. Please try again.")
    session[ADMIN_OIDC_STATE_KEY] = undefined
    session[ADMIN_OIDC_CODE_VERIFIER_KEY] = undefined
    session[ADMIN_OIDC_RETURN_TO_KEY] = undefined
    return redirectWithSession("/auth", session)
  }

  try {
    const { idToken, profile } = await exchangeCodeForProfile(code, codeVerifier)
    if (profile.email == null) {
      flash(session, FLASH_ERROR_KEY, "Keycloak did not provide an email address for this account.")
      session[ADMIN_OIDC_STATE_KEY] = undefined
      session[ADMIN_OIDC_CODE_VERIFIER_KEY] = undefined
      session[ADMIN_OIDC_RETURN_TO_KEY] = undefined
      return redirectWithSession("/auth", session)
    }

    const normalizedEmail = profile.email.toLowerCase()

    if ((await countLocalUsers()) === 0) {
      session.pendingBootstrap = {
        subject: profile.sub,
        email: normalizedEmail,
        displayName: profile.name ?? profile.preferred_username ?? null,
        returnTo: returnTo ?? undefined,
      }
      flash(session, FLASH_NOTICE_KEY, "Complete setup to create the first local admin account.")
      session[KEYCLOAK_SESSION_KEY] = idToken ? { idToken } : undefined
      session[SESSION_AUTH_KEY] = undefined
      session[ADMIN_OIDC_STATE_KEY] = undefined
      session[ADMIN_OIDC_CODE_VERIFIER_KEY] = undefined
      session[ADMIN_OIDC_RETURN_TO_KEY] = undefined
      return redirectWithSession("/setup/first-admin", session)
    }

    const viewer = await upsertViewerFromKeycloak({
      subject: profile.sub,
      email: normalizedEmail,
      displayName: profile.name ?? profile.preferred_username ?? null,
    })

    if (!viewer.isActive) {
      flash(session, FLASH_ERROR_KEY, "This account exists locally but is marked inactive.")
      session[ADMIN_OIDC_STATE_KEY] = undefined
      session[ADMIN_OIDC_CODE_VERIFIER_KEY] = undefined
      session[ADMIN_OIDC_RETURN_TO_KEY] = undefined
      return redirectWithSession("/auth", session)
    }

    session[SESSION_AUTH_KEY] = { userId: viewer.id }
    session.pendingBootstrap = undefined
    session[KEYCLOAK_SESSION_KEY] = idToken ? { idToken } : undefined
    session[ADMIN_OIDC_STATE_KEY] = undefined
    session[ADMIN_OIDC_CODE_VERIFIER_KEY] = undefined
    session[ADMIN_OIDC_RETURN_TO_KEY] = undefined

    return redirectWithSession(returnTo ?? "/dash", session)
  } catch (error) {
    flash(session, FLASH_ERROR_KEY, formatAuthError(error))
    session[ADMIN_OIDC_STATE_KEY] = undefined
    session[ADMIN_OIDC_CODE_VERIFIER_KEY] = undefined
    session[ADMIN_OIDC_RETURN_TO_KEY] = undefined
    return redirectWithSession("/auth", session)
  }
}
