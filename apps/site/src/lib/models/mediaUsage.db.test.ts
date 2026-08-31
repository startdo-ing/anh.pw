import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { loadTestEnv } from "../../test/loadEnv"

// Must load env before @anh-pw/db initializes its postgres client.
loadTestEnv()

const { db } = await import("@anh-pw/db")
const { contentItems, contentMedia, mediaAssets } = await import("@anh-pw/db/schema")
const { eq, like } = await import("drizzle-orm")
const { getMediaUsageMap } = await import("./mediaUsage")
const { listMediaAssetsPage } = await import("../media/storage")

const PREFIX = `e2e-media-unit-${Date.now()}`

describe("getMediaUsageMap + listMediaAssetsPage (db)", () => {
  let coverAssetId = ""
  let galleryAssetId = ""
  let embeddedAssetId = ""
  let unusedAssetId = ""
  let contentId = ""

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL required for media usage integration tests")
    }

    const [cover] = await db
      .insert(mediaAssets)
      .values({
        filename: `${PREFIX}-cover.png`,
        mime: "image/png",
        size: 100,
        storagePath: `media/${PREFIX}-cover.png`,
        cdnUrl: `https://assets.anh.pw/media/${PREFIX}-cover.png`,
      })
      .returning()

    const [gallery] = await db
      .insert(mediaAssets)
      .values({
        filename: `${PREFIX}-gallery.png`,
        mime: "image/png",
        size: 200,
        storagePath: `media/${PREFIX}-gallery.png`,
        cdnUrl: `https://assets.anh.pw/media/${PREFIX}-gallery.png`,
      })
      .returning()

    const [embedded] = await db
      .insert(mediaAssets)
      .values({
        filename: `${PREFIX}-embedded.png`,
        mime: "image/png",
        size: 300,
        storagePath: `media/${PREFIX}-embedded.png`,
        cdnUrl: `https://assets.anh.pw/media/${PREFIX}-embedded.png`,
      })
      .returning()

    const [unused] = await db
      .insert(mediaAssets)
      .values({
        filename: `${PREFIX}-unused.png`,
        mime: "image/png",
        size: 50,
        storagePath: `media/${PREFIX}-unused.png`,
        cdnUrl: `https://assets.anh.pw/media/${PREFIX}-unused.png`,
      })
      .returning()

    if (!cover || !gallery || !embedded || !unused) {
      throw new Error("Failed to insert test media assets")
    }

    coverAssetId = cover.id
    galleryAssetId = gallery.id
    embeddedAssetId = embedded.id
    unusedAssetId = unused.id

    const [content] = await db
      .insert(contentItems)
      .values({
        type: "post",
        slug: `${PREFIX}-post`,
        title: `${PREFIX} Post`,
        body: `Intro\n\n![alt](${embedded.cdnUrl})\n`,
        status: "draft",
        coverMediaAssetId: cover.id,
      })
      .returning()

    if (!content) {
      throw new Error("Failed to insert test content item")
    }

    contentId = content.id
    await db.insert(contentMedia).values({
      contentItemId: contentId,
      mediaAssetId: galleryAssetId,
      displayOrder: 0,
    })
  })

  afterAll(async () => {
    if (!contentId) return
    await db.delete(contentItems).where(eq(contentItems.id, contentId))
    await db.delete(mediaAssets).where(like(mediaAssets.filename, `${PREFIX}%`))
  })

  test("reports cover, gallery, and embedded usage", async () => {
    const map = await getMediaUsageMap([
      coverAssetId,
      galleryAssetId,
      embeddedAssetId,
      unusedAssetId,
    ])

    expect(map[coverAssetId]?.[0]).toMatchObject({
      contentId,
      role: "cover",
      title: `${PREFIX} Post`,
    })
    expect(map[galleryAssetId]?.[0]).toMatchObject({
      contentId,
      role: "gallery",
    })
    expect(map[embeddedAssetId]?.[0]).toMatchObject({
      contentId,
      role: "embedded",
    })
    expect(map[unusedAssetId] ?? []).toEqual([])
  })

  test("search filter finds by filename", async () => {
    const { assets } = await listMediaAssetsPage({ q: `${PREFIX}-unused`, limit: 10 })
    expect(assets.map((a) => a.id)).toContain(unusedAssetId)
    expect(assets.every((a) => a.filename.includes(PREFIX))).toBe(true)
  })

  test("usage=unused excludes referenced assets", async () => {
    const { assets } = await listMediaAssetsPage({
      q: PREFIX,
      usage: "unused",
      limit: 20,
    })
    const ids = assets.map((a) => a.id)
    expect(ids).toContain(unusedAssetId)
    expect(ids).not.toContain(coverAssetId)
    expect(ids).not.toContain(galleryAssetId)
    expect(ids).not.toContain(embeddedAssetId)
  })

  test("usage=used includes cover/gallery/embedded", async () => {
    const { assets } = await listMediaAssetsPage({
      q: PREFIX,
      usage: "used",
      limit: 20,
    })
    const ids = new Set(assets.map((a) => a.id))
    expect(ids.has(coverAssetId)).toBe(true)
    expect(ids.has(galleryAssetId)).toBe(true)
    expect(ids.has(embeddedAssetId)).toBe(true)
    expect(ids.has(unusedAssetId)).toBe(false)
  })

  test("kind=image returns only image/*", async () => {
    const { assets } = await listMediaAssetsPage({ q: PREFIX, kind: "image", limit: 20 })
    expect(assets.length).toBeGreaterThan(0)
    expect(assets.every((a) => a.mime.startsWith("image/"))).toBe(true)
  })

  test("empty asset id list returns empty map", async () => {
    expect(await getMediaUsageMap([])).toEqual({})
  })
})
