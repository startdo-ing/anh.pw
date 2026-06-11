import { mkdir } from "node:fs/promises"
import path from "node:path"

import { getDatabase } from "@anh-pw/db"
import { mediaAssets } from "@anh-pw/db/schema"
import { desc, eq } from "drizzle-orm"

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

export function getUploadsDir(): string {
  return process.env.UPLOADS_DIR?.trim() || path.join(process.cwd(), "data", "uploads")
}

export async function ensureUploadsDir() {
  await mkdir(getUploadsDir(), { recursive: true })
}

export async function saveUpload(file: File) {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("File exceeds 10 MB limit.")
  }

  await ensureUploadsDir()

  const id = crypto.randomUUID()
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_")
  const storagePath = path.join(getUploadsDir(), `${id}-${safeName}`)

  const buffer = Buffer.from(await file.arrayBuffer())
  await Bun.write(storagePath, buffer)

  const { db } = getDatabase()
  const [asset] = await db
    .insert(mediaAssets)
    .values({
      id,
      filename: file.name,
      mime: file.type || "application/octet-stream",
      size: file.size,
      storagePath,
    })
    .returning()

  return asset
}

export async function findMediaAsset(id: string) {
  const { db } = getDatabase()
  return db.query.mediaAssets.findFirst({ where: eq(mediaAssets.id, id) })
}

export async function listMediaAssets() {
  const { db } = getDatabase()
  return db.select().from(mediaAssets).orderBy(desc(mediaAssets.createdAt))
}
