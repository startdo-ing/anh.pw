import type { APIRoute } from "astro"

import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../lib/auth/session"
import { saveUpload } from "../../../../lib/media/storage"

export const POST: APIRoute = async ({ locals, request }) => {
  const session = locals.session
  const form = await request.formData()
  const file = form.get("file")
  const pick = form.get("pick") === "1"
  const redirectPath = pick ? "/dash/media?pick=1" : "/dash/media"

  if (!(file instanceof File) || file.size === 0) {
    flash(session, FLASH_ERROR_KEY, "Choose a file to upload.")
    return redirectTo(redirectPath)
  }

  try {
    const asset = await saveUpload(file)
    flash(session, FLASH_NOTICE_KEY, `Uploaded "${asset.filename}".`)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed"
    flash(session, FLASH_ERROR_KEY, message)
  }

  return redirectTo(redirectPath)
}
