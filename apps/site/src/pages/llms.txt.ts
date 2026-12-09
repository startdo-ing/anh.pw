import type { APIRoute } from "astro"
import { markdownResponse } from "../lib/agent/markdownNegotiation"
import { stripMarkdown } from "../lib/contentExcerpt"
import { CACHE_SHORT } from "../lib/http/cacheControl"
import { getFeedPage } from "../lib/models/content"
import { listPublicMemos } from "../lib/models/memos"

export const GET: APIRoute = async ({ url }) => {
  const origin = (process.env.APP_URL?.trim() || url.origin).replace(/\/$/, "")

  let recentItems: Awaited<ReturnType<typeof getFeedPage>>["items"] = []
  let publicNotesCount = 0
  try {
    const [feed, publicNotes] = await Promise.all([
      getFeedPage({ limit: 15 }),
      listPublicMemos({ limit: 1 }),
    ])
    recentItems = feed.items
    publicNotesCount = publicNotes.total
  } catch {
    // Render discovery index gracefully even if DB is temporarily unavailable.
  }

  const lines: string[] = [
    `# anh.pw`,
    "",
    `> Personal publishing site, digital garden, and notes workspace by Brian Cao (Cao Hồng Anh).`,
    "",
    `## Public Content & Markdown Negotiation`,
    "",
    `Any public post (\`/posts/<slug>\`), quote (\`/quotes/<slug>\`), or public note (\`/notes/<id>\`) supports clean Markdown with YAML frontmatter via \`Accept: text/markdown\` or \`?format=md\`.`,
    "",
    `- [Public Feed JSON](${origin}/api/feed.json): Cursor-paginated feed of public posts, articles, links, quotes, images, code, and videos (\`?type=&tag=&q=&lang=&limit=&cursor=\`).`,
    `- [Public Search JSON](${origin}/api/search.json): Hybrid semantic + keyword search across published content, public notes, and tags (\`?q=...\`).`,
    `- [Ask anh.pw (Grounded Q&A)](${origin}/ask): Grounded RAG Q&A over published articles & public notes (\`POST ${origin}/api/ai/ask\` with \`{ "question": "..." }\`).`,
    `- [Public Notes JSON / Markdown](${origin}/api/public-notes.json): ${publicNotesCount} public notes (\`?tag=&space=&search=&limit=&offset=&format=md\`).`,
    `- [Post JSON](${origin}/api/post/<slug>.json): Full public post payload including raw Markdown and translations.`,
    `- [Features](${origin}/features?format=md) · [About](${origin}/about?format=md) · [Now](${origin}/now?format=md) · [Shelf](${origin}/shelf) · [Affiliate](${origin}/affiliate?format=md) · [Legal](${origin}/legal?format=md): Site & Personal OS pages.`,
    "",
    `## Authenticated Agent Management API`,
    "",
    `AI assistants and automation tools can manage private/public Notes (Memos), Articles/Posts, Media, Tags, Pages, Comments, Reserved Paths, AI Prompts, and Site Settings over HTTPS.`,
    "",
    `- **Authentication:** Create a Bearer API token at \`${origin}/dash/tokens\` (or \`${origin}/dash/\`), then send \`Authorization: Bearer <token>\` (or \`X-API-Key: <token>\`).`,
    `- **Live Operating Guide (start here):** \`GET ${origin}/api/agent/help\` (supports \`?format=markdown\` or \`Accept: text/markdown\`).`,
    `- **OpenAPI 3.1 Specification:** \`GET ${origin}/api/agent/openapi.json\` (Bearer auth required).`,
    `- **Notes / Memos API:** \`GET|POST ${origin}/api/agent/notes\`, \`GET|PATCH|DELETE ${origin}/api/agent/notes/:id\`, \`POST ${origin}/api/agent/notes/:id/promote\`, \`GET|POST ${origin}/api/agent/notes/spaces\`, \`GET ${origin}/api/agent/notes/attachments\` (also aliased at \`/api/agent/memos/*\`).`,
    `- **Content & Publishing API:** \`GET|POST ${origin}/api/agent/content\`, \`GET ${origin}/api/agent/content/search\`, \`GET|PATCH|DELETE ${origin}/api/agent/content/:id\`, \`POST ${origin}/api/agent/content/:id/publish\`, \`PUT|DELETE ${origin}/api/agent/content/:id/translations/:locale\`.`,
    `- **Media, Tags, Pages, Comments & Site:** \`/api/agent/media\`, \`/api/agent/media/import-url\`, \`/api/agent/tags\`, \`/api/agent/pages\`, \`/api/agent/comments\`, \`/api/agent/reserved-paths\`, \`/api/agent/prompts\`, \`/api/agent/overview\`, \`/api/agent/analytics\`, \`/api/agent/settings\`, \`/api/agent/unfurl\`.`,
  ]

  if (recentItems.length > 0) {
    lines.push("", "## Recent Public Posts", "")
    for (const item of recentItems) {
      if (item.type === "quote") {
        const quoteAuthor = item.title && item.title !== "Quote" ? item.title : ""
        const quoteText = (item.excerpt || item.title || "Quote").replace(/\s+/g, " ").slice(0, 120)
        const label = quoteAuthor ? `“${quoteText}” — ${quoteAuthor}` : `“${quoteText}”`
        const notePreview = item.summary
          ? `: ${stripMarkdown(item.summary).replace(/\s+/g, " ").slice(0, 140)}`
          : ""
        lines.push(`- [${label}](${origin}/quotes/${item.slug}) (\`quote\`)${notePreview}`)
      } else {
        const desc = item.summary ? `: ${item.summary.replace(/\s+/g, " ").slice(0, 140)}` : ""
        lines.push(`- [${item.title}](${origin}/posts/${item.slug}) (\`${item.type}\`)${desc}`)
      }
    }
  }

  lines.push("")
  return markdownResponse(lines.join("\n"), CACHE_SHORT)
}
