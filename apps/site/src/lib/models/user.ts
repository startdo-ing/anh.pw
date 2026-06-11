import { getDatabase } from "@anh-pw/db"
import { users } from "@anh-pw/db/schema"
import { count, eq } from "drizzle-orm"

const { db } = getDatabase()

export interface Viewer {
  id: string
  keycloakSub: string
  email: string
  displayName: string | null
  role: "admin"
  isActive: boolean
}

export interface KeycloakProfileInput {
  subject: string
  email: string
  displayName: string | null
}

export async function countLocalUsers() {
  const [{ total }] = await db.select({ total: count() }).from(users)
  return Number(total ?? 0)
}

export async function findViewerById(id: string): Promise<Viewer | null> {
  const user = await db.query.users.findFirst({
    where: eq(users.id, id),
  })
  return user ? toViewer(user) : null
}

export async function upsertViewerFromKeycloak(profile: KeycloakProfileInput): Promise<Viewer> {
  const existingBySubject = await db.query.users.findFirst({
    where: eq(users.keycloakSub, profile.subject),
  })
  const existingByEmail = await db.query.users.findFirst({
    where: eq(users.email, profile.email),
  })

  if (
    existingByEmail &&
    (existingBySubject == null || existingByEmail.id !== existingBySubject.id)
  ) {
    throw new Error("This Keycloak email address is already linked to a different local user.")
  }

  const updatedAt = new Date()

  if (existingBySubject) {
    await db
      .update(users)
      .set({
        email: profile.email,
        displayName: profile.displayName,
        updatedAt,
      })
      .where(eq(users.id, existingBySubject.id))

    return {
      ...toViewer(existingBySubject),
      email: profile.email,
      displayName: profile.displayName,
    }
  }

  const viewer = buildViewer(profile)
  await db.insert(users).values({
    id: viewer.id,
    keycloakSub: viewer.keycloakSub,
    email: viewer.email,
    displayName: viewer.displayName,
    role: viewer.role,
    isActive: viewer.isActive,
    createdAt: updatedAt,
    updatedAt,
  })

  return viewer
}

export async function createFirstAdminFromKeycloak(
  profile: KeycloakProfileInput,
): Promise<Viewer | null> {
  if ((await countLocalUsers()) > 0) {
    return null
  }

  const viewer = buildViewer(profile)
  const now = new Date()

  await db.insert(users).values({
    id: viewer.id,
    keycloakSub: viewer.keycloakSub,
    email: viewer.email,
    displayName: viewer.displayName,
    role: viewer.role,
    isActive: viewer.isActive,
    createdAt: now,
    updatedAt: now,
  })

  return viewer
}

function buildViewer(profile: KeycloakProfileInput): Viewer {
  return {
    id: crypto.randomUUID(),
    keycloakSub: profile.subject,
    email: profile.email,
    displayName: profile.displayName,
    role: "admin",
    isActive: true,
  }
}

function toViewer(user: typeof users.$inferSelect): Viewer {
  return {
    id: user.id,
    keycloakSub: user.keycloakSub,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    isActive: user.isActive,
  }
}
