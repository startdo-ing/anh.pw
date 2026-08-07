import type { APIRoute } from "astro"
import { checkSlugAvailability } from "../../../../lib/models/slug"

export const GET: APIRoute = async ({ url }) => {
  const rawSlug = url.searchParams.get("slug") ?? ""
  const excludeId = url.searchParams.get("excludeId") ?? undefined

  const result = await checkSlugAvailability(rawSlug, excludeId)

  return new Response(JSON.stringify(result), {
    headers: { "Content-Type": "application/json" },
  })
}
