export interface AuthDiagnostics {
  appUrl: URL | null
  clientId: string | null
  configured: boolean
  errors: string[]
  issuer: string | null
  logoutRedirectUrl: string | null
}

export interface AuthConfig {
  authEndpoint: string
  clientId: string
  clientSecret: string
  issuer: string
  redirectUri: string
  tokenEndpoint: string
  userinfoEndpoint: string
}

let _authDiagnostics: AuthDiagnostics | null = null

export function getAuthDiagnostics(): Readonly<AuthDiagnostics> {
  if (!_authDiagnostics) {
    _authDiagnostics = buildAuthDiagnostics()
  }
  return _authDiagnostics
}

export function getAuthConfig(): AuthConfig | null {
  const diag = getAuthDiagnostics()
  const clientSecret = process.env.KEYCLOAK_CLIENT_SECRET?.trim()
  if (
    !diag.configured ||
    diag.issuer == null ||
    diag.clientId == null ||
    diag.appUrl == null ||
    !clientSecret
  ) {
    return null
  }

  const issuer = ensureTrailingSlash(diag.issuer)
  const redirectUri = new URL("/auth/callback", diag.appUrl).toString()

  return {
    authEndpoint: new URL("protocol/openid-connect/auth", issuer).toString(),
    clientId: diag.clientId,
    clientSecret,
    issuer: diag.issuer,
    redirectUri,
    tokenEndpoint: new URL("protocol/openid-connect/token", issuer).toString(),
    userinfoEndpoint: new URL("protocol/openid-connect/userinfo", issuer).toString(),
  }
}

export function getReaderAuthConfig(): AuthConfig | null {
  const diag = getAuthDiagnostics()
  if (diag.appUrl == null || diag.issuer == null) return null

  const readerClientId = process.env.KEYCLOAK_READER_CLIENT_ID?.trim()
  const readerClientSecret = process.env.KEYCLOAK_READER_CLIENT_SECRET?.trim()
  if (!readerClientId || !readerClientSecret) return null

  const issuer = ensureTrailingSlash(diag.issuer)
  const redirectUri = new URL("/auth/reader-callback", diag.appUrl).toString()

  return {
    authEndpoint: new URL("protocol/openid-connect/auth", issuer).toString(),
    clientId: readerClientId,
    clientSecret: readerClientSecret,
    issuer: diag.issuer,
    redirectUri,
    tokenEndpoint: new URL("protocol/openid-connect/token", issuer).toString(),
    userinfoEndpoint: new URL("protocol/openid-connect/userinfo", issuer).toString(),
  }
}

export function getKeycloakLogoutUrl(idTokenHint?: string) {
  const diag = getAuthDiagnostics()
  if (diag.issuer == null || diag.logoutRedirectUrl == null) return "/"

  const logoutUrl = new URL("protocol/openid-connect/logout", ensureTrailingSlash(diag.issuer))
  logoutUrl.searchParams.set("post_logout_redirect_uri", diag.logoutRedirectUrl)
  if (diag.clientId != null) logoutUrl.searchParams.set("client_id", diag.clientId)
  if (idTokenHint) logoutUrl.searchParams.set("id_token_hint", idTokenHint)
  return logoutUrl.toString()
}

function buildAuthDiagnostics(): AuthDiagnostics {
  const errors: string[] = []
  const appUrl = parseUrl(process.env.APP_URL?.trim(), "APP_URL", errors)
  const keycloakUrl = parseUrl(process.env.KEYCLOAK_URL?.trim(), "KEYCLOAK_URL", errors)
  const realm = requiredEnv("KEYCLOAK_REALM", errors)
  const clientId = requiredEnv("KEYCLOAK_CLIENT_ID", errors)
  const clientSecret = requiredEnv("KEYCLOAK_CLIENT_SECRET", errors)
  const rawSessionSecret = process.env.SESSION_SECRET?.trim()

  if (!rawSessionSecret || rawSessionSecret.length < 32) {
    errors.push("SESSION_SECRET must be at least 32 characters")
  }

  const issuer =
    keycloakUrl && realm
      ? new URL(`realms/${realm}`, ensureTrailingSlash(keycloakUrl.toString())).toString()
      : null
  const logoutRedirectUrl = appUrl ? new URL("/auth/login", appUrl).toString() : null

  return {
    appUrl,
    clientId,
    configured: errors.length === 0 && clientSecret != null,
    errors,
    issuer,
    logoutRedirectUrl,
  }
}

function ensureTrailingSlash(value: string) {
  return value.endsWith("/") ? value : `${value}/`
}

function parseUrl(value: string | undefined, name: string, errors: string[]) {
  if (!value) {
    errors.push(`${name} is missing`)
    return null
  }
  try {
    return new URL(value)
  } catch {
    errors.push(`${name} must be a valid absolute URL`)
    return null
  }
}

function requiredEnv(name: string, errors: string[]) {
  const value = process.env[name]?.trim()
  if (!value) {
    errors.push(`${name} is missing`)
    return null
  }
  return value
}
