import type { APIRoute } from "astro"

import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../lib/auth/constants"
import { flash, readSession, redirectWithSession } from "../../../../lib/auth/session"
import { saveUpload } from "../../../../lib/media/storage"

export const POST: APIRoute = async ({ request }) => {
  const session = readSession(request)
  const form = await request.formData()
  const file = form.get("file")
  const pick = form.get("pick") === "1"
  const redirectTo = pick ? "/dash/media?pick=1" : "/dash/media"

  if (!(file instanceof File) || file.size === 0) {
    flash(session, FLASH_ERROR_KEY, "Choose a file to upload.")
    return redirectWithSession(redirectTo, session)
  }

  try {
    const asset = await saveUpload(file)
    flash(session, FLASH_NOTICE_KEY, `Uploaded "${asset.filename}".`)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed"
    flash(session, FLASH_ERROR_KEY, message)
  }

  return redirectWithSession(redirectTo, session)
}
