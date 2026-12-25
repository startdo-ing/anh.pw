import type { APIRoute } from "astro"
import { resolveSiteUrl } from "../lib/home/publicIndex"
import { buildRobotsTxt } from "../lib/home/syndication"

export const GET: APIRoute = ({ url }) =>
  new Response(buildRobotsTxt(resolveSiteUrl(url)), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  })
