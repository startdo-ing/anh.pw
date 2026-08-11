import type { APIRoute } from "astro"
import { saveUpload } from "../../../../lib/media/storage"
import { previewUrl } from "../../../../lib/media/thumbnails"

export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData()
  const file = form.get("file")

  if (!(file instanceof File) || file.size === 0) {
    return Response.json({ ok: false, error: "Choose a file to upload." }, { status: 400 })
  }

  try {
    const asset = await saveUpload(file)
    return Response.json({
      ok: true,
      id: asset.id,
      url: asset.cdnUrl,
      thumbnailUrl: asset.thumbnailUrl,
      previewUrl: previewUrl(asset),
      filename: asset.filename,
      mime: asset.mime,
      width: asset.width,
      height: asset.height,
      size: asset.size,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed"
    return Response.json({ ok: false, error: message }, { status: 500 })
  }
}
