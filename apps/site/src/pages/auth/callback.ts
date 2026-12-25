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
import { createAdminAuth, flash, redirectTo } from "../../lib/auth/session"
import { countLocalUsers, signInExistingViewerFromKeycloak } from "../../lib/models/user"

export const GET: APIRoute = async ({ locals, url }) => {
  const session = locals.session
  const authConfig = getAuthConfig()

  if (authConfig == null) {
    flash(session, FLASH_ERROR_KEY, missingConfigurationMessage())
    return redirectTo("/auth")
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
    return redirectTo("/auth")
  }

  try {
    const { idToken, profile } = await exchangeCodeForProfile(code, codeVerifier)
    if (profile.email == null) {
      flash(session, FLASH_ERROR_KEY, "Your account did not provide an email address.")
      session[ADMIN_OIDC_STATE_KEY] = undefined
      session[ADMIN_OIDC_CODE_VERIFIER_KEY] = undefined
      session[ADMIN_OIDC_RETURN_TO_KEY] = undefined
      return redirectTo("/auth")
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
      return redirectTo("/setup/first-admin")
    }

    // A valid Keycloak login only proves identity. Admin access is granted solely to
    // subjects that already exist in the local `users` table — never auto-provisioned.
    const viewer = await signInExistingViewerFromKeycloak({
      subject: profile.sub,
      email: normalizedEmail,
      displayName: profile.name ?? profile.preferred_username ?? null,
    })

    if (viewer == null) {
      console.warn("[auth] Rejected admin sign-in for an unknown Keycloak subject.")
      flash(session, FLASH_ERROR_KEY, "This account is not authorised for admin access.")
      session[SESSION_AUTH_KEY] = undefined
      session[KEYCLOAK_SESSION_KEY] = undefined
      session[ADMIN_OIDC_STATE_KEY] = undefined
      session[ADMIN_OIDC_CODE_VERIFIER_KEY] = undefined
      session[ADMIN_OIDC_RETURN_TO_KEY] = undefined
      // `switch=1` makes the sign-in page offer a forced re-authentication, so the
      // owner is not looped back into the same (wrong) Keycloak SSO session.
      return redirectTo("/auth?switch=1")
    }

    if (!viewer.isActive) {
      flash(session, FLASH_ERROR_KEY, "This account exists locally but is marked inactive.")
      session[ADMIN_OIDC_STATE_KEY] = undefined
      session[ADMIN_OIDC_CODE_VERIFIER_KEY] = undefined
      session[ADMIN_OIDC_RETURN_TO_KEY] = undefined
      return redirectTo("/auth")
    }

    session[SESSION_AUTH_KEY] = createAdminAuth(viewer.id)
    session.pendingBootstrap = undefined
    session[KEYCLOAK_SESSION_KEY] = idToken ? { idToken } : undefined
    session[ADMIN_OIDC_STATE_KEY] = undefined
    session[ADMIN_OIDC_CODE_VERIFIER_KEY] = undefined
    session[ADMIN_OIDC_RETURN_TO_KEY] = undefined

    return redirectTo(returnTo ?? "/dash")
  } catch (error) {
    flash(session, FLASH_ERROR_KEY, formatAuthError(error))
    session[ADMIN_OIDC_STATE_KEY] = undefined
    session[ADMIN_OIDC_CODE_VERIFIER_KEY] = undefined
    session[ADMIN_OIDC_RETURN_TO_KEY] = undefined
    return redirectTo("/auth")
  }
}
