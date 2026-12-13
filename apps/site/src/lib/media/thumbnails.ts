export const THUMB_MAX_EDGE = 300
export const AVATAR_SIZE = 256

export type ImageMeta = {
  width: number
  height: number
  thumbnail: { buffer: Buffer; mime: string; ext: string } | null
}

/** Generate a square 256x256 WebP avatar using smart attention-based cropping. */
export async function generateAvatarVariant(
  input: Buffer,
  mime: string,
): Promise<{ buffer: Buffer; mime: string; ext: string } | null> {
  if (!mime.startsWith("image/") || mime === "image/svg+xml") return null
  try {
    const { default: sharp } = await import("sharp")
    const buffer = await sharp(input, { failOn: "none" })
      .rotate()
      .resize(AVATAR_SIZE, AVATAR_SIZE, {
        fit: "cover",
        position: "attention",
      })
      .webp({ quality: 82 })
      .toBuffer()
    return { buffer, mime: "image/webp", ext: "webp" }
  } catch {
    return null
  }
}

/** Read dimensions; if longer edge > THUMB_MAX_EDGE, build a WebP thumb. */
export async function processImageUpload(input: Buffer, mime: string): Promise<ImageMeta | null> {
  if (!mime.startsWith("image/") || mime === "image/svg+xml") return null

  try {
    const { default: sharp } = await import("sharp")
    const image = sharp(input, { failOn: "none" })
    const meta = await image.metadata()
    const width = meta.width ?? 0
    const height = meta.height ?? 0
    if (!width || !height) return { width: 0, height: 0, thumbnail: null }

    const longEdge = Math.max(width, height)
    if (longEdge <= THUMB_MAX_EDGE) {
      return { width, height, thumbnail: null }
    }

    const thumbBuffer = await image
      .clone()
      .rotate()
      .resize({
        width: width >= height ? THUMB_MAX_EDGE : undefined,
        height: height > width ? THUMB_MAX_EDGE : undefined,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 80 })
      .toBuffer()

    return {
      width,
      height,
      thumbnail: { buffer: thumbBuffer, mime: "image/webp", ext: "webp" },
    }
  } catch {
    return null
  }
}

/** Prefer thumbnail for lists; fall back to full URL. */
export function previewUrl(asset: { cdnUrl: string; thumbnailUrl?: string | null }): string {
  return asset.thumbnailUrl || asset.cdnUrl
}
