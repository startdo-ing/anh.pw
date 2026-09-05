import type { APIRoute } from "astro"
import { FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../../lib/auth/session"
import { getContentById } from "../../../../../lib/models/content"
import { crossPost, formatPosseResults } from "../../../../../lib/posse/index"

export const POST: APIRoute = async ({ locals, request, params }) => {
  const session = locals.session
  const id = params.id ?? ""

  const item = await getContentById(id)
  if (!item) {
    return new Response("Not found", { status: 404 })
  }

  const form = await request.formData().catch(() => null)
  const targetStatus = form?.get("status")?.toString()?.trim() as typeof item.status | undefined

  const wasPublic = item.status === "public" || item.status === "published"
  const nextStatus = targetStatus ?? (wasPublic ? "draft" : "public")

  const { setContentStatus } = await import("../../../../../lib/models/content")
  await setContentStatus(id, nextStatus)

  let message = nextStatus === "draft" ? "Unpublished (Draft)." : `Status updated to ${nextStatus}.`
  if (nextStatus === "public" && !wasPublic && item.posseChannels) {
    const results = await crossPost(item, item.posseChannels)
    const posseSuffix = formatPosseResults(results)
    if (posseSuffix) message = `${message} ${posseSuffix}`
  }

  const referer = request.headers.get("referer") ?? "/dash/posts"
  flash(session, FLASH_NOTICE_KEY, message)
  return redirectTo(referer)
}
