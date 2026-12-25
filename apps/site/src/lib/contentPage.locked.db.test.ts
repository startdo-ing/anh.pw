import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { db } from "@anh-pw/db"
import { contentItems } from "@anh-pw/db/schema"
import type { AstroCookies } from "astro"
import { eq } from "drizzle-orm"
import { createUnlockToken, getUnlockCookieName, hashPostPassword } from "./auth/postPassword"
import { loadContentPageData } from "./contentPage"

const SLUG = `locked-leak-test-${Date.now()}`
const BODY = "BODY-SECRET-4f1c This paragraph must stay behind the password."
const SUMMARY = "SUMMARY-SECRET-9a2e"
const SEO = "SEO-SECRET-77b0"
const LINK = "https://secret.example/LINK-SECRET-c3d4"
let contentId = ""

function cookieJar(initial: Record<string, string> = {}): AstroCookies {
  const jar = new Map(Object.entries(initial))
  return {
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    has: (name: string) => jar.has(name),
    delete: (name: string) => void jar.delete(name),
  } as unknown as AstroCookies
}

function load(options: { cookies?: AstroCookies; isAdmin?: boolean; search?: string } = {}) {
  const url = new URL(`https://anh.pw/posts/${SLUG}${options.search ?? ""}`)
  return loadContentPageData({
    slug: SLUG,
    request: new Request(url),
    cookies: options.cookies ?? cookieJar(),
    url,
    locale: "en",
    isAdmin: options.isAdmin ?? false,
    routePrefix: "/posts",
  })
}

describe("protected content never leaves the server while locked (db)", () => {
  beforeAll(async () => {
    const [row] = await db
      .insert(contentItems)
      .values({
        type: "link",
        slug: SLUG,
        title: "Locked title",
        summary: SUMMARY,
        body: BODY,
        seoDescription: SEO,
        externalUrl: LINK,
        status: "protected",
        passwordHash: await hashPostPassword("open sesame"),
        publishedAt: new Date(),
      })
      .returning({ id: contentItems.id })
    contentId = row?.id ?? ""
  })

  afterAll(async () => {
    await db.delete(contentItems).where(eq(contentItems.slug, SLUG))
  })

  test("a locked page result contains no body, summary, SEO text or link", async () => {
    const result = await load()
    expect(result.kind).toBe("ready")
    if (result.kind !== "ready") return
    expect(result.isProtected).toBe(true)
    expect(result.isUnlocked).toBe(false)

    // Everything the page can serialise into HTML: props, meta tags, JSON-LD.
    const everything = JSON.stringify(result)
    for (const secret of ["BODY-SECRET", "SUMMARY-SECRET", "SEO-SECRET", "LINK-SECRET"]) {
      expect(everything.includes(secret)).toBe(false)
    }
    // The gate still shows the title.
    expect(result.activeTitle).toBe("Locked title")
    expect(result.description).toBeTruthy()
  })

  test("a different language parameter does not change that", async () => {
    const result = await load({ search: "?lang=vi" })
    expect(JSON.stringify(result).includes("SECRET")).toBe(false)
  })

  test("the right unlock cookie reveals the content", async () => {
    const cookies = cookieJar({ [getUnlockCookieName(contentId)]: createUnlockToken(contentId) })
    const result = await load({ cookies })
    expect(result.kind).toBe("ready")
    if (result.kind !== "ready") return
    expect(result.isUnlocked).toBe(true)
    expect(result.activeContent.rawBody).toBe(BODY)
    expect(result.activeContent.bodyHtml).toContain("BODY-SECRET")
    expect(result.item.externalUrl).toBe(LINK)
  })

  test("an unlock cookie for another item does not", async () => {
    const other = "00000000-0000-4000-8000-000000000000"
    const cookies = cookieJar({ [getUnlockCookieName(contentId)]: createUnlockToken(other) })
    const result = await load({ cookies })
    expect(JSON.stringify(result).includes("SECRET")).toBe(false)
  })

  test("the signed-in owner sees it without a password", async () => {
    const result = await load({ isAdmin: true })
    expect(result.kind).toBe("ready")
    if (result.kind !== "ready") return
    expect(result.activeContent.rawBody).toBe(BODY)
  })
})
