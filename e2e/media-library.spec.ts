import { expect, test } from "@playwright/test"
import { like } from "drizzle-orm"
import { db } from "../packages/db/src/client.ts"
import { contentItems, mediaAssets } from "../packages/db/src/schema.ts"
import { ensureE2EAdminSessionCookie } from "./helpers/auth.ts"

const PREFIX = `e2e-ui-media-${Date.now()}`

test.describe("Media library", () => {
  let unusedFilename = ""
  let coverFilename = ""
  let contentId = ""
  let coverId = ""
  let unusedId = ""

  test.beforeAll(async () => {
    const [cover] = await db
      .insert(mediaAssets)
      .values({
        filename: `${PREFIX}-cover.png`,
        mime: "image/png",
        size: 1200,
        storagePath: `media/${PREFIX}-cover.png`,
        cdnUrl: `https://assets.anh.pw/media/${PREFIX}-cover.png`,
        thumbnailUrl: null,
      })
      .returning()

    const [unused] = await db
      .insert(mediaAssets)
      .values({
        filename: `${PREFIX}-orphan.png`,
        mime: "image/png",
        size: 800,
        storagePath: `media/${PREFIX}-orphan.png`,
        cdnUrl: `https://assets.anh.pw/media/${PREFIX}-orphan.png`,
        thumbnailUrl: null,
      })
      .returning()

    if (!cover || !unused || !orphan) {
      throw new Error("Failed to insert test media assets")
    }

    coverFilename = cover.filename
    unusedFilename = unused.filename
    coverId = cover.id
    unusedId = unused.id

    const [content] = await db
      .insert(contentItems)
      .values({
        type: "post",
        slug: `${PREFIX}-post`,
        title: `${PREFIX} Cover Post`,
        body: "body",
        status: "draft",
        coverMediaAssetId: cover.id,
      })
      .returning()

    if (!content) {
      throw new Error("Failed to insert test content item")
    }

    contentId = content.id
  })

  test.afterAll(async () => {
    if (contentId) {
      await db.delete(contentItems).where(like(contentItems.slug, `${PREFIX}%`))
    }
    await db.delete(mediaAssets).where(like(mediaAssets.filename, `${PREFIX}%`))
  })

  test.beforeEach(async ({ context }) => {
    const { cookie } = await ensureE2EAdminSessionCookie()
    await context.addCookies([cookie])
  })

  test("list API returns usage filters for seeded assets", async ({ request }) => {
    const { cookie } = await ensureE2EAdminSessionCookie()
    const unusedRes = await request.get(
      `/api/dash/media/list.json?q=${encodeURIComponent(PREFIX)}&usage=unused`,
      { headers: { Cookie: `${cookie.name}=${cookie.value}` } },
    )
    expect(unusedRes.ok()).toBeTruthy()
    const unusedBody = await unusedRes.json()
    expect(unusedBody.ok).toBe(true)
    const unusedIds = (unusedBody.assets as { id: string }[]).map((a) => a.id)
    expect(unusedIds).toContain(unusedId)
    expect(unusedIds).not.toContain(coverId)

    const usedRes = await request.get(
      `/api/dash/media/list.json?q=${encodeURIComponent(PREFIX)}&usage=used`,
      { headers: { Cookie: `${cookie.name}=${cookie.value}` } },
    )
    expect(usedRes.ok()).toBeTruthy()
    const usedBody = await usedRes.json()
    const usedIds = (usedBody.assets as { id: string }[]).map((a) => a.id)
    expect(usedIds).toContain(coverId)
    expect(usedIds).not.toContain(unusedId)

    expect(usedBody.usage[coverId]?.[0]?.role).toBe("cover")
  })

  test("UI shows usage badges, search, and filters", async ({ page }) => {
    await page.goto("/dash/media")
    const search = page.getByRole("searchbox", { name: /search media/i })
    await expect(search).toBeVisible()

    const searchResponse = page.waitForResponse(
      (res) => res.url().includes("/api/dash/media/list.json") && res.ok(),
      { timeout: 15_000 },
    )
    await search.click()
    await search.pressSequentially(PREFIX, { delay: 15 })
    await searchResponse

    const grid = page.locator(".media-grid")
    await expect(grid.getByText(unusedFilename, { exact: true })).toBeVisible()
    await expect(grid.getByText(coverFilename, { exact: true })).toBeVisible()

    const coverCard = page.locator(".media-card").filter({ hasText: coverFilename })
    await expect(coverCard.getByRole("link", { name: /Cover ·/ })).toBeVisible()
    const unusedCard = page.locator(".media-card").filter({ hasText: unusedFilename })
    await expect(unusedCard.getByText("Unused")).toBeVisible()

    const unusedFilterResponse = page.waitForResponse(
      (res) =>
        res.url().includes("/api/dash/media/list.json") &&
        res.url().includes("usage=unused") &&
        res.ok(),
      { timeout: 15_000 },
    )
    const usageGroup = page.getByRole("group", { name: "Usage" })
    await expect(usageGroup.getByRole("button", { name: "All", exact: true })).toBeVisible()
    // Multi-select: deselect "In use" so only Unused remains.
    await usageGroup.getByRole("button", { name: "In use" }).click()
    await unusedFilterResponse
    await expect(grid.getByText(unusedFilename, { exact: true })).toBeVisible()
    await expect(grid.getByText(coverFilename, { exact: true })).toHaveCount(0)

    const allUsageResponse = page.waitForResponse(
      (res) =>
        res.url().includes("/api/dash/media/list.json") &&
        res.url().includes("usage=all") &&
        res.ok(),
      { timeout: 15_000 },
    )
    await usageGroup.getByRole("button", { name: "All", exact: true }).click()
    await allUsageResponse

    const usedFilterResponse = page.waitForResponse(
      (res) =>
        res.url().includes("/api/dash/media/list.json") &&
        res.url().includes("usage=used") &&
        res.ok(),
      { timeout: 15_000 },
    )
    // Deselect Unused so only In use remains.
    await usageGroup.getByRole("button", { name: "Unused" }).click()
    await usedFilterResponse
    await expect(grid.getByText(coverFilename, { exact: true })).toBeVisible()
    await expect(grid.getByText(unusedFilename, { exact: true })).toHaveCount(0)
  })

  test("select mode and bulk bar appear", async ({ page }) => {
    await page.goto("/dash/media")
    const search = page.getByRole("searchbox", { name: /search media/i })
    const searchResponse = page.waitForResponse(
      (res) => res.url().includes("/api/dash/media/list.json") && res.ok(),
      { timeout: 15_000 },
    )
    await search.click()
    await search.pressSequentially(unusedFilename, { delay: 15 })
    await searchResponse
    await expect(page.getByText(unusedFilename, { exact: true })).toBeVisible()

    await page.getByRole("button", { name: "Select", exact: true }).click()
    const card = page.locator(".media-card").filter({ hasText: unusedFilename })
    await card.locator('input[type="checkbox"]').check()
    await expect(page.getByText(/1 selected/)).toBeVisible()
    await expect(
      page.getByLabel("Bulk selection actions").getByRole("button", { name: "Delete" }),
    ).toBeVisible()
  })
})
