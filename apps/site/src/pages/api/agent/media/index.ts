import type { APIRoute } from "astro"
import { jsonError, jsonOk, requireManagementToken } from "../../../../lib/auth/managementToken"
import { listMediaAssets, saveUpload } from "../../../../lib/media/storage"

export const GET: APIRoute = async ({ request }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const assets = await listMediaAssets()
  return jsonOk({
    items: assets.map((asset) => ({
      id: asset.id,
      filename: asset.filename,
      mime: asset.mime,
      size: asset.size,
      cdnUrl: asset.cdnUrl,
      createdAt: asset.createdAt.toISOString(),
    })),
  })
}

export const POST: APIRoute = async ({ request }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return jsonError(400, "Expected multipart form data with a file field")
  }

  const file = form.get("file")
  if (!(file instanceof File) || file.size === 0) {
    return jsonError(400, "file is required")
  }

  try {
    const asset = await saveUpload(file)
    return jsonOk(
      {
        id: asset.id,
        filename: asset.filename,
        mime: asset.mime,
        size: asset.size,
        cdnUrl: asset.cdnUrl,
        createdAt: asset.createdAt.toISOString(),
      },
      201,
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed"
    return jsonError(400, message)
  }
}
