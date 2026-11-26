/** Code-owned agent operating guide served by GET /api/agent/help */

export const AGENT_HELP_VERSION = 3

const CONTENT_TYPES = ["post", "article", "image", "link", "code", "video", "quote"] as const
const PAGE_KEYS = ["about", "legal", "affiliate"] as const
const LOCALES = ["en", "zh", "vi"] as const

type EndpointGuide = {
  method: string
  path: string
  mcpTool?: string
  summary: string
  query?: Record<string, string>
  body?: Record<string, string>
  contentType?: string
  required?: string[]
  defaults?: Record<string, string | number | boolean>
  response?: string
  notes?: string[]
}

export function buildAgentHelp(baseUrl?: string) {
  const origin = (baseUrl ?? "https://anh.pw").replace(/\/$/, "")
  const apiBase = `${origin}/api/agent`

  const endpoints: EndpointGuide[] = [
    {
      method: "GET",
      path: "/help",
      mcpTool: "get_help",
      summary: "This operating guide. Call first before any mutation.",
      response:
        "{ version, site, apiBase, bootstrap, auth, workflow, endpoints, shapes, examples, guardrails, markdown }",
    },
    {
      method: "GET",
      path: "/content",
      mcpTool: "list_content",
      summary: "List content items",
      query: {
        type: `optional: ${CONTENT_TYPES.join("|")}`,
        status: "optional: draft|public|unlisted|protected|published",
      },
      response: "{ items: Content[] }",
    },
    {
      method: "GET",
      path: "/content/search",
      mcpTool: "search_content",
      summary: "Agent search (drafts + published). Prefer before update/delete/publish.",
      query: {
        q: "required, min 2 chars",
        type: `optional: ${CONTENT_TYPES.join("|")}`,
        status: "optional: all|draft|public|unlisted|protected|published (default all)",
        limit: "optional: 1–100 (default 25)",
      },
      required: ["q"],
      defaults: { status: "all", limit: 25 },
      response: "{ results: SearchHit[] }",
      notes: [
        "Do not use public /api/search.json — that returns UI cards, not admin payloads",
        "SearchHit.body may truncate at 12000 chars; bodyTruncated/bodyLength tell you",
      ],
    },
    {
      method: "GET",
      path: "/content/:id",
      mcpTool: "get_content",
      summary: "Get one content item by UUID (includes translations)",
      response: "Content",
      notes: ["IDs are UUIDs — resolve via search/list, never invent"],
    },
    {
      method: "POST",
      path: "/content",
      mcpTool: "create_content",
      summary: "Create content (draft by default)",
      body: {
        title: "string — required except link/video when externalUrl is set (auto-fetched)",
        type: `optional: ${CONTENT_TYPES.join("|")} (default post)`,
        slug: "optional; auto-derived from title if omitted",
        summary: "optional string — for link, auto-fetched from the page if omitted",
        body: "optional Markdown (default empty)",
        seoTitle: "optional string|null",
        seoDescription: "optional string|null",
        externalUrl: "required for link/video; page is fetched for title/summary/cover",
        coverMediaAssetId: "optional media asset UUID (auto-set from og:image for link/video)",
        tagNames: "optional string[]",
        publish: "optional boolean — if true, publish immediately after create",
        status: "optional: draft|public|unlisted|protected (default draft)",
        password: "optional string — required if status is protected",
        primaryLanguage: "optional string — default 'vi'",
        allowedLanguages: "optional string[] — default ['vi', 'en', 'zh']",
        languageFallbacks: "optional object map — e.g. { 'zh': 'en' }",
        translations:
          "optional array of { locale, title, summary?, body?, seoTitle?, seoDescription? }",
      },
      required: [],
      defaults: { type: "post", body: "", publish: false },
      response: "201 Content (+ optional unfurlWarnings[])",
      notes: [
        "409 on slug conflict: { error, conflict, slug }",
        "link/video: server fetches externalUrl (OG/meta) to fill empty title, summary, and cover",
        'Minimal link create: { type:"link", externalUrl:"https://…" }',
        "Multilingual: supply primary language content in title/summary/body, translations in translations array",
      ],
    },
    {
      method: "PATCH",
      path: "/content/:id",
      mcpTool: "update_content",
      summary: "Update content fields (does not publish)",
      body: {
        title: "optional non-empty string",
        summary: "optional string|null",
        body: "optional Markdown",
        seoTitle: "optional string|null",
        seoDescription: "optional string|null",
        externalUrl:
          "optional string|null — when set on link/video, page is re-fetched for empty fields",
        coverMediaAssetId: "optional string|null",
        slug: "optional string",
        type: `optional: ${CONTENT_TYPES.join("|")}`,
        tagNames: "optional string[]",
        unfurl: "optional boolean — force re-fetch of externalUrl into empty title/summary/cover",
        primaryLanguage: "optional string",
        allowedLanguages: "optional string[]",
        languageFallbacks: "optional object map",
        translations:
          "optional array of { locale, title, summary?, body?, seoTitle?, seoDescription? }",
      },
      response: "Content (+ optional unfurlWarnings[])",
      notes: ["No publish via PATCH — use POST /content/:id/publish"],
    },
    {
      method: "POST",
      path: "/content/:id/publish",
      mcpTool: "publish_content",
      summary: "Set visibility status or toggle publish",
      body: {
        published: "optional boolean",
        status: "optional: draft|public|unlisted|protected",
        password:
          "optional string — required if setting status to protected without existing password",
      },
      response: "Content",
    },
    {
      method: "DELETE",
      path: "/content/:id",
      mcpTool: "delete_content",
      summary: "Delete content",
      body: { confirm: "required true (also accepted as ?confirm=true)" },
      required: ["confirm"],
      response: "{ deleted: true, id }",
    },
    {
      method: "GET",
      path: "/content/check-slug",
      mcpTool: "check_slug",
      summary: "Check slug availability",
      query: {
        slug: "required",
        excludeId: "optional UUID when renaming an existing item",
      },
      required: ["slug"],
      response: "{ ok: true, slug } | { ok: false, conflict: { reason, slug, ... } }",
      notes: ["conflict.reason: invalid|reserved|duplicate"],
    },
    {
      method: "GET",
      path: "/pages",
      mcpTool: "list_pages",
      summary: "List configurable site pages",
      response: "{ pages: [{ key, path, title, locales, updatedAt }] }",
    },
    {
      method: "GET",
      path: "/pages/:key",
      mcpTool: "get_page",
      summary: "Get page by key (one locale or all)",
      query: { locale: `optional: ${LOCALES.join("|")} — omit for all locales` },
      response: "with locale: { page }; without: { pages: [...] }",
      notes: [`key ∈ ${PAGE_KEYS.join("|")}`],
    },
    {
      method: "PATCH",
      path: "/pages/:key",
      mcpTool: "update_page",
      summary: "Update one locale of a site page",
      body: {
        locale: `required: ${LOCALES.join("|")}`,
        eyebrow: "optional string",
        title: "optional non-empty string",
        lede: "optional string",
        body: "optional Markdown",
      },
      required: ["locale"],
      response: "{ page }",
      notes: ["At least one of eyebrow|title|lede|body required besides locale"],
    },
    {
      method: "GET",
      path: "/media",
      mcpTool: "list_media",
      summary: "List uploaded media (paginated)",
      query: {
        q: "optional filename search",
        kind: "optional all|image|video|pdf",
        usage: "optional all|used|unused (cover, gallery, or Markdown body)",
        tag: "optional media tag slug",
        limit: "optional page size (default 48, max 100)",
        cursor: "optional pagination cursor",
      },
      response: "{ items: Media[], nextCursor: string|null }",
      notes: [
        "Each item includes tagNames and usage[{ contentId, title, slug, role }]",
        "role is cover|gallery|embedded",
      ],
    },
    {
      method: "POST",
      path: "/media",
      mcpTool: "upload_media",
      summary: "Upload a file",
      contentType: "multipart/form-data",
      body: { file: "required File field named file" },
      required: ["file"],
      response: "201 Media (includes cdnUrl)",
      notes: [
        "Max 10 MB",
        "Embed in Markdown: ![alt](cdnUrl) or [name](cdnUrl)",
        "Then PATCH content body to include that Markdown",
      ],
    },
    {
      method: "DELETE",
      path: "/media/:id",
      mcpTool: "delete_media",
      summary: "Delete media",
      body: { confirm: "required true (or ?confirm=true)" },
      required: ["confirm"],
      response: "{ deleted: true, id }",
    },
    {
      method: "GET",
      path: "/tags",
      mcpTool: "list_tags",
      summary: "List tags",
      response: "{ items: [{ id, name, createdAt }] }",
    },
    {
      method: "GET",
      path: "/memos",
      mcpTool: "list_memos",
      summary: "List personal notes & fleeting memos with tags/date filters",
      query: {
        tag: "optional tag filter",
        space: "optional space filter",
        search: "optional search term",
        date: "optional date in YYYY-MM-DD",
      },
      response: "{ total, memos: MemoItem[], stats }",
    },
    {
      method: "POST",
      path: "/memos",
      mcpTool: "create_memo",
      summary: "Create a new private or public note/memo",
      body: {
        content: "required Markdown content with inline #tags",
        visibility: "optional: private|protected|public (default: private)",
        isPinned: "optional boolean",
        space: "optional string",
      },
      required: ["content"],
      response: "201 { memo: MemoItem }",
    },
    {
      method: "POST",
      path: "/tags",
      mcpTool: "create_tag",
      summary: "Create a tag",
      body: { name: "required string" },
      required: ["name"],
      response: "201 { id, name, createdAt }",
    },
    {
      method: "DELETE",
      path: "/tags/:id",
      mcpTool: "delete_tag",
      summary: "Delete a tag",
      body: { confirm: "required true (or ?confirm=true)" },
      required: ["confirm"],
      response: "{ deleted: true, id }",
    },
    {
      method: "GET",
      path: "/comments",
      mcpTool: "list_comments",
      summary: "List comments for moderation",
      query: { status: "optional: pending|approved|spam" },
      response: "{ items: Comment[] }",
    },
    {
      method: "POST",
      path: "/comments/:id/moderate",
      mcpTool: "moderate_comment",
      summary: "Moderate a comment",
      body: { action: "required: approve|reject|spam" },
      required: ["action"],
      response: "{ id, action }",
    },
  ]

  const shapes = {
    Content: {
      id: "uuid",
      type: CONTENT_TYPES.join("|"),
      slug: "string",
      title: "string",
      summary: "string|null",
      body: "markdown string",
      seoTitle: "string|null",
      seoDescription: "string|null",
      externalUrl: "string|null",
      coverMediaAssetId: "uuid|null",
      status: "draft|published",
      publishedAt: "ISO string|null",
      posseChannels: "string[] (read-only)",
      primaryLanguage: "string (e.g. 'vi')",
      allowedLanguages: "string[]",
      languageFallbacks: "Record<string, string>",
      translations: "Translation[] (present on get/create/patch)",
      createdAt: "ISO string",
      updatedAt: "ISO string",
      tagNames: "string[]",
      url: "public URL",
    },
    Translation: {
      locale: "string",
      title: "string",
      summary: "string|null",
      body: "markdown string",
      seoTitle: "string|null",
      seoDescription: "string|null",
      createdAt: "ISO string",
      updatedAt: "ISO string",
    },
    SearchHit: {
      "...": "Content fields (no posseChannels)",
      bodyTruncated: "boolean",
      bodyLength: "number (full body length)",
    },
    Media: {
      id: "uuid",
      filename: "string",
      mime: "string",
      size: "number",
      cdnUrl: "string — embed this in Markdown",
      createdAt: "ISO string",
    },
    Page: {
      key: PAGE_KEYS.join("|"),
      path: "string",
      locale: LOCALES.join("|"),
      eyebrow: "string",
      title: "string",
      lede: "string",
      body: "markdown string",
      updatedAt: "ISO string",
    },
    Comment: {
      id: "uuid",
      contentItemId: "uuid",
      body: "string",
      status: "pending|approved|spam",
      autoApproved: "boolean",
      createdAt: "ISO string",
      commentor: "object",
    },
  }

  const examples = {
    searchThenUpdate: {
      step1: `GET ${apiBase}/content/search?q=beginnings&type=quote`,
      step2: `PATCH ${apiBase}/content/<id>  {"body":"> revised quote"}`,
      step3: `POST ${apiBase}/content/<id>/publish  {"published":true}`,
    },
    createDraftArticle: {
      request: `POST ${apiBase}/content`,
      body: {
        type: "article",
        title: "Working notes",
        summary: "Draft for review",
        body: "# Working notes\n\nOutline goes here.",
        tagNames: ["notes"],
      },
    },
    updateSitePage: {
      request: `PATCH ${apiBase}/pages/about`,
      body: {
        locale: "en",
        title: "About",
        body: "Markdown body…",
      },
    },
    uploadAndEmbed: {
      step1: `POST ${apiBase}/media  multipart field "file"`,
      step2: "Read cdnUrl from response",
      step3: `PATCH ${apiBase}/content/<id>  {"body":"…\\n\\n![alt](<cdnUrl>)\\n"}`,
    },
    delete: {
      request: `DELETE ${apiBase}/content/<id>`,
      body: { confirm: true },
    },
  }

  const markdown = `# anh.pw agent help (v${AGENT_HELP_VERSION})

**You are looking at the entrypoint.** Use this document + the JSON fields on this response before any mutation.

## Bootstrap

1. Base URL: \`${apiBase}\`
2. Auth on every request: \`Authorization: Bearer $MANAGEMENT_API_TOKEN\`
3. Client env: \`APP_URL\` (site origin, same as the server) + \`MANAGEMENT_API_TOKEN\`
4. Wrong/missing bearer → 401. Token unset on server → 503.

## Immediate workflow

1. **Search first:** \`GET ${apiBase}/content/search?q=…\` (q min 2 chars; drafts+published by default)
2. **Get by id** if you need the full body: \`GET ${apiBase}/content/:id\`
3. **Create/update as draft**, then publish: \`POST …/publish\` with \`{"published":true}\`
4. **Deletes** need \`{"confirm":true}\` (or \`?confirm=true\`)
5. **Never invent UUIDs** — resolve via search/list
6. **Site pages** (about/legal/affiliate): \`GET/PATCH ${apiBase}/pages/:key\` with \`locale\`

Do **not** use public \`/api/search.json\` for admin discovery.

## Content

Types: \`${CONTENT_TYPES.join("`, `")}\`. Bodies are Markdown.

Create: for most types \`title\` is required. Optional: \`type\` (default post), \`slug\`, \`summary\`, \`body\`, \`seoTitle\`, \`seoDescription\`, \`externalUrl\`, \`coverMediaAssetId\`, \`tagNames\`, \`publish\`, \`primaryLanguage\`, \`allowedLanguages\`, \`languageFallbacks\`, \`translations\`.
For \`type=link\` or \`video\`, \`externalUrl\` is required. The server **fetches the page** and fills empty title, summary, and cover (og:image). Minimal link: \`{ "type":"link", "externalUrl":"https://…" }\`.
PATCH: sending \`externalUrl\` (or \`unfurl:true\`) re-fetches into empty fields only. No \`publish\` on PATCH — use the publish endpoint.

## Multilingual Content

Posts support multilingual translations:
- \`primaryLanguage\`: Primary content language (default \`vi\`). The top-level \`title\`, \`summary\`, and \`body\` represent this language.
- \`translations\`: Array of \`{ locale, title, summary?, body?, seoTitle?, seoDescription? }\` for additional languages (e.g. \`en\`, \`zh\`).
- \`allowedLanguages\`: Permitted display languages (defaults to \`['vi', 'en', 'zh']\`).
- \`languageFallbacks\`: Custom fallback map, e.g. \`{ "zh": "en" }\`.
- Frontend reader interface provides automatic interactive language switching across available translations.

## Pages

Keys: \`${PAGE_KEYS.join("`, `")}\`. Locales: \`${LOCALES.join("`, `")}\`.
PATCH body: \`locale\` + at least one of \`eyebrow\`, \`title\`, \`lede\`, \`body\` (Markdown).
Public URLs: ${origin}/about, ${origin}/legal, ${origin}/affiliate. Humans: \`/dash/pages\`.

## Media / tags / comments

- Media: multipart field \`file\` (max 10 MB); embed returned \`cdnUrl\` in Markdown
- Tags: \`POST {"name"}\`; delete needs confirm
- Comments: list \`?status=pending|approved|spam\`; moderate \`{"action":"approve|reject|spam"}\`

## Guardrails

- Prefer draft → review → publish
- Confirm destructive actions
- Do not invent IDs or rewrite this help guide via the API
- Full machine schemas: see \`endpoints\`, \`shapes\`, and \`examples\` on this JSON response
`

  return {
    version: AGENT_HELP_VERSION,
    site: origin,
    apiBase,
    bootstrap: {
      firstCall: "GET /api/agent/help",
      requiresAuth: true,
      clientEnv: ["APP_URL", "MANAGEMENT_API_TOKEN"],
      authHeader: "Authorization: Bearer <MANAGEMENT_API_TOKEN>",
      startHere: true,
    },
    auth: {
      header: "Authorization: Bearer <MANAGEMENT_API_TOKEN>",
      failClosed: "503 when MANAGEMENT_API_TOKEN unset",
      unauthorized: "401 on wrong/missing bearer",
    },
    workflow: [
      "ALWAYS call GET /api/agent/help (or MCP get_help) first",
      "Search content before update/delete/publish",
      "Prefer draft → review → publish",
      "Use pages endpoints for about/legal/affiliate",
      "Require confirm:true for deletes",
      "Never invent UUIDs",
    ],
    contentTypes: [...CONTENT_TYPES],
    pageKeys: [...PAGE_KEYS],
    locales: [...LOCALES],
    endpoints,
    shapes,
    examples,
    capabilities: {
      content: {
        types: [...CONTENT_TYPES],
        bodyFormat: "markdown",
        endpoints: endpoints
          .filter((e) => e.path.startsWith("/content"))
          .map((e) => `${e.method} ${e.path}`),
      },
      pages: {
        keys: [...PAGE_KEYS],
        locales: [...LOCALES],
        fields: ["eyebrow", "title", "lede", "body"],
        bodyFormat: "markdown",
        endpoints: endpoints
          .filter((e) => e.path.startsWith("/pages"))
          .map((e) => `${e.method} ${e.path}`),
        dash: "/dash/pages",
      },
      media: {
        endpoints: endpoints
          .filter((e) => e.path.startsWith("/media"))
          .map((e) => `${e.method} ${e.path}`),
        maxBytes: 10_485_760,
        formField: "file",
      },
      tags: {
        endpoints: endpoints
          .filter((e) => e.path.startsWith("/tags"))
          .map((e) => `${e.method} ${e.path}`),
      },
      comments: {
        endpoints: endpoints
          .filter((e) => e.path.startsWith("/comments"))
          .map((e) => `${e.method} ${e.path}`),
        actions: ["approve", "reject", "spam"],
      },
      help: {
        endpoints: ["GET /help"],
      },
    },
    guardrails: [
      "Creates default to draft unless publish:true",
      "Deletes require confirm:true (body or ?confirm=true)",
      "Never invent content/media/tag/comment IDs (UUIDs)",
      "Do not use public /api/search.json for admin work",
      "This help document is read-only",
      "Ask the operator before deleting published content or media",
    ],
    markdown,
  }
}
