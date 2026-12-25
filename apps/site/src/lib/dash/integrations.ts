/**
 * Which integrations are wired up, judged from environment variables and settings.
 *
 * SECURITY: this module only ever reports "configured / not configured" plus fixed,
 * hand-written copy. It must never return, log or interpolate the value of a variable.
 */

export type IntegrationKey =
  | "auth"
  | "ai"
  | "storage"
  | "tracking"
  | "reporting"
  | "readerAuth"
  | "telegram"
  | "posse"
  | "agentToken"

/** `core` breaks the console when missing, `recommended` is surfaced on the overview. */
export type IntegrationLevel = "core" | "recommended" | "optional"

export interface IntegrationStatus {
  key: IntegrationKey
  label: string
  configured: boolean
  level: IntegrationLevel
  /** One short, value-free sentence about the current state. */
  summary: string
  /** Where the owner fixes or reviews it, when the console has a page for it. */
  href?: string
}

export type EnvSource = Record<string, string | undefined>

export interface IntegrationFacts {
  /** A Google Analytics measurement ID is saved in site settings. */
  trackingIdSaved: boolean
  /** Google Analytics Data API credentials can be found (env or key file). */
  reportingCredentialsFound: boolean
}

function has(env: EnvSource, name: string): boolean {
  return Boolean(env[name]?.trim())
}

function hasAll(env: EnvSource, names: readonly string[]): boolean {
  return names.every((name) => has(env, name))
}

function hasAny(env: EnvSource, names: readonly string[]): boolean {
  return names.some((name) => has(env, name))
}

export const STORAGE_ENV_KEYS = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
  "CDN_BASE_URL",
] as const

export const AI_KEY_ENV_KEYS = ["AI_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY"] as const

const POSSE_CHANNELS: Array<{ name: string; keys: readonly string[] }> = [
  {
    name: "X",
    keys: [
      "POSSE_X_API_KEY",
      "POSSE_X_API_SECRET",
      "POSSE_X_ACCESS_TOKEN",
      "POSSE_X_ACCESS_TOKEN_SECRET",
    ],
  },
  { name: "Facebook", keys: ["POSSE_FACEBOOK_PAGE_ID", "POSSE_FACEBOOK_PAGE_TOKEN"] },
  {
    name: "Zalo",
    keys: [
      "POSSE_ZALO_APP_ID",
      "POSSE_ZALO_APP_SECRET",
      "POSSE_ZALO_ACCESS_TOKEN",
      "POSSE_ZALO_REFRESH_TOKEN",
    ],
  },
  { name: "LinkedIn", keys: ["POSSE_LINKEDIN_ACCESS_TOKEN", "POSSE_LINKEDIN_AUTHOR_URN"] },
]

export function describeIntegrations(env: EnvSource, facts: IntegrationFacts): IntegrationStatus[] {
  const authOk = hasAll(env, [
    "KEYCLOAK_URL",
    "KEYCLOAK_REALM",
    "KEYCLOAK_CLIENT_ID",
    "KEYCLOAK_CLIENT_SECRET",
  ])
  const aiOk = hasAny(env, AI_KEY_ENV_KEYS)
  const storageOk = hasAll(env, STORAGE_ENV_KEYS)
  const readerOk = hasAll(env, ["KEYCLOAK_READER_CLIENT_ID", "KEYCLOAK_READER_CLIENT_SECRET"])
  const telegramOk = hasAll(env, ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"])
  const posseNames = POSSE_CHANNELS.filter((c) => hasAll(env, c.keys)).map((c) => c.name)
  const agentOk = has(env, "MANAGEMENT_API_TOKEN")

  return [
    {
      key: "auth",
      label: "Admin sign-in",
      configured: authOk,
      // Shown in the system card only: whoever reads the console is already signed in.
      level: "optional",
      summary: authOk ? "Keycloak is connected." : "Keycloak variables are missing.",
    },
    {
      key: "ai",
      label: "AI provider",
      configured: aiOk,
      level: "recommended",
      summary: aiOk
        ? "An API key is set on the server."
        : "No API key on the server. Drafting, translation and Ask are off.",
      href: "/dash/prompts",
    },
    {
      key: "storage",
      label: "Media storage",
      configured: storageOk,
      level: "recommended",
      summary: storageOk
        ? "Cloudflare R2 is connected."
        : "Cloudflare R2 variables are missing. Uploads will fail.",
      href: "/dash/media",
    },
    {
      key: "tracking",
      label: "Visitor tracking",
      configured: facts.trackingIdSaved,
      level: "recommended",
      summary: facts.trackingIdSaved
        ? "A Google Analytics tag is installed on public pages."
        : "No Google Analytics tag is installed.",
      href: "/dash/settings",
    },
    {
      key: "reporting",
      label: "Analytics reports",
      configured: facts.reportingCredentialsFound,
      level: "optional",
      summary: facts.reportingCredentialsFound
        ? "Google Analytics Data API credentials were found."
        : "No Google Analytics Data API credentials. The overview cannot show page views.",
    },
    {
      key: "readerAuth",
      label: "Reader sign-in",
      configured: readerOk,
      level: "optional",
      summary: readerOk
        ? "Readers can sign in to comment."
        : "Reader client is not set. Visitors cannot sign in to comment.",
    },
    {
      key: "telegram",
      label: "Telegram alerts",
      configured: telegramOk,
      level: "optional",
      summary: telegramOk
        ? "New comments are sent to Telegram for one-tap moderation."
        : "Bot is not set. Comment alerts and reminders are off.",
    },
    {
      key: "posse",
      label: "Cross-posting",
      configured: posseNames.length > 0,
      level: "optional",
      summary:
        posseNames.length > 0
          ? `${posseNames.join(", ")} connected.`
          : "No channel connected. Publishing stays on this site.",
    },
    {
      key: "agentToken",
      label: "Server agent token",
      configured: agentOk,
      level: "optional",
      summary: agentOk
        ? "An environment token is set for the agent API."
        : "Not set. Agents can still use tokens created in the console.",
      href: "/dash/tokens",
    },
  ]
}
