import type { APIRoute } from "astro"

import { saveUpload } from "../../../../lib/media/storage"

export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData()
  const file = form.get("file")

  if (!(file instanceof File) || file.size === 0) {
    return new Response("File required", { status: 400 })
  }

  try {
    await saveUpload(file)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed"
    return new Response(message, { status: 400 })
  }

  return new Response(null, {
    status: 302,
    headers: { Location: "/dash/media" },
  })
}
