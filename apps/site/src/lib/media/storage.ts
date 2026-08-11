import { db } from "@anh-pw/db"
import { mediaAssets } from "@anh-pw/db/schema"
import { AwsClient } from "aws4fetch"
import { desc, eq } from "drizzle-orm"
import { previewUrl, processImageUpload } from "./thumbnails"

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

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
