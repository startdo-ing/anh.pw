import { db } from "@anh-pw/db"
import { users } from "@anh-pw/db/schema"
import { eq } from "drizzle-orm"
import type { Viewer } from "../auth/permissions"

export async function findViewerById(id: string): Promise<Viewer | null> {
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1)
  const user = rows[0]
  if (!user) return null
  return {
    id: user.id,
    keycloakSub: user.keycloakSub,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    isActive: user.isActive,
  }
}

export async function findUserByKeycloakSub(sub: string): Promise<Viewer | null> {
  const rows = await db.select().from(users).where(eq(users.keycloakSub, sub)).limit(1)
  const user = rows[0]
  if (!user) return null
  return {
    id: user.id,
    keycloakSub: user.keycloakSub,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    isActive: user.isActive,
  }
}

export async function countLocalUsers(): Promise<number> {
  const rows = await db.select({ id: users.id }).from(users)
  return rows.length
}

export async function upsertViewerFromKeycloak(data: {
  subject: string
  email: string
  displayName: string | null
}): Promise<Viewer> {
  const rows = await db
    .insert(users)
    .values({
      keycloakSub: data.subject,
      email: data.email,
      displayName: data.displayName,
      role: "admin",
      isActive: true,
    })
    .onConflictDoUpdate({
      target: users.keycloakSub,
      set: {
        email: data.email,
        displayName: data.displayName,
        updatedAt: new Date(),
      },
    })
    .returning()

  const user = rows[0]
  if (!user) throw new Error("Failed to save your account. Please try again.")
  return {
    id: user.id,
    keycloakSub: user.keycloakSub,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    isActive: user.isActive,
  }
}

export async function createFirstAdminFromKeycloak(data: {
  subject: string
  email: string
  displayName: string | null
}): Promise<Viewer | null> {
  const existing = await countLocalUsers()
  if (existing > 0) return null

  const rows = await db
    .insert(users)
    .values({
      keycloakSub: data.subject,
      email: data.email,
      displayName: data.displayName,
      role: "admin",
      isActive: true,
    })
    .returning()

  const user = rows[0]
  if (!user) return null
  return {
    id: user.id,
    keycloakSub: user.keycloakSub,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    isActive: user.isActive,
  }
}
