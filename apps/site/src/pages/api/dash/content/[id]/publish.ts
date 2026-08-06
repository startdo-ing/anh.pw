import type { APIRoute } from "astro"
import { FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, readSession, redirectWithSession } from "../../../../../lib/auth/session"
import { setPublished } from "../../../../../lib/models/content"

export const POST: APIRoute = async ({ request, params }) => {
  const session = readSession(request)
  const id = params.id ?? ""

  // Check current status and toggle
  const { listAllContent } = await import("../../../../../lib/models/content")
  const all = await listAllContent()
  const item = all.find((i) => i.id === id)
  if (!item) {
    return new Response("Not found", { status: 404 })
  }

  const nowPublished = item.status !== "published"
  await setPublished(id, nowPublished)

  const referer = request.headers.get("referer") ?? "/dash/posts"
  flash(session, FLASH_NOTICE_KEY, nowPublished ? "Published." : "Unpublished.")
  return redirectWithSession(referer, session)
}
