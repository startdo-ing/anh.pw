/** Code-owned agent operating guide served by GET /api/agent/help */

export const AGENT_HELP_VERSION = 1

export function buildAgentHelp(baseUrl?: string) {
  const origin = (baseUrl ?? "https://anh.pw").replace(/\/$/, "")
  const apiBase = `${origin}/api/agent`

  const markdown = `# anh.pw agent help

Start here before mutating content or pages.

## Auth

Send \`Authorization: Bearer $MANAGEMENT_API_TOKEN\` on every \`/api/agent/*\` request.
If the token is unset on the server, routes return 503. Wrong/missing bearer → 401.

## Recommended workflow (feed content)

1. Search first: \`GET ${apiBase}/content/search?q=…\`
2. Get by id if needed: \`GET ${apiBase}/content/:id\`
3. Prefer draft create/update, then publish
4. Deletes require \`{ "confirm": true }\`
5. Never invent IDs — resolve via search/list

Do **not** use public \`/api/search.json\` for admin discovery.

## Content types

\`post\`, \`article\`, \`image\`, \`link\`, \`code\`, \`video\`, \`quote\`. Bodies are Markdown.

## Site pages (about / legal / affiliate)

Configurable static pages live in the database (per locale: \`en\`, \`zh\`, \`vi\`).

- List: \`GET ${apiBase}/pages\`
- Get one locale: \`GET ${apiBase}/pages/:key?locale=en\` (\`key\` = \`about\` | \`legal\` | \`affiliate\`)
- Get all locales: \`GET ${apiBase}/pages/:key\`
- Update: \`PATCH ${apiBase}/pages/:key\` with JSON:
  \`{ "locale": "en", "eyebrow"?, "title"?, "lede"?, "body"? }\`
  \`body\` is Markdown. At least one field besides \`locale\` is required.
- Humans can also edit at \`/dash/pages\`.

Public URLs: \`/about\`, \`/legal\`, \`/affiliate\` (e.g. ${origin}/about).

## Media / tags / comments

- Media: list/upload/delete; embed returned \`cdnUrl\` in Markdown
- Tags: list/create/delete
- Comments: list by status; moderate with approve|reject|spam

## Guardrails

- Creates default to draft unless \`"publish": true\`
- Prefer draft → review → publish
- Confirm destructive actions
- Do not invent IDs or rewrite this help guide via the API
`

  return {
    version: AGENT_HELP_VERSION,
    site: origin,
    apiBase,
    auth: {
      header: "Authorization: Bearer <MANAGEMENT_API_TOKEN>",
      failClosed: "503 when MANAGEMENT_API_TOKEN unset",
      unauthorized: "401 on wrong/missing bearer",
    },
    workflow: [
      "Call GET /api/agent/help first when unsure",
      "Search content before update/delete/publish",
      "Prefer draft → review → publish",
      "Use pages endpoints for about/legal/affiliate",
      "Require confirm:true for deletes",
    ],
    capabilities: {
      content: {
        types: ["post", "article", "image", "link", "code", "video", "quote"],
        bodyFormat: "markdown",
        endpoints: [
          "GET /content",
          "GET /content/search",
          "GET /content/:id",
          "POST /content",
          "PATCH /content/:id",
          "POST /content/:id/publish",
          "DELETE /content/:id",
          "GET /content/check-slug",
        ],
      },
      pages: {
        keys: ["about", "legal", "affiliate"],
        locales: ["en", "zh", "vi"],
        fields: ["eyebrow", "title", "lede", "body"],
        bodyFormat: "markdown",
        endpoints: ["GET /pages", "GET /pages/:key", "PATCH /pages/:key"],
        dash: "/dash/pages",
      },
      media: {
        endpoints: ["GET /media", "POST /media", "DELETE /media/:id"],
      },
      tags: {
        endpoints: ["GET /tags", "POST /tags", "DELETE /tags/:id"],
      },
      comments: {
        endpoints: ["GET /comments", "POST /comments/:id/moderate"],
        actions: ["approve", "reject", "spam"],
      },
      help: {
        endpoints: ["GET /help"],
      },
    },
    guardrails: [
      "Creates default to draft unless publish:true",
      "Deletes require confirm:true",
      "Never invent content IDs",
      "Do not use public /api/search.json for admin work",
      "This help document is read-only",
    ],
    markdown,
  }
}
