import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { db } from "@anh-pw/db"
import { users } from "@anh-pw/db/schema"
import { eq, inArray } from "drizzle-orm"
import {
  countLocalUsers,
  createFirstAdminFromKeycloak,
  findUserByKeycloakSub,
  signInExistingViewerFromKeycloak,
} from "./user"

const RUN = `user-test-${Date.now()}`
const OWNER_SUB = `${RUN}-owner`
const STRANGER_SUB = `${RUN}-stranger`
const OWNER_EMAIL = `${RUN}-owner@example.test`

describe("admin sign-in never provisions accounts (db)", () => {
  beforeAll(async () => {
    await db.insert(users).values({
      keycloakSub: OWNER_SUB,
      email: OWNER_EMAIL,
      displayName: "Owner",
      role: "admin",
      isActive: true,
    })
  })

  afterAll(async () => {
    await db.delete(users).where(inArray(users.keycloakSub, [OWNER_SUB, STRANGER_SUB]))
  })

  test("an unknown Keycloak subject is rejected and no row is created", async () => {
    const before = await countLocalUsers()
    const viewer = await signInExistingViewerFromKeycloak({
      subject: STRANGER_SUB,
      email: `${RUN}-stranger@example.test`,
      displayName: "Signed in through social login",
    })

    expect(viewer).toBeNull()
    expect(await findUserByKeycloakSub(STRANGER_SUB)).toBeNull()
    expect(await countLocalUsers()).toBe(before)
  })

  test("a stranger reusing the owner's email is still rejected and changes nothing", async () => {
    const viewer = await signInExistingViewerFromKeycloak({
      subject: STRANGER_SUB,
      email: OWNER_EMAIL,
      displayName: "Impostor",
    })

    expect(viewer).toBeNull()
    const owner = await findUserByKeycloakSub(OWNER_SUB)
    expect(owner?.displayName).toBe("Owner")
  })

  test("the existing admin signs in and gets profile changes", async () => {
    const viewer = await signInExistingViewerFromKeycloak({
      subject: OWNER_SUB,
      email: OWNER_EMAIL,
      displayName: "Owner Renamed",
    })

    expect(viewer?.keycloakSub).toBe(OWNER_SUB)
    expect(viewer?.role).toBe("admin")
    expect(viewer?.displayName).toBe("Owner Renamed")
  })

  test("a profile refresh that collides on email does not block or alter the sign-in", async () => {
    const otherSub = `${RUN}-other`
    const otherEmail = `${RUN}-other@example.test`
    await db.insert(users).values({
      keycloakSub: otherSub,
      email: otherEmail,
      displayName: "Other",
      role: "admin",
      isActive: true,
    })
    const warn = console.warn
    console.warn = () => {}
    try {
      const viewer = await signInExistingViewerFromKeycloak({
        subject: OWNER_SUB,
        email: otherEmail,
        displayName: "Owner Renamed",
      })
      expect(viewer?.keycloakSub).toBe(OWNER_SUB)
      expect(viewer?.email).toBe(OWNER_EMAIL)
    } finally {
      console.warn = warn
      await db.delete(users).where(eq(users.keycloakSub, otherSub))
    }
  })

  test("inactive users are returned as inactive so the caller can refuse them", async () => {
    await db.update(users).set({ isActive: false }).where(eq(users.keycloakSub, OWNER_SUB))
    try {
      const viewer = await signInExistingViewerFromKeycloak({
        subject: OWNER_SUB,
        email: OWNER_EMAIL,
        displayName: "Owner Renamed",
      })
      expect(viewer?.isActive).toBe(false)
    } finally {
      await db.update(users).set({ isActive: true }).where(eq(users.keycloakSub, OWNER_SUB))
    }
  })

  test("first-admin bootstrap refuses once any user exists", async () => {
    const created = await createFirstAdminFromKeycloak({
      subject: STRANGER_SUB,
      email: `${RUN}-stranger@example.test`,
      displayName: "Late claimant",
    })
    expect(created).toBeNull()
    expect(await findUserByKeycloakSub(STRANGER_SUB)).toBeNull()
  })
})
