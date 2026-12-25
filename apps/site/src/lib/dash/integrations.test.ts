import { describe, expect, it } from "bun:test"
import { describeIntegrations, STORAGE_ENV_KEYS } from "./integrations"

const NO_FACTS = { trackingIdSaved: false, reportingCredentialsFound: false }
const byKey = (list: ReturnType<typeof describeIntegrations>) =>
  Object.fromEntries(list.map((item) => [item.key, item]))

describe("describeIntegrations", () => {
  it("reports everything as not configured for an empty environment", () => {
    const list = describeIntegrations({}, NO_FACTS)
    expect(list.every((item) => !item.configured)).toBe(true)
    expect(list.map((item) => item.key)).toEqual([
      "auth",
      "ai",
      "storage",
      "tracking",
      "reporting",
      "readerAuth",
      "telegram",
      "posse",
      "agentToken",
    ])
  })

  it("treats blank values as missing and needs every storage variable", () => {
    const partial = Object.fromEntries(STORAGE_ENV_KEYS.slice(1).map((key) => [key, "x"]))
    expect(
      byKey(describeIntegrations({ ...partial, AI_API_KEY: "   " }, NO_FACTS)).storage?.configured,
    ).toBe(false)
    expect(
      byKey(describeIntegrations({ ...partial, AI_API_KEY: "   " }, NO_FACTS)).ai?.configured,
    ).toBe(false)
    const full = Object.fromEntries(STORAGE_ENV_KEYS.map((key) => [key, "x"]))
    expect(byKey(describeIntegrations(full, NO_FACTS)).storage?.configured).toBe(true)
  })

  it("accepts any of the AI key variables", () => {
    for (const name of ["AI_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY"]) {
      expect(byKey(describeIntegrations({ [name]: "k" }, NO_FACTS)).ai?.configured).toBe(true)
    }
  })

  it("names connected cross-posting channels and uses the settings facts", () => {
    const list = byKey(
      describeIntegrations(
        {
          POSSE_FACEBOOK_PAGE_ID: "1",
          POSSE_FACEBOOK_PAGE_TOKEN: "t",
          POSSE_X_API_KEY: "only-one",
        },
        { trackingIdSaved: true, reportingCredentialsFound: true },
      ),
    )
    expect(list.posse?.configured).toBe(true)
    expect(list.posse?.summary).toBe("Facebook connected.")
    expect(list.tracking?.configured).toBe(true)
    expect(list.reporting?.configured).toBe(true)
  })

  it("never leaks a variable's value", () => {
    const secrets: Record<string, string> = {}
    const names = [
      "KEYCLOAK_URL",
      "KEYCLOAK_REALM",
      "KEYCLOAK_CLIENT_ID",
      "KEYCLOAK_CLIENT_SECRET",
      "KEYCLOAK_READER_CLIENT_ID",
      "KEYCLOAK_READER_CLIENT_SECRET",
      "AI_API_KEY",
      "OPENAI_API_KEY",
      "GEMINI_API_KEY",
      ...STORAGE_ENV_KEYS,
      "TELEGRAM_BOT_TOKEN",
      "TELEGRAM_CHAT_ID",
      "MANAGEMENT_API_TOKEN",
      "POSSE_X_API_KEY",
      "POSSE_X_API_SECRET",
      "POSSE_X_ACCESS_TOKEN",
      "POSSE_X_ACCESS_TOKEN_SECRET",
      "POSSE_FACEBOOK_PAGE_ID",
      "POSSE_FACEBOOK_PAGE_TOKEN",
      "POSSE_ZALO_APP_ID",
      "POSSE_ZALO_APP_SECRET",
      "POSSE_ZALO_ACCESS_TOKEN",
      "POSSE_ZALO_REFRESH_TOKEN",
      "POSSE_LINKEDIN_ACCESS_TOKEN",
      "POSSE_LINKEDIN_AUTHOR_URN",
      "DATABASE_URL",
      "SESSION_SECRET",
    ]
    names.forEach((name, index) => {
      secrets[name] = `s3cr3t-value-${index}-zz`
    })
    const serialized = JSON.stringify(
      describeIntegrations(secrets, { trackingIdSaved: true, reportingCredentialsFound: true }),
    )
    expect(serialized).not.toContain("s3cr3t-value")
    expect(
      describeIntegrations(secrets, NO_FACTS)
        .filter((i) => i.key !== "tracking" && i.key !== "reporting")
        .every((i) => i.configured),
    ).toBe(true)
  })
})
