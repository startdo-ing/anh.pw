import { db } from "@anh-pw/db"
import { contentItems, contentMedia, mediaAssets, mediaTagAssignments, mediaTags } from "@anh-pw/db/schema"
import { AwsClient } from "aws4fetch"
import { and, desc, eq, exists, ilike, lt, or, sql, type SQL } from "drizzle-orm"
import { previewUrl, processImageUpload } from "./thumbnails"

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
export const MEDIA_PAGE_SIZE = 48

export type MediaKindOption = "image" | "video" | "pdf"
export type MediaKindFilter = "all" | MediaKindOption
export type MediaUsageFilter = "all" | "used" | "unused"

export type ListMediaAssetsPageInput = {
  q?: string
  /** Single kind, `all`, or multiple kinds (OR). Empty / all options = no kind filter. */
  kind?: MediaKindFilter | MediaKindOption[]
  usage?: MediaUsageFilter
  /** Filter by one or more media tag slugs (OR). */
  tag?: string | string[]
  limit?: number
  /** Cursor: ISO createdAt + id from the last item of the previous page */
  cursor?: string | null
}

export type MediaAssetRow = typeof mediaAssets.$inferSelect

export type ListMediaAssetsPageResult = {
  assets: MediaAssetRow[]
  nextCursor: string | null
}

type R2Config = {
  accountId: string
  accessKeyId: string
  secretAccessKey: string
  bucket: string
  cdnBase: string
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(
      `Media uploads require Cloudflare R2. Missing ${name}. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, and CDN_BASE_URL.`,
    )
  }
  return value
}

function getR2Config(): R2Config {
  return {
    accountId: requireEnv("R2_ACCOUNT_ID"),
    accessKeyId: requireEnv("R2_ACCESS_KEY_ID"),
    secretAccessKey: requireEnv("R2_SECRET_ACCESS_KEY"),
    bucket: requireEnv("R2_BUCKET_NAME"),
    cdnBase: requireEnv("CDN_BASE_URL").replace(/\/$/, ""),
  }
}

function r2Client(config: R2Config) {
  return new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: "auto",
  })
}

function r2ObjectUrl(config: R2Config, key: string) {
  const encodedKey = key
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/")
  return `https://${config.accountId}.r2.cloudflarestorage.com/${config.bucket}/${encodedKey}`
}

function publicCdnUrl(config: R2Config, key: string) {
  const encodedKey = key
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/")
  return `${config.cdnBase}/${encodedKey}`
}

/** Skip R2 ops for legacy rows that stored a local filesystem path. */
function isR2ObjectKey(storagePath: string) {
  return Boolean(storagePath) && !storagePath.startsWith("/") && !storagePath.includes("\\")
}

/** Map a public CDN URL back to the R2 object key (URL-decoded path). */
function r2KeyFromCdnUrl(config: R2Config, cdnUrl: string): string | null {
  const base = `${config.cdnBase}/`
  if (!cdnUrl.startsWith(base)) return null
  const encodedPath = cdnUrl.slice(base.length)
  try {
    return encodedPath
      .split("/")
      .map((part) => decodeURIComponent(part))
      .join("/")
  } catch {
    return null
  }
}

/** Thumbnail objects in R2 always use this extension (see processImageUpload). */
const THUMB_EXT = "webp"

function thumbObjectKey(assetId: string) {
  return `media/${assetId}-thumb.${THUMB_EXT}`
}

async function putObject(
  config: R2Config,
  key: string,
  body: ArrayBuffer | Uint8Array,
  contentType: string,
) {
  const client = r2Client(config)
  const response = await client.fetch(r2ObjectUrl(config, key), {
    method: "PUT",
    headers: {
      "Content-Type": contentType,
    },
    body: body as BodyInit,
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => "")
    throw new Error(
      `R2 upload failed (${response.status})${detail ? `: ${detail.slice(0, 200)}` : ""}`,
    )
  }
}

async function deleteObject(config: R2Config, key: string) {
  const client = r2Client(config)
  const response = await client.fetch(r2ObjectUrl(config, key), { method: "DELETE" })
  // 404 = already gone
  if (!response.ok && response.status !== 404) {
    const detail = await response.text().catch(() => "")
    throw new Error(
      `R2 delete failed (${response.status})${detail ? `: ${detail.slice(0, 200)}` : ""}`,
    )
  }
}

export async function saveUpload(file: File) {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("File exceeds 10 MB limit.")
  }

  const config = getR2Config()
  const id = crypto.randomUUID()
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_")
  const storagePath = `media/${id}-${safeName}`
  const mime = file.type || "application/octet-stream"
  const arrayBuffer = await file.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)

  await putObject(config, storagePath, arrayBuffer, mime)

  let width: number | null = null
  let height: number | null = null
  let thumbnailUrl: string | null = null

  const processed = await processImageUpload(buffer, mime)
  if (processed) {
    width = processed.width || null
    height = processed.height || null
    if (processed.thumbnail) {
      // Always WebP in R2 — keep key in sync with deleteMediaAsset.
      const thumbPath = thumbObjectKey(id)
      await putObject(
        config,
        thumbPath,
        new Uint8Array(processed.thumbnail.buffer),
        processed.thumbnail.mime,
      )
      thumbnailUrl = publicCdnUrl(config, thumbPath)
    }
  }

  const [asset] = await db
    .insert(mediaAssets)
    .values({
      id,
      filename: file.name,
      mime,
      size: file.size,
      storagePath,
      cdnUrl: publicCdnUrl(config, storagePath),
      thumbnailUrl,
      width,
      height,
    })
    .returning()

  return asset
}

export async function findMediaAsset(id: string) {
  return db.query.mediaAssets.findFirst({ where: eq(mediaAssets.id, id) })
}

export async function listMediaAssets() {
  return db.select().from(mediaAssets).orderBy(desc(mediaAssets.createdAt))
}

function encodeMediaCursor(createdAt: Date, id: string): string {
  return `${createdAt.toISOString()}_${id}`
}

export function parseMediaCursor(cursor: string | null | undefined): { createdAt: Date; id: string } | null {
  if (!cursor) return null
  const sep = cursor.lastIndexOf("_")
  if (sep <= 0) return null
  const iso = cursor.slice(0, sep)
  const id = cursor.slice(sep + 1)
  const createdAt = new Date(iso)
  if (!id || Number.isNaN(createdAt.getTime())) return null
  return { createdAt, id }
}

function mimeConditionForKind(kind: MediaKindOption): SQL {
  if (kind === "image") return sql`${mediaAssets.mime} LIKE 'image/%'`
  if (kind === "video") return sql`${mediaAssets.mime} LIKE 'video/%'`
  return eq(mediaAssets.mime, "application/pdf")
}

function normalizeKinds(
  kind: MediaKindFilter | MediaKindOption[] | undefined,
): MediaKindOption[] {
  if (!kind || kind === "all") return []
  const list = Array.isArray(kind) ? kind : [kind]
  const allowed: MediaKindOption[] = ["image", "video", "pdf"]
  return allowed.filter((k) => list.includes(k))
}

function mimeKindCondition(
  kind: MediaKindFilter | MediaKindOption[] | undefined,
): SQL | undefined {
  const kinds = normalizeKinds(kind)
  if (kinds.length === 0 || kinds.length === 3) return undefined
  if (kinds.length === 1) return mimeConditionForKind(kinds[0]!)
  return or(...kinds.map(mimeConditionForKind))
}

function usageExistsCondition() {
  const asCover = exists(
    db
      .select({ one: sql`1` })
      .from(contentItems)
      .where(eq(contentItems.coverMediaAssetId, mediaAssets.id)),
  )
  const asGallery = exists(
    db
      .select({ one: sql`1` })
      .from(contentMedia)
      .where(eq(contentMedia.mediaAssetId, mediaAssets.id)),
  )
  const asEmbedded = exists(
    db
      .select({ one: sql`1` })
      .from(contentItems)
      .where(
        or(
          sql`position(${mediaAssets.cdnUrl} in ${contentItems.body}) > 0`,
          sql`${contentItems.body} LIKE ('%/media/' || ${mediaAssets.id}::text || '%')`,
        )!,
      ),
  )
  return or(asCover, asGallery, asEmbedded)!
}

export async function listMediaAssetsPage(
  input: ListMediaAssetsPageInput = {},
): Promise<ListMediaAssetsPageResult> {
  const limit = Math.min(Math.max(input.limit ?? MEDIA_PAGE_SIZE, 1), 100)
  const conditions: SQL[] = []

  const q = input.q?.trim()
  if (q) conditions.push(ilike(mediaAssets.filename, `%${q}%`))

  const kindCond = mimeKindCondition(input.kind)
  if (kindCond) conditions.push(kindCond)

  const usage = input.usage ?? "all"
  if (usage === "used") conditions.push(usageExistsCondition())
  if (usage === "unused") conditions.push(sql`NOT (${usageExistsCondition()})`)

  const tagSlugs = (Array.isArray(input.tag) ? input.tag : input.tag ? [input.tag] : [])
    .map((s) => s.trim())
    .filter(Boolean)
  if (tagSlugs.length === 1) {
    const tagSlug = tagSlugs[0]!
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(mediaTagAssignments)
          .innerJoin(mediaTags, eq(mediaTagAssignments.tagId, mediaTags.id))
          .where(
            and(eq(mediaTagAssignments.mediaAssetId, mediaAssets.id), eq(mediaTags.slug, tagSlug)),
          ),
      ),
    )
  } else if (tagSlugs.length > 1) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(mediaTagAssignments)
          .innerJoin(mediaTags, eq(mediaTagAssignments.tagId, mediaTags.id))
          .where(
            and(
              eq(mediaTagAssignments.mediaAssetId, mediaAssets.id),
              or(...tagSlugs.map((slug) => eq(mediaTags.slug, slug)))!,
            ),
          ),
      ),
    )
  }

  const cursor = parseMediaCursor(input.cursor)
  if (cursor) {
    conditions.push(
      or(
        lt(mediaAssets.createdAt, cursor.createdAt),
        and(eq(mediaAssets.createdAt, cursor.createdAt), lt(mediaAssets.id, cursor.id)),
      )!,
    )
  }

  const rows = await db
    .select()
    .from(mediaAssets)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(mediaAssets.createdAt), desc(mediaAssets.id))
    .limit(limit + 1)

  const hasMore = rows.length > limit
  const assets = hasMore ? rows.slice(0, limit) : rows
  const last = assets[assets.length - 1]
  const nextCursor = hasMore && last ? encodeMediaCursor(last.createdAt, last.id) : null

  return { assets, nextCursor }
}

export async function deleteMediaAsset(id: string) {
  const asset = await findMediaAsset(id)
  if (!asset) return false

  if (isR2ObjectKey(asset.storagePath)) {
    const config = getR2Config()
    await deleteObject(config, asset.storagePath)

    // Delete the companion thumbnail object from R2 (not local disk).
    if (asset.thumbnailUrl) {
      const thumbKey =
        r2KeyFromCdnUrl(config, asset.thumbnailUrl) ?? thumbObjectKey(asset.id)
      await deleteObject(config, thumbKey).catch(() => {})
    }
  }

  await db.delete(mediaAssets).where(eq(mediaAssets.id, id))
  return true
}

export { previewUrl }
