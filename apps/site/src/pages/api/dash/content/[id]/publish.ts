import type { APIRoute } from "astro"
import { FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../../lib/auth/session"
import { getContentById, setPublished } from "../../../../../lib/models/content"
import { crossPost, formatPosseResults } from "../../../../../lib/posse/index"

export const POST: APIRoute = async ({ locals, request, params }) => {
  const session = locals.session
  const id = params.id ?? ""

  const item = await getContentById(id)
  if (!item) {
    return new Response("Not found", { status: 404 })
  }

  const nowPublished = item.status !== "published"
  await setPublished(id, nowPublished)

  let message = nowPublished ? "Published." : "Unpublished."
  if (nowPublished && item.posseChannels) {
    const results = await crossPost(item, item.posseChannels)
    const posseSuffix = formatPosseResults(results)
    if (posseSuffix) message = `${message} ${posseSuffix}`
  }

  const referer = request.headers.get("referer") ?? "/dash/posts"
  flash(session, FLASH_NOTICE_KEY, message)
  return redirectTo(referer)
}
