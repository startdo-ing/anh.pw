import { eq } from "drizzle-orm"
import { SESSION_AUTH_KEY, SESSION_COOKIE_NAME } from "../../apps/site/src/lib/auth/constants.ts"
import { createAdminAuth, encodeSession } from "../../apps/site/src/lib/auth/session.ts"
import { db } from "../../packages/db/src/client.ts"
import { users } from "../../packages/db/src/schema.ts"

const E2E_SUB = "e2e-media-library-admin"
const E2E_EMAIL = "e2e-media@anh.pw"

/** Ensure a local admin user exists and return a signed dash session cookie. */
export async function ensureE2EAdminSessionCookie(): Promise<{
  userId: string
  cookie: { name: string; value: string; url: string }
}> {
  const existing = await db.select().from(users).where(eq(users.keycloakSub, E2E_SUB)).limit(1)
  let user = existing[0]
  if (!user) {
    const inserted = await db
      .insert(users)
      .values({
        keycloakSub: E2E_SUB,
        email: E2E_EMAIL,
        displayName: "E2E Media Admin",
        role: "admin",
        isActive: true,
      })
      .returning()
    user = inserted[0]
  }
  if (!user) throw new Error("Failed to create e2e admin user")

  const baseURL = process.env.APP_URL?.replace(/\/$/, "") || "http://localhost:3512"
  const value = encodeURIComponent(encodeSession({ [SESSION_AUTH_KEY]: createAdminAuth(user.id) }))

  return {
    userId: user.id,
    cookie: {
      name: SESSION_COOKIE_NAME,
      value,
      url: baseURL,
    },
  }
}
