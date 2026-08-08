/**
 * Social login providers brokered through Keycloak Identity Providers.
 *
 * The `alias` must match the Identity Provider alias configured in Keycloak
 * Admin Console (Identity Providers → alias column). Keycloak uses this value
 * for the `kc_idp_hint` query parameter.
 *
 * Override enabled providers via SOCIAL_LOGIN_PROVIDERS env var (comma-separated aliases).
 * Example: SOCIAL_LOGIN_PROVIDERS=google,github
 */

export interface SocialProvider {
  alias: string
  label: string
}

const ALL_PROVIDERS: SocialProvider[] = [
  { alias: "google", label: "Google" },
  { alias: "github", label: "GitHub" },
  { alias: "facebook", label: "Facebook" },
  { alias: "twitter", label: "X" },
  { alias: "microsoft", label: "Microsoft" },
  { alias: "apple", label: "Apple" },
]

export function getSocialProviders(): SocialProvider[] {
  const configured = process.env.SOCIAL_LOGIN_PROVIDERS?.trim()
  if (!configured) {
    return ALL_PROVIDERS.filter((p) => ["google", "github", "facebook"].includes(p.alias))
  }

  const enabled = new Set(
    configured
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  )

  return ALL_PROVIDERS.filter((p) => enabled.has(p.alias))
}
