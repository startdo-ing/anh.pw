import type { APIRoute } from "astro"
import { jsonOk, requireManagementToken } from "../../../../lib/auth/managementToken"
import { checkSlugAvailability } from "../../../../lib/models/slug"

export const GET: APIRoute = async ({ request, url }) => {
  const denied = await requireManagementToken(request, "content:read")
  if (denied) return denied

  const slug = url.searchParams.get("slug") ?? ""
  const excludeId = url.searchParams.get("excludeId") ?? undefined
  const result = await checkSlugAvailability(slug, excludeId)
  return jsonOk(result)
}
