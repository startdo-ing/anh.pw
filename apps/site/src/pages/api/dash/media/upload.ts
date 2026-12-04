import type { APIRoute } from "astro"

import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../lib/auth/session"
import { saveUpload } from "../../../../lib/media/storage"

export const POST: APIRoute = async ({ locals, request }) => {
  const session = locals.session
  const form = await request.formData()
  const pick = form.get("mode") === "pick"
  const redirectPath = pick ? "/dash/media?mode=pick" : "/dash/media"

  const files = form
    .getAll("file")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0)

  if (files.length === 0) {
    flash(session, FLASH_ERROR_KEY, "Choose a file to upload.")
    return redirectTo(redirectPath)
  }

  const uploaded: string[] = []
  const errors: string[] = []

  for (const file of files) {
    try {
      const asset = await saveUpload(file)
      uploaded.push(asset.filename)
    } catch (error) {
      const message = error instanceof Error ? error.message : "Upload failed"
      errors.push(`${file.name}: ${message}`)
    }
  }

  if (uploaded.length === 0) {
    flash(session, FLASH_ERROR_KEY, errors[0] ?? "Upload failed")
    return redirectTo(redirectPath)
  }

  const notice =
    uploaded.length === 1
      ? `Uploaded "${uploaded[0]}".`
      : uploaded.length <= 3
        ? `Uploaded ${uploaded.map((name) => `"${name}"`).join(", ")}.`
        : `Uploaded ${uploaded.length} files.`

  flash(session, FLASH_NOTICE_KEY, notice)
  if (errors.length > 0) {
    flash(session, FLASH_ERROR_KEY, errors.join(" "))
  }

  return redirectTo(redirectPath)
}
