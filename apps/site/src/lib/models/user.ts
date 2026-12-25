import { db } from "@anh-pw/db"
import { users } from "@anh-pw/db/schema"
import { count, eq, sql } from "drizzle-orm"
import type { Viewer } from "../auth/permissions"

type UserRow = typeof users.$inferSelect

/** Arbitrary constant key for the first-admin advisory lock (transaction-scoped). */
const FIRST_ADMIN_LOCK_KEY = 7_203_519

function toViewer(user: UserRow): Viewer {
  return {
    id: user.id,
    keycloakSub: user.keycloakSub,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    isActive: user.isActive,
  }
}

export async function findViewerById(id: string): Promise<Viewer | null> {
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1)
  const user = rows[0]
  return user ? toViewer(user) : null
}

export async function findUserByKeycloakSub(sub: string): Promise<Viewer | null> {
  const rows = await db.select().from(users).where(eq(users.keycloakSub, sub)).limit(1)
  const user = rows[0]
  return user ? toViewer(user) : null
}

export async function countLocalUsers(): Promise<number> {
  const rows = await db.select({ total: count() }).from(users)
  return Number(rows[0]?.total ?? 0)
}

/**
 * Resolve an admin sign-in to an EXISTING local user.
 *
 * Authorization lives in the local `users` table, not in Keycloak: a successful
 * Keycloak login only proves identity. Any account in the realm can complete the
 * admin client's OIDC flow (including accounts created through reader social
 * login), so an unknown subject must never be provisioned here — it is rejected
 * by returning `null`. The only way to create a user is the first-admin bootstrap.
 *
 * Profile fields are refreshed best-effort; a failed refresh (for example an
 * email that now collides with another row) never blocks or alters the sign-in.
 */
export async function signInExistingViewerFromKeycloak(data: {
  subject: string
  email: string
  displayName: string | null
}): Promise<Viewer | null> {
  const existing = await findUserByKeycloakSub(data.subject)
  if (!existing) return null

  if (existing.email === data.email && existing.displayName === data.displayName) {
    return existing
  }

  try {
    const rows = await db
      .update(users)
      .set({ email: data.email, displayName: data.displayName, updatedAt: new Date() })
      .where(eq(users.id, existing.id))
      .returning()
    return rows[0] ? toViewer(rows[0]) : existing
  } catch (err) {
    console.warn("[auth] Could not refresh admin profile from Keycloak:", err)
    return existing
  }
}

/**
 * Create the first (and only auto-provisioned) admin.
 *
 * The emptiness check and the insert run in one transaction behind an advisory
 * lock, so two concurrent bootstrap claims cannot both pass the check.
 */
export async function createFirstAdminFromKeycloak(data: {
  subject: string
  email: string
  displayName: string | null
}): Promise<Viewer | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${FIRST_ADMIN_LOCK_KEY})`)

    const existing = await tx.select({ total: count() }).from(users)
    if (Number(existing[0]?.total ?? 0) > 0) return null

    const rows = await tx
      .insert(users)
      .values({
        keycloakSub: data.subject,
        email: data.email,
        displayName: data.displayName,
        role: "admin",
        isActive: true,
      })
      .returning()

    return rows[0] ? toViewer(rows[0]) : null
  })
}
