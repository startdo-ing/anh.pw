import { db } from "@anh-pw/db"
import {
  contentItems,
  contentMedia,
  mediaAssets,
  mediaTagAssignments,
  mediaTags,
  memos,
} from "@anh-pw/db/schema"
import { AwsClient } from "aws4fetch"
import { and, desc, eq, exists, ilike, lt, ne, or, type SQL, sql } from "drizzle-orm"
import { bodyMentionsAsset, getMediaUsageMap } from "../models/mediaUsage"
import { suggestRenamedFilename } from "../notes/attachments"
import { generateAvatarVariant, previewUrl, processImageUpload } from "./thumbnails"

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

function encodeR2Key(key: string) {
  return key
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/")
}

function r2ObjectUrl(config: R2Config, key: string) {
  return `https://${config.accountId}.r2.cloudflarestorage.com/${config.bucket}/${encodeR2Key(key)}`
}

function publicCdnUrl(config: R2Config, key: string) {
  return `${config.cdnBase}/${encodeR2Key(key)}`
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

function avatarObjectKey(assetId: string) {
  return `media/${assetId}-avatar.${THUMB_EXT}`
}

/**
 * Types a browser will execute or render as a document when the CDN URL is opened
 * directly. Uploads keep their type (an SVG must stay `image/svg+xml` to work in
 * `<img>`), but are stored with `Content-Disposition: attachment` so a direct
 * visit downloads the file instead of running script on the assets origin.
 * Remote link previews can deliver such files without the owner choosing them.
 */
const ACTIVE_CONTENT_TYPES = new Set([
  "text/html",
  "application/xhtml+xml",
  "image/svg+xml",
  "text/xml",
  "application/xml",
  "text/javascript",
  "application/javascript",
  "application/x-javascript",
  "application/ecmascript",
  "text/ecmascript",
  "application/x-shockwave-flash",
])

export function isActiveContentType(contentType: string): boolean {
  const base = contentType.split(";")[0]?.trim().toLowerCase() ?? ""
  return ACTIVE_CONTENT_TYPES.has(base)
}

async function putObject(
  config: R2Config,
  key: string,
  body: ArrayBuffer | Uint8Array,
  contentType: string,
) {
  const client = r2Client(config)
  const headers: Record<string, string> = { "Content-Type": contentType }
  if (isActiveContentType(contentType)) headers["Content-Disposition"] = "attachment"
  const response = await client.fetch(r2ObjectUrl(config, key), {
    method: "PUT",
    headers,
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

async function objectExists(config: R2Config, key: string): Promise<boolean> {
  const client = r2Client(config)
  const response = await client.fetch(r2ObjectUrl(config, key), { method: "HEAD" })
  return response.ok
}

async function copyObject(
  config: R2Config,
  sourceKey: string,
  destKey: string,
  contentType: string,
) {
  const client = r2Client(config)
  const copySource = `/${config.bucket}/${encodeR2Key(sourceKey)}`
  const copyRes = await client.fetch(r2ObjectUrl(config, destKey), {
    method: "PUT",
    headers: {
      "x-amz-copy-source": copySource,
    },
  })
  if (copyRes.ok) return

  // Fallback to GET + PUT if CopyObject is rejected by an intermediary
  const getRes = await client.fetch(r2ObjectUrl(config, sourceKey), { method: "GET" })
  if (!getRes.ok) {
    const detail = await getRes.text().catch(() => "")
    throw new Error(
      `R2 copy failed (${copyRes.status} / GET ${getRes.status})${detail ? `: ${detail.slice(0, 200)}` : ""}`,
    )
  }
  const bytes = await getRes.arrayBuffer()
  await putObject(config, destKey, bytes, contentType || "application/octet-stream")
}

function buildMediaStoragePath(assetId: string, filename: string): string {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_") || "file"
  return `media/${assetId}-${safeName}`
}

export async function saveUpload(file: File, options?: { space?: string | null }) {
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
      space: options?.space ?? null,
    })
    .returning()

  return asset
}

/**
 * Upload an original image as a media_asset AND generate a 256x256 WebP avatar variant.
 * Returns both the full-res media_asset row and the compact avatarUrl.
 */
export async function saveUploadWithAvatar(file: File, options?: { space?: string | null }) {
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
  let avatarUrl: string | null = null

  const [processed, avatarVariant] = await Promise.all([
    processImageUpload(buffer, mime),
    generateAvatarVariant(buffer, mime),
  ])

  if (processed) {
    width = processed.width || null
    height = processed.height || null
    if (processed.thumbnail) {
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

  if (avatarVariant) {
    const avatarPath = avatarObjectKey(id)
    await putObject(config, avatarPath, new Uint8Array(avatarVariant.buffer), avatarVariant.mime)
    avatarUrl = publicCdnUrl(config, avatarPath)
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
      space: options?.space ?? null,
    })
    .returning()

  if (!asset) throw new Error("Failed to save uploaded media asset.")
  return {
    asset,
    avatarUrl: avatarUrl ?? asset.thumbnailUrl ?? asset.cdnUrl,
  }
}

/** Generate (or reuse) the 256x256 WebP avatar variant for an existing media_asset. */
export async function ensureAvatarForExistingAsset(asset: MediaAssetRow): Promise<string> {
  if (!isR2ObjectKey(asset.storagePath)) {
    return asset.thumbnailUrl || asset.cdnUrl
  }
  const config = getR2Config()
  const avatarPath = avatarObjectKey(asset.id)
  if (await objectExists(config, avatarPath)) {
    return publicCdnUrl(config, avatarPath)
  }
  const client = r2Client(config)
  const res = await client.fetch(r2ObjectUrl(config, asset.storagePath), { method: "GET" })
  if (!res.ok) {
    return asset.thumbnailUrl || asset.cdnUrl
  }
  const buffer = Buffer.from(await res.arrayBuffer())
  const avatarVariant = await generateAvatarVariant(buffer, asset.mime)
  if (!avatarVariant) {
    return asset.thumbnailUrl || asset.cdnUrl
  }
  await putObject(config, avatarPath, new Uint8Array(avatarVariant.buffer), avatarVariant.mime)
  return publicCdnUrl(config, avatarPath)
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

export function parseMediaCursor(
  cursor: string | null | undefined,
): { createdAt: Date; id: string } | null {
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

function normalizeKinds(kind: MediaKindFilter | MediaKindOption[] | undefined): MediaKindOption[] {
  if (!kind || kind === "all") return []
  const list = Array.isArray(kind) ? kind : [kind]
  const allowed: MediaKindOption[] = ["image", "video", "pdf"]
  return allowed.filter((k) => list.includes(k))
}

function mimeKindCondition(kind: MediaKindFilter | MediaKindOption[] | undefined): SQL | undefined {
  const kinds = normalizeKinds(kind)
  if (kinds.length === 0 || kinds.length === 3) return undefined
  if (kinds[0]) return mimeConditionForKind(kinds[0])
  return or(...kinds.map(mimeConditionForKind))
}

function usageExistsCondition(): SQL {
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
  const embeddedCond = or(
    sql`position(${mediaAssets.cdnUrl} in ${contentItems.body}) > 0`,
    sql`${contentItems.body} LIKE ('%/media/' || ${mediaAssets.id}::text || '%')`,
  )
  const asEmbedded = exists(db.select({ one: sql`1` }).from(contentItems).where(embeddedCond))
  return or(asCover, asGallery, asEmbedded) ?? sql`false`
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
  if (tagSlugs.length === 1 && tagSlugs[0]) {
    const tagSlug = tagSlugs[0]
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
    const tagMatchCond = or(...tagSlugs.map((slug) => eq(mediaTags.slug, slug)))
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(mediaTagAssignments)
          .innerJoin(mediaTags, eq(mediaTagAssignments.tagId, mediaTags.id))
          .where(and(eq(mediaTagAssignments.mediaAssetId, mediaAssets.id), tagMatchCond)),
      ),
    )
  }

  const cursor = parseMediaCursor(input.cursor)
  if (cursor) {
    const cursorCond = or(
      lt(mediaAssets.createdAt, cursor.createdAt),
      and(eq(mediaAssets.createdAt, cursor.createdAt), lt(mediaAssets.id, cursor.id)),
    )
    if (cursorCond) conditions.push(cursorCond)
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
      const thumbKey = r2KeyFromCdnUrl(config, asset.thumbnailUrl) ?? thumbObjectKey(asset.id)
      await deleteObject(config, thumbKey).catch(() => {})
    }
    // Delete optional 256x256 avatar variant if present.
    await deleteObject(config, avatarObjectKey(asset.id)).catch(() => {})
  }

  await db.delete(mediaAssets).where(eq(mediaAssets.id, id))
  return true
}

export interface ResolvedEditorMediaAsset {
  id: string
  filename: string
  url: string
  thumbnailUrl: string | null
  mime: string
  size: number
  width: number | null
  height: number | null
  isSharedElsewhere: boolean
}

function memoReferencesAsset(
  memo: { content: string; metadata: unknown },
  assetId: string,
  cdnUrl: string,
): boolean {
  if (bodyMentionsAsset(memo.content, assetId, cdnUrl)) return true
  const meta = memo.metadata as { attachments?: unknown } | null
  if (!meta || !Array.isArray(meta.attachments)) return false
  return meta.attachments.some((entry) => {
    if (typeof entry === "string") {
      return entry === cdnUrl || entry.includes(`/media/${assetId}`)
    }
    if (entry && typeof entry === "object") {
      const rec = entry as Record<string, unknown>
      const url =
        (typeof rec.cdnUrl === "string" && rec.cdnUrl) ||
        (typeof rec.url === "string" && rec.url) ||
        ""
      return url === cdnUrl || url.includes(`/media/${assetId}`)
    }
    return false
  })
}

/** Check whether an asset is referenced by any post or any memo other than `excludeMemoId`. */
export async function isMediaAssetUsedElsewhere(
  assetId: string,
  options: { excludeMemoId?: string | null } = {},
): Promise<boolean> {
  const asset = await findMediaAsset(assetId)
  if (!asset) return false

  const [usageMap, memoRows] = await Promise.all([
    getMediaUsageMap([assetId]),
    options.excludeMemoId
      ? db
          .select({ id: memos.id, content: memos.content, metadata: memos.metadata })
          .from(memos)
          .where(ne(memos.id, options.excludeMemoId))
      : db.select({ id: memos.id, content: memos.content, metadata: memos.metadata }).from(memos),
  ])

  if ((usageMap[assetId]?.length ?? 0) > 0) return true
  return memoRows.some((m) => memoReferencesAsset(m, asset.id, asset.cdnUrl))
}

/** Resolve editor URLs to stored mediaAssets records and whether they are shared elsewhere. */
export async function resolveMediaAssetsByUrls(
  urls: string[],
  options: { excludeMemoId?: string | null } = {},
): Promise<Record<string, ResolvedEditorMediaAsset>> {
  const cleanUrls = Array.from(new Set(urls.map((u) => u.trim()).filter(Boolean)))
  if (cleanUrls.length === 0) return {}

  const allAssets = await db.select().from(mediaAssets)
  const assetByUrl = new Map<string, MediaAssetRow>()
  for (const asset of allAssets) {
    if (asset.cdnUrl) assetByUrl.set(asset.cdnUrl, asset)
    if (asset.thumbnailUrl) assetByUrl.set(asset.thumbnailUrl, asset)
  }

  const matchedByInputUrl = new Map<string, MediaAssetRow>()
  const matchedAssetIds = new Set<string>()

  for (const url of cleanUrls) {
    const asset =
      assetByUrl.get(url) ??
      allAssets.find(
        (a) => url.includes(`/media/${a.id}`) || (a.storagePath && url.includes(a.storagePath)),
      ) ??
      null
    if (asset) {
      matchedByInputUrl.set(url, asset)
      matchedAssetIds.add(asset.id)
    }
  }

  if (matchedAssetIds.size === 0) return {}

  const matchedIds = Array.from(matchedAssetIds)
  const [usageMap, memoRows] = await Promise.all([
    getMediaUsageMap(matchedIds),
    options.excludeMemoId
      ? db
          .select({ id: memos.id, content: memos.content, metadata: memos.metadata })
          .from(memos)
          .where(ne(memos.id, options.excludeMemoId))
      : db.select({ id: memos.id, content: memos.content, metadata: memos.metadata }).from(memos),
  ])

  const sharedAssetIds = new Set<string>()
  for (const id of matchedIds) {
    if ((usageMap[id]?.length ?? 0) > 0) {
      sharedAssetIds.add(id)
    }
  }

  for (const asset of matchedByInputUrl.values()) {
    if (sharedAssetIds.has(asset.id)) continue
    if (memoRows.some((m) => memoReferencesAsset(m, asset.id, asset.cdnUrl))) {
      sharedAssetIds.add(asset.id)
    }
  }

  const resolved: Record<string, ResolvedEditorMediaAsset> = {}
  for (const [url, asset] of matchedByInputUrl.entries()) {
    resolved[url] = {
      id: asset.id,
      filename: asset.filename,
      url: asset.cdnUrl,
      thumbnailUrl: asset.thumbnailUrl ?? null,
      mime: asset.mime,
      size: asset.size,
      width: asset.width ?? null,
      height: asset.height ?? null,
      isSharedElsewhere: sharedAssetIds.has(asset.id),
    }
  }
  return resolved
}

export interface StagedRenameResult {
  assetId: string
  oldUrl: string
  newUrl: string
  oldStoragePath: string
  newStoragePath: string
  oldFilename: string
  newFilename: string
}

/** Stage a rename in R2 (copies to the new object key while keeping the old key and DB row intact until save). */
export async function stageRenameMediaAsset(
  id: string,
  rawFilename: string,
): Promise<StagedRenameResult | null> {
  const asset = await findMediaAsset(id)
  if (!asset) return null

  const newFilename = suggestRenamedFilename(asset.filename, rawFilename)
  const newStoragePath = buildMediaStoragePath(asset.id, newFilename)

  if (!isR2ObjectKey(asset.storagePath)) {
    return {
      assetId: asset.id,
      oldUrl: asset.cdnUrl,
      newUrl: asset.cdnUrl,
      oldStoragePath: asset.storagePath,
      newStoragePath: asset.storagePath,
      oldFilename: asset.filename,
      newFilename,
    }
  }

  const config = getR2Config()
  const newUrl = publicCdnUrl(config, newStoragePath)
  if (newStoragePath !== asset.storagePath) {
    await copyObject(config, asset.storagePath, newStoragePath, asset.mime)
  }

  return {
    assetId: asset.id,
    oldUrl: asset.cdnUrl,
    newUrl,
    oldStoragePath: asset.storagePath,
    newStoragePath,
    oldFilename: asset.filename,
    newFilename,
  }
}

/** Abort a previously staged R2 rename copy if the user cancels without saving. */
export async function abortStagedRename(id: string, stagedStoragePath: string): Promise<boolean> {
  const asset = await findMediaAsset(id)
  if (!asset) return false
  if (
    !stagedStoragePath ||
    !isR2ObjectKey(stagedStoragePath) ||
    stagedStoragePath === asset.storagePath ||
    !stagedStoragePath.startsWith(`media/${asset.id}-`)
  ) {
    return false
  }
  const config = getR2Config()
  await deleteObject(config, stagedStoragePath)
  return true
}

/** Commit an asset rename: ensure R2 object at new key, update DB & saved references, and delete the old R2 key. */
export async function commitRenameMediaAsset(
  id: string,
  rawFilename: string,
): Promise<{
  asset: MediaAssetRow
  oldUrl: string
  newUrl: string
} | null> {
  const asset = await findMediaAsset(id)
  if (!asset) return null

  const newFilename = suggestRenamedFilename(asset.filename, rawFilename)
  const oldUrl = asset.cdnUrl
  const oldStoragePath = asset.storagePath

  if (!isR2ObjectKey(oldStoragePath)) {
    const [updated] = await db
      .update(mediaAssets)
      .set({ filename: newFilename })
      .where(eq(mediaAssets.id, id))
      .returning()
    return updated ? { asset: updated, oldUrl, newUrl: updated.cdnUrl } : null
  }

  const config = getR2Config()
  const newStoragePath = buildMediaStoragePath(asset.id, newFilename)
  const newUrl = publicCdnUrl(config, newStoragePath)

  if (newStoragePath !== oldStoragePath) {
    const alreadyStaged = await objectExists(config, newStoragePath)
    if (!alreadyStaged) {
      await copyObject(config, oldStoragePath, newStoragePath, asset.mime)
    }
  }

  const [updated] = await db
    .update(mediaAssets)
    .set({
      filename: newFilename,
      storagePath: newStoragePath,
      cdnUrl: newUrl,
    })
    .where(eq(mediaAssets.id, id))
    .returning()

  if (!updated) return null

  // Keep any saved memos or content items pointing at the old CDN URL working
  if (oldUrl !== newUrl) {
    const [memoRows, contentRows] = await Promise.all([
      db.select({ id: memos.id, content: memos.content, metadata: memos.metadata }).from(memos),
      db
        .select({ id: contentItems.id, body: contentItems.body })
        .from(contentItems)
        .where(sql`position(${oldUrl} in ${contentItems.body}) > 0`),
    ])

    for (const memo of memoRows) {
      const hasInContent = memo.content.includes(oldUrl)
      const meta = memo.metadata as Record<string, unknown> | null
      const attachments = Array.isArray(meta?.attachments) ? meta.attachments : null
      const hasInMeta = Boolean(
        attachments?.some((entry) => {
          if (typeof entry === "string") return entry === oldUrl
          if (entry && typeof entry === "object") {
            const rec = entry as Record<string, unknown>
            return rec.cdnUrl === oldUrl || rec.url === oldUrl
          }
          return false
        }),
      )

      if (!hasInContent && !hasInMeta) continue

      const nextContent = hasInContent ? memo.content.split(oldUrl).join(newUrl) : memo.content
      let nextMetadata = memo.metadata
      if (hasInMeta && meta && attachments) {
        const nextAttachments = attachments.map((entry) => {
          if (typeof entry === "string") return entry === oldUrl ? newUrl : entry
          if (entry && typeof entry === "object") {
            const rec = entry as Record<string, unknown>
            if (rec.cdnUrl === oldUrl || rec.url === oldUrl) {
              return {
                ...rec,
                ...(rec.cdnUrl === oldUrl ? { cdnUrl: newUrl } : {}),
                ...(rec.url === oldUrl ? { url: newUrl } : {}),
                filename: newFilename,
              }
            }
          }
          return entry
        })
        nextMetadata = { ...meta, attachments: nextAttachments } as typeof memo.metadata
      }

      await db
        .update(memos)
        .set({ content: nextContent, metadata: nextMetadata })
        .where(eq(memos.id, memo.id))
    }

    for (const item of contentRows) {
      await db
        .update(contentItems)
        .set({ body: item.body.split(oldUrl).join(newUrl) })
        .where(eq(contentItems.id, item.id))
    }
  }

  if (newStoragePath !== oldStoragePath) {
    await deleteObject(config, oldStoragePath).catch(() => {})
  }

  return { asset: updated, oldUrl, newUrl }
}

export { previewUrl }
