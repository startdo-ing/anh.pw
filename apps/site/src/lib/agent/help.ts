/** Code-owned agent operating guide served by GET /api/agent/help */

export const AGENT_HELP_VERSION = 4

const CONTENT_TYPES = ["post", "article", "image", "link", "code", "video", "quote"] as const
const CONTENT_STATUSES = ["draft", "scheduled", "public", "unlisted", "protected"] as const
const PAGE_KEYS = ["about", "now", "features", "legal", "affiliate"] as const
const LOCALES = ["en", "zh", "vi"] as const

type EndpointGuide = {
  method: string
  path: string
  mcpTool?: string
  scope?: string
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
      query: { format: "optional: json|markdown (or Accept: text/markdown)" },
      response:
        "{ version, site, apiBase, bootstrap, auth, workflow, endpoints, shapes, examples, guardrails, markdown }",
    },
    {
      method: "GET",
      path: "/openapi.json",
      mcpTool: "get_openapi_spec",
      summary: "OpenAPI 3.1.0 machine-readable schema for all /api/agent/* endpoints.",
      response: "OpenAPI 3.1 JSON document",
    },
    {
      method: "GET",
      path: "/overview",
      mcpTool: "get_overview",
      scope: "site:read",
      summary: "Dashboard overview: content counts, pending comments, tags, and recent notes.",
      response: "{ content, notes, comments, tags }",
    },
    // ── Notes / Memos ──────────────────────────────────────────────────────────
    {
      method: "GET",
      path: "/notes",
      mcpTool: "list_notes",
      scope: "notes:read",
      summary: "List personal notes & memos (also aliased at /memos).",
      query: {
        tag: "optional tag name (without #)",
        space: "optional space name (or __UNSPACED__ for notes without a space)",
        search: "optional case-insensitive content search (alias: q)",
        date: "optional YYYY-MM-DD (Asia/Ho_Chi_Minh)",
        month: "optional YYYY-MM (Asia/Ho_Chi_Minh)",
        visibility: "optional all|private|protected|public",
        filter: "optional comma-separated flags: pinned,tasks,geo (e.g. filter=pinned,tasks)",
        taskScope: "optional agenda|today|week|month|completed|all",
        priority: "optional low|medium|high|urgent",
        includeArchived: "optional true (default false)",
        includeLockedSpaces: "optional true (default false when space is omitted)",
        limit: "optional 1–500 (default 50)",
        offset: "optional >= 0 (default 0)",
      },
      response: "{ total, filteredTotal, limit, offset, memos: Memo[], stats, viewStats? }",
      notes: [
        "Every note includes parsed tasks[] with taskIndex for 1-call checklist toggling",
        "Private notes have url: null; public/protected notes expose url",
        "/memos is an identical alias for /notes",
      ],
    },
    {
      method: "POST",
      path: "/notes",
      mcpTool: "create_note",
      scope: "notes:write",
      summary: "Create a new note/memo (also aliased at /memos).",
      body: {
        content: "required Markdown content (inline #tags and - [ ] tasks supported)",
        visibility: "optional private|protected|public (default private)",
        password: "required string when visibility is protected",
        isPinned: "optional boolean (default false)",
        space: "optional string|null (auto-registers new space)",
        metadata:
          "optional object ({ tags, links, attachments, task: { enabled, status, dueAt, dueHasTime, scheduledAt, priority }, geo: { lat, lng, label, address, mapUrl }, custom: Record<string, scalar> })",
      },
      required: ["content"],
      response: "201 { memo: Memo }",
    },
    {
      method: "GET",
      path: "/notes/:id",
      mcpTool: "get_note",
      scope: "notes:read",
      summary: "Get one note/memo by UUID (also aliased at /memos/:id).",
      response: "{ memo: Memo }",
    },
    {
      method: "PATCH",
      path: "/notes/:id",
      mcpTool: "update_note",
      scope: "notes:write",
      summary: "Update a note/memo, append content, or toggle a checklist task (also /memos/:id).",
      body: {
        content: "optional non-empty Markdown string (replaces content)",
        appendContent: "optional Markdown string appended to existing content",
        visibility: "optional private|protected|public",
        password: "optional string|null (required if changing to protected without password)",
        isPinned: "optional boolean",
        isArchived: "optional boolean",
        space: "optional string|null",
        metadata:
          "optional object (merges into existing metadata; pass task: null, geo: null, or custom: null to clear)",
        taskIndex: "optional number (0-based checklist item index; pair with taskCompleted)",
        taskCompleted: "optional boolean (pair with taskIndex)",
      },
      response: "{ memo: Memo }",
    },
    {
      method: "DELETE",
      path: "/notes/:id",
      mcpTool: "delete_note",
      scope: "notes:write",
      summary: "Permanently delete a note/memo (also /memos/:id).",
      body: { confirm: "required true (or ?confirm=true)" },
      required: ["confirm"],
      response: "{ deleted: true, id }",
    },
    {
      method: "POST",
      path: "/notes/:id/promote",
      mcpTool: "promote_note_to_content",
      scope: "content:write + notes:read",
      summary: "Turn a note into a CMS post/article draft (optionally expanded with AI).",
      body: {
        type: `optional ${CONTENT_TYPES.join("|")} (default article)`,
        title: "optional string (defaults to first line of note)",
        slug: "optional string",
        summary: "optional string",
        body: "optional Markdown override",
        tagNames: "optional string[] (merged with note #tags)",
        status: `optional ${CONTENT_STATUSES.join("|")} (default draft)`,
        publish: "optional boolean",
        scheduledAt: "optional future ISO-8601 string when status=scheduled",
        password: "optional string when status=protected",
        posseChannels: "optional { x?, facebook?, zalo?, linkedin? }",
        useAi: "optional boolean — expand note outline using site AI config",
        language: "optional language hint when useAi=true",
        tone: "optional tone hint when useAi=true",
        instructions: "optional extra editorial instructions when useAi=true",
        archiveNote: "optional boolean — archive source note after creating content",
      },
      response: "201 Content (+ sourceMemoId)",
    },
    {
      method: "GET",
      path: "/notes/spaces",
      mcpTool: "list_note_spaces",
      scope: "notes:read",
      summary: "List all note spaces with counts and lock states (also /memos/spaces).",
      response: "{ spaces, unspacedCount, total, stats }",
    },
    {
      method: "POST",
      path: "/notes/spaces",
      mcpTool: "manage_note_space",
      scope: "notes:write",
      summary: "Create, lock/unlock, rename, merge, or delete note spaces (also /memos/spaces).",
      body: {
        action: "required: create|set_locked|rename|merge|delete",
        name: "required for create",
        locked: "optional boolean for create; required boolean for set_locked",
        oldName: "required for rename",
        newName: "required for rename",
        sourceName: "required for merge",
        targetName: "required for merge",
        spaceName: "required for set_locked|delete",
        deleteNotes: "optional boolean for delete (default false, keeps notes unspaced)",
        confirm: "required true for merge and delete",
      },
      required: ["action"],
      response: "{ ok: true, spaces, unspacedCount, stats }",
    },
    {
      method: "GET",
      path: "/notes/attachments",
      mcpTool: "list_note_attachments",
      scope: "notes:read",
      summary:
        "List attachments referenced across notes and unused uploads (also /memos/attachments).",
      query: {
        tag: "optional",
        space: "optional",
        date: "optional YYYY-MM-DD",
        filter: "optional comma-separated flags: pinned,tasks",
        category: "optional media|audio|documents",
        unused: "optional true",
      },
      response: "{ items, counts, viewStats }",
    },
    // ── Content & Publishing ───────────────────────────────────────────────────
    {
      method: "GET",
      path: "/content",
      mcpTool: "list_content",
      scope: "content:read",
      summary: "List CMS content items",
      query: {
        type: `optional: ${CONTENT_TYPES.join("|")}`,
        status: `optional: ${CONTENT_STATUSES.join("|")}|published`,
        tag: "optional tag slug or name",
        q: "optional search text (min 2 chars)",
        limit: "optional 1–200",
        offset: "optional >= 0",
      },
      response: "{ items: Content[] }",
    },
    {
      method: "GET",
      path: "/content/search",
      mcpTool: "search_content",
      scope: "content:read",
      summary: "Agent search across primary & translated content (drafts + published).",
      query: {
        q: "required, min 2 chars",
        type: `optional: ${CONTENT_TYPES.join("|")}`,
        status: `optional: all|${CONTENT_STATUSES.join("|")}|published (default all)`,
        limit: "optional: 1–100 (default 25)",
      },
      required: ["q"],
      defaults: { status: "all", limit: 25 },
      response: "{ results: SearchHit[] }",
    },
    {
      method: "GET",
      path: "/content/:id",
      mcpTool: "get_content",
      scope: "content:read",
      summary:
        "Get one content item by UUID (includes translations, media gallery, cover, aliases).",
      response: "Content",
    },
    {
      method: "POST",
      path: "/content",
      mcpTool: "create_content",
      scope: "content:write",
      summary: "Create content (draft by default)",
      body: {
        title:
          "string — required except quote (optional author) and link/video when externalUrl is set (auto-fetched)",
        type: `optional: ${CONTENT_TYPES.join("|")} (default post)`,
        slug: "optional; auto-derived from quote content (for quote) or title if omitted",
        summary:
          "optional string — for quote, optional Markdown description/notes (expandable on /quotes/<slug>, shown by default in Quick Reader); for link, auto-fetched if omitted",
        body: "optional Markdown (required for quote — the quote content itself; default empty otherwise)",
        seoTitle: "optional string|null",
        seoDescription: "optional string|null",
        externalUrl: "required for link/video; page is fetched for title/summary/cover",
        coverMediaAssetId: "optional media asset UUID (auto-set from og:image for link/video)",
        mediaIds: "optional media UUID[] for image gallery items",
        posseChannels: "optional { x?, facebook?, zalo?, linkedin? }",
        tagNames: "optional string[]",
        publish: "optional boolean — if true, publish immediately after create",
        status: `optional: ${CONTENT_STATUSES.join("|")} (default draft)`,
        password: "optional string — required if status is protected",
        scheduledAt: "optional future ISO-8601 string — required if status is scheduled",
        primaryLanguage: "optional string — default 'vi'",
        allowedLanguages: "optional string[] — default ['vi', 'en', 'zh']",
        languageFallbacks: "optional object map — e.g. { 'zh': 'en' }",
        translations:
          "optional array of { locale, title, summary?, body?, seoTitle?, seoDescription? }",
      },
      defaults: { type: "post", body: "", publish: false },
      response: "201 Content (+ optional unfurlWarnings[], posse?)",
    },
    {
      method: "PATCH",
      path: "/content/:id",
      mcpTool: "update_content",
      scope: "content:write",
      summary: "Update content fields, gallery media, POSSE channels, status, or translations.",
      body: {
        title: "optional string (may be empty for quote to clear author)",
        summary: "optional string|null (Markdown description/notes for quote)",
        body: "optional Markdown",
        seoTitle: "optional string|null",
        seoDescription: "optional string|null",
        externalUrl: "optional string|null",
        coverMediaAssetId: "optional string|null",
        mediaIds: "optional media UUID[]",
        posseChannels: "optional { x?, facebook?, zalo?, linkedin? } | null",
        slug: "optional string",
        keepPreviousSlug: "optional boolean — save previous slug as 301 alias when renaming slug",
        type: `optional: ${CONTENT_TYPES.join("|")}`,
        status: `optional: ${CONTENT_STATUSES.join("|")}`,
        scheduledAt: "optional future ISO-8601 string when status=scheduled",
        password: "optional string when status=protected",
        tagNames: "optional string[]",
        unfurl: "optional boolean — re-fetch externalUrl into empty title/summary/cover",
        primaryLanguage: "optional string",
        allowedLanguages: "optional string[]",
        languageFallbacks: "optional object map",
        translations:
          "optional array of { locale, title, summary?, body?, seoTitle?, seoDescription? }",
      },
      response: "Content (+ optional unfurlWarnings[])",
    },
    {
      method: "POST",
      path: "/content/:id/publish",
      mcpTool: "publish_content",
      scope: "content:write",
      summary:
        "Set visibility status, schedule, or toggle publish (triggers POSSE when becoming public).",
      body: {
        published: "optional boolean",
        status: `optional: ${CONTENT_STATUSES.join("|")}`,
        password: "optional string — required if setting protected without existing password",
        scheduledAt: "optional future ISO-8601 string — required if status=scheduled",
        posseChannels: "optional { x?, facebook?, zalo?, linkedin? } | null",
      },
      response: "Content (+ optional posse)",
    },
    {
      method: "PUT",
      path: "/content/:id/translations/:locale",
      mcpTool: "upsert_translation",
      scope: "content:write",
      summary: "Create or update one translation locale without touching other locales.",
      body: {
        title: "required non-empty string (optional author for quote)",
        summary: "optional string|null (Markdown description/notes for quote)",
        body: "optional Markdown (required quote content for quote)",
        seoTitle: "optional string|null",
        seoDescription: "optional string|null",
      },
      required: [],
      response: "{ translation: Translation }",
    },
    {
      method: "DELETE",
      path: "/content/:id/translations/:locale",
      mcpTool: "delete_translation",
      scope: "content:write",
      summary: "Delete one translation locale.",
      body: { confirm: "required true (or ?confirm=true)" },
      required: ["confirm"],
      response: "{ deleted: true, contentItemId, locale }",
    },
    {
      method: "DELETE",
      path: "/content/:id/aliases/:aliasId",
      scope: "content:write",
      summary: "Delete a 301 slug alias for a content item.",
      body: { confirm: "required true (or ?confirm=true)" },
      required: ["confirm"],
      response: "{ deleted: true, id }",
    },
    {
      method: "DELETE",
      path: "/content/:id",
      mcpTool: "delete_content",
      scope: "content:write",
      summary: "Delete content permanently.",
      body: { confirm: "required true (also accepted as ?confirm=true)" },
      required: ["confirm"],
      response: "{ deleted: true, id }",
    },
    {
      method: "GET",
      path: "/content/check-slug",
      mcpTool: "check_slug",
      scope: "content:read",
      summary: "Check slug availability",
      query: {
        slug: "required",
        excludeId: "optional UUID when renaming an existing item",
      },
      required: ["slug"],
      response: "{ ok: true, slug } | { ok: false, conflict: { reason, slug, ... } }",
    },
    // ── Pages ──────────────────────────────────────────────────────────────────
    {
      method: "GET",
      path: "/pages",
      mcpTool: "list_pages",
      scope: "pages:read",
      summary: "List configurable site pages",
      response: "{ pages: [{ key, path, title, locales, updatedAt }] }",
    },
    {
      method: "GET",
      path: "/pages/:key",
      mcpTool: "get_page",
      scope: "pages:read",
      summary: "Get page by key (one locale or all)",
      query: { locale: `optional: ${LOCALES.join("|")} — omit for all locales` },
      response: "with locale: { page }; without: { pages: [...] }",
      notes: [`key ∈ ${PAGE_KEYS.join("|")}`],
    },
    {
      method: "PATCH",
      path: "/pages/:key",
      mcpTool: "update_page",
      scope: "pages:write",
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
    },
    // ── Media ──────────────────────────────────────────────────────────────────
    {
      method: "GET",
      path: "/media",
      mcpTool: "list_media",
      scope: "media:read",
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
    },
    {
      method: "POST",
      path: "/media",
      mcpTool: "upload_media",
      scope: "media:write",
      summary: "Upload a file",
      contentType: "multipart/form-data",
      body: {
        file: "required File field named file (max 10 MB)",
        tags: "optional comma-separated media tags",
      },
      required: ["file"],
      response: "201 Media (includes cdnUrl)",
    },
    {
      method: "POST",
      path: "/media/import-url",
      mcpTool: "import_media_url",
      scope: "media:write",
      summary: "Import a remote image URL into Cloudflare R2 media library.",
      body: { url: "required image URL" },
      required: ["url"],
      response: "201 Media",
    },
    {
      method: "GET",
      path: "/media/:id",
      mcpTool: "get_media",
      scope: "media:read",
      summary: "Get details, tags, and content usage for one media asset.",
      response: "Media",
    },
    {
      method: "PATCH",
      path: "/media/:id",
      mcpTool: "update_media",
      scope: "media:write",
      summary: "Rename media filename (updates R2 + references) and/or update media tags.",
      body: {
        filename: "optional new filename",
        tagNames: "optional string[] (replaces tags)",
        action: "optional add|remove (pair with tag)",
        tag: "optional tag name (pair with action)",
      },
      response: "Media",
    },
    {
      method: "DELETE",
      path: "/media/:id",
      mcpTool: "delete_media",
      scope: "media:write",
      summary: "Delete media",
      body: { confirm: "required true (or ?confirm=true)" },
      required: ["confirm"],
      response: "{ deleted: true, id }",
    },
    // ── Tags & Comments ────────────────────────────────────────────────────────
    {
      method: "GET",
      path: "/tags",
      mcpTool: "list_tags",
      scope: "tags:read",
      summary: "List tags with slugs and post counts",
      response: "{ items: [{ id, name, slug, count, createdAt }] }",
    },
    {
      method: "POST",
      path: "/tags",
      mcpTool: "create_tag",
      scope: "tags:write",
      summary: "Create a tag",
      body: { name: "required string" },
      required: ["name"],
      response: "201 { id, name, slug, createdAt }",
    },
    {
      method: "PATCH",
      path: "/tags/:id",
      mcpTool: "update_tag",
      scope: "tags:write",
      summary: "Rename a tag",
      body: { name: "required string" },
      required: ["name"],
      response: "{ id, name, slug, createdAt }",
    },
    {
      method: "DELETE",
      path: "/tags/:id",
      mcpTool: "delete_tag",
      scope: "tags:write",
      summary: "Delete a tag",
      body: { confirm: "required true (or ?confirm=true)" },
      required: ["confirm"],
      response: "{ deleted: true, id }",
    },
    {
      method: "GET",
      path: "/comments",
      mcpTool: "list_comments",
      scope: "comments:read",
      summary: "List comments for moderation",
      query: { status: "optional: pending|approved|spam" },
      response: "{ items: Comment[] }",
    },
    {
      method: "POST",
      path: "/comments/:id/moderate",
      mcpTool: "moderate_comment",
      scope: "comments:write",
      summary: "Moderate a comment",
      body: { action: "required: approve|reject|spam" },
      required: ["action"],
      response: "{ id, action }",
    },
    {
      method: "DELETE",
      path: "/comments/:id",
      mcpTool: "delete_comment",
      scope: "comments:write",
      summary: "Permanently delete a comment",
      body: { confirm: "required true (or ?confirm=true)" },
      required: ["confirm"],
      response: "{ deleted: true, id }",
    },
    // ── Site Admin, AI, Reserved Paths, Analytics, Settings, POSSE ────────────
    {
      method: "GET",
      path: "/reserved-paths",
      mcpTool: "list_reserved_paths",
      scope: "site:read",
      summary: "List reserved URL slugs/paths.",
      response: "{ items: [{ id, path, note, createdAt }] }",
    },
    {
      method: "POST",
      path: "/reserved-paths",
      mcpTool: "create_reserved_path",
      scope: "site:write",
      summary: "Reserve a slug/path so posts cannot use it.",
      body: { path: "required slug", note: "optional string" },
      required: ["path"],
      response: "201 { id, path, note, createdAt }",
    },
    {
      method: "PATCH",
      path: "/reserved-paths/:id",
      mcpTool: "update_reserved_path",
      scope: "site:write",
      summary: "Update a reserved path.",
      body: { path: "required slug", note: "optional string|null" },
      required: ["path"],
      response: "{ id, path, note, createdAt }",
    },
    {
      method: "DELETE",
      path: "/reserved-paths/:id",
      mcpTool: "delete_reserved_path",
      scope: "site:write",
      summary: "Delete a reserved path.",
      body: { confirm: "required true (or ?confirm=true)" },
      required: ["confirm"],
      response: "{ deleted: true, id }",
    },
    {
      method: "GET",
      path: "/prompts",
      mcpTool: "list_prompts",
      scope: "site:read",
      summary: "List customizable AI system prompts.",
      response: "{ prompts: [{ key, name, description, prompt, defaultPrompt, updatedAt }] }",
    },
    {
      method: "PATCH",
      path: "/prompts/:key",
      mcpTool: "update_prompt",
      scope: "site:write",
      summary: "Update a system prompt or restore its default.",
      body: { prompt: "string (or pass restore: true)" },
      response: "{ prompt }",
    },
    {
      method: "POST",
      path: "/ai/generate",
      scope: "content:write",
      summary: "Generate an article draft using the site's configured AI provider & prompt.",
      body: {
        topic: "required string",
        language: "optional",
        tone: "optional",
        outline: "optional",
      },
      required: ["topic"],
      response: "{ draft: { title, summary, body, tags } }",
    },
    {
      method: "POST",
      path: "/ai/improve",
      scope: "content:write",
      summary: "Polish an article draft & generate SEO metadata via site AI.",
      body: { title: "optional", summary: "optional", body: "optional", instructions: "optional" },
      response: "{ improved }",
    },
    {
      method: "POST",
      path: "/ai/translate",
      scope: "content:write",
      summary: "Translate an article into targetLocale via site AI.",
      body: {
        sourceTitle: "required",
        sourceSummary: "optional",
        sourceBody: "required",
        sourceLocale: "optional (default vi)",
        targetLocale: "required",
      },
      required: ["sourceTitle", "sourceBody", "targetLocale"],
      response: "{ translation }",
    },
    {
      method: "POST",
      path: "/unfurl",
      mcpTool: "unfurl_url",
      scope: "content:read|notes:read|site:read",
      summary: "Fetch Open Graph title, description, and import cover image from an external URL.",
      body: { url: "required http(s) URL" },
      required: ["url"],
      response: "{ title, description, imageAsset, finalUrl }",
    },
    {
      method: "GET",
      path: "/analytics",
      mcpTool: "get_analytics",
      scope: "site:read",
      summary: "Get article view & trending analytics from Google Analytics.",
      query: { range: "optional e.g. 7daysAgo|30daysAgo|90daysAgo" },
      response: "{ range, stats }",
    },
    {
      method: "GET",
      path: "/settings",
      mcpTool: "get_settings",
      scope: "site:read",
      summary: "Get non-secret site settings (Google Analytics ID, AI endpoint & model).",
      response: "{ googleAnalyticsId, ai: { endpoint, model, hasApiKey } }",
    },
    {
      method: "PATCH",
      path: "/settings",
      mcpTool: "update_settings",
      scope: "site:write",
      summary: "Update site settings (googleAnalyticsId, aiEndpoint, aiModel).",
      body: {
        googleAnalyticsId: "optional string|null",
        aiEndpoint: "optional string|null",
        aiModel: "optional string|null",
      },
      response: "{ googleAnalyticsId, ai }",
    },
    {
      method: "GET",
      path: "/posse/status",
      mcpTool: "get_posse_status",
      scope: "site:read",
      summary: "Check configured POSSE social cross-posting channels and dry-run state.",
      response: "{ dryRun, channels }",
    },
    {
      method: "POST",
      path: "/posse/verify",
      mcpTool: "verify_posse",
      scope: "site:write",
      summary: "Verify POSSE channel configuration (or live connectivity).",
      body: { channel: "optional x|facebook|zalo|linkedin|all", mode: "optional check|live" },
      response: "{ mode, results }",
    },
  ]

  const shapes = {
    Memo: {
      id: "uuid",
      content: "markdown string",
      visibility: "private|protected|public",
      hasPassword: "boolean",
      isPinned: "boolean",
      isArchived: "boolean",
      space: "string|null",
      tags: "string[]",
      tasks: "[{ index, text, completed }]",
      taskSummary:
        "{ total, completed, pending, isTask, status, isCompleted, isOverdue, bucket, dueAt, priority }",
      taskMeta:
        "{ enabled?, status?, dueAt?, dueHasTime?, scheduledAt?, priority?, completedAt? } | null",
      geo: "{ lat?, lng?, label?, address?, mapUrl?, accuracyMeters? } | null",
      customMeta: "Record<string, string | number | boolean | null> | null",
      metadata: "object|null",
      url: "public URL when visibility != private, else null",
      dashUrl: "admin workspace URL",
      createdAt: "ISO string",
      updatedAt: "ISO string",
    },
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
      mediaIds: "uuid[] (on get/create/patch)",
      status: CONTENT_STATUSES.join("|"),
      hasPassword: "boolean",
      publishedAt: "ISO string|null",
      scheduledAt: "ISO string|null",
      posseChannels: "{ x?, facebook?, zalo?, linkedin? } | null",
      primaryLanguage: "string (e.g. 'vi')",
      allowedLanguages: "string[]",
      languageFallbacks: "Record<string, string>",
      translations: "Translation[] (present on get/create/patch)",
      aliases: "[{ id, slug, createdAt }] (present on get/patch)",
      createdAt: "ISO string",
      updatedAt: "ISO string",
      tagNames: "string[]",
      url: "public URL",
      previewUrl: "preview URL when non-public, else null",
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
      "...": "Content fields",
      bodyTruncated: "boolean",
      bodyLength: "number (full body length)",
    },
    Media: {
      id: "uuid",
      filename: "string",
      mime: "string",
      size: "number",
      cdnUrl: "string — embed this in Markdown",
      thumbnailUrl: "string|null",
      tagNames: "string[]",
      usage: "[{ contentId, title, slug, role }]",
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
      contentSlug: "string|null",
      body: "string",
      status: "pending|approved|spam",
      autoApproved: "boolean",
      createdAt: "ISO string",
      commentor: "object",
    },
  }

  const examples = {
    createAndUpdateNote: {
      step1: `POST ${apiBase}/notes  {"content":"Research #ai\\n- [ ] Test agent API","space":"Ideas"}`,
      step2: `PATCH ${apiBase}/notes/<id>  {"taskIndex":0,"taskCompleted":true}`,
      step3: `POST ${apiBase}/notes/<id>/promote  {"type":"article","useAi":false}`,
    },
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
    translateOneLocale: {
      request: `PUT ${apiBase}/content/<id>/translations/en`,
      body: {
        title: "Working notes",
        summary: "Draft for review",
        body: "# Working notes\n\nEnglish version.",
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

**You are looking at the entrypoint.** Use this document + the JSON fields on this response (and \`${apiBase}/openapi.json\`) before any mutation.

## Bootstrap & Auth

1. Base URL: \`${apiBase}\`
2. Create an API Token in \`${origin}/dash/tokens\` (or \`${origin}/dash/\`), or use \`MANAGEMENT_API_TOKEN\`.
3. Auth on every request: \`Authorization: Bearer <token>\` (or \`X-API-Key: <token>\`).
4. Scoped tokens enforce least privilege (\`notes:read\`, \`notes:write\`, \`content:read\`, \`content:write\`, \`media:*\`, \`pages:*\`, \`tags:*\`, \`comments:*\`, \`site:*\`, or \`*\` for full access). Missing scope → \`403\`; wrong/expired token → \`401\`; no tokens configured → \`503\`.
5. Public discovery: \`${origin}/llms.txt\`. Public posts/notes also return Markdown on \`Accept: text/markdown\` or \`?format=md\`.

## Notes (Memos) — AI-Friendly Workflow

- List/filter notes: \`GET ${apiBase}/notes\` (alias \`/memos\`) with \`tag\`, \`space\`, \`search\`/\`q\`, \`date\`, \`month\`, \`visibility\`, \`filter\` (\`pinned,tasks,geo\`), \`includeArchived\`.
- Create note: \`POST ${apiBase}/notes\` with \`{ content, visibility?, password?, isPinned?, space?, metadata? }\`.
- Read single note: \`GET ${apiBase}/notes/:id\`.
- Edit, append, pin, archive, or toggle checklist item in-place: \`PATCH ${apiBase}/notes/:id\` (e.g. \`{ taskIndex: 0, taskCompleted: true }\` or \`{ appendContent: "..." }\`).
- Spaces & attachments: \`GET|POST ${apiBase}/notes/spaces\`, \`GET ${apiBase}/notes/attachments\`.
- Promote note to CMS article/post draft: \`POST ${apiBase}/notes/:id/promote\` (supports \`useAi: true\`).

## Content & Publishing

Types: \`${CONTENT_TYPES.join("`, `")}\`. Statuses: \`${CONTENT_STATUSES.join("`, `")}\`. Bodies are Markdown.

- Search first: \`GET ${apiBase}/content/search?q=…\` (includes drafts + translations).
- Create defaults to \`draft\` unless \`publish: true\` or \`status\`. Supports \`mediaIds\`, \`posseChannels\`, \`scheduledAt\`, \`password\`, and \`translations\`.
- Update individual translation locale safely: \`PUT|DELETE ${apiBase}/content/:id/translations/:locale\`.
- Publish/schedule/unpublish: \`POST ${apiBase}/content/:id/publish\`.

## Media, Tags, Pages, Comments & Site Admin

- Media: \`GET|POST ${apiBase}/media\`, \`POST ${apiBase}/media/import-url\`, \`GET|PATCH|DELETE ${apiBase}/media/:id\`.
- Tags: \`GET|POST ${apiBase}/tags\`, \`PATCH|DELETE ${apiBase}/tags/:id\`.
- Pages: \`GET ${apiBase}/pages\`, \`GET|PATCH ${apiBase}/pages/:key\` (\`about|now|features|legal|affiliate\`).
- Comments: \`GET ${apiBase}/comments\`, \`POST ${apiBase}/comments/:id/moderate\`, \`DELETE ${apiBase}/comments/:id\`.
- Reserved Paths: \`GET|POST ${apiBase}/reserved-paths\`, \`PATCH|DELETE ${apiBase}/reserved-paths/:id\`.
- Site & AI: \`GET ${apiBase}/overview\`, \`GET ${apiBase}/analytics\`, \`GET|PATCH ${apiBase}/settings\`, \`GET ${apiBase}/prompts\`, \`PATCH ${apiBase}/prompts/:key\`, \`POST ${apiBase}/ai/{generate|improve|translate}\`, \`POST ${apiBase}/unfurl\`, \`GET ${apiBase}/posse/status\`, \`POST ${apiBase}/posse/verify\`.

## Guardrails

- Prefer draft → review → publish.
- Deletes (and space merges) require \`{"confirm":true}\` (or \`?confirm=true\`).
- Never invent UUIDs — resolve via list/search first.
- Do not use public \`/api/search.json\` for admin work.
`

  return {
    version: AGENT_HELP_VERSION,
    site: origin,
    apiBase,
    openApiUrl: `${apiBase}/openapi.json`,
    llmsTxtUrl: `${origin}/llms.txt`,
    bootstrap: {
      firstCall: "GET /api/agent/help",
      openApi: "GET /api/agent/openapi.json",
      requiresAuth: true,
      tokenDashboard: `${origin}/dash/tokens`,
      clientEnv: ["APP_URL", "MANAGEMENT_API_TOKEN"],
      authHeader: "Authorization: Bearer <api-token>",
      startHere: true,
    },
    auth: {
      headers: ["Authorization: Bearer <token>", "X-API-Key: <token>"],
      dashboardTokens: `${origin}/dash/tokens`,
      envFallback: "MANAGEMENT_API_TOKEN",
      failClosed: "503 when no dashboard API tokens exist and MANAGEMENT_API_TOKEN is unset",
      unauthorized: "401 on wrong/expired/missing bearer",
      forbidden: "403 when token lacks required scope",
    },
    workflow: [
      "ALWAYS call GET /api/agent/help (or MCP get_help) first",
      "Use /notes (or /memos) endpoints for personal notes, tasks, spaces, and attachments",
      "Use POST /notes/:id/promote to turn notes into CMS article drafts",
      "Search content before update/delete/publish",
      "Prefer draft → review → publish",
      "Require confirm:true for deletes and space merges",
      "Never invent UUIDs",
    ],
    contentTypes: [...CONTENT_TYPES],
    contentStatuses: [...CONTENT_STATUSES],
    pageKeys: [...PAGE_KEYS],
    locales: [...LOCALES],
    endpoints,
    shapes,
    examples,
    capabilities: {
      notes: {
        aliases: ["/notes", "/memos"],
        endpoints: endpoints
          .filter((e) => e.path.startsWith("/notes"))
          .map((e) => `${e.method} ${e.path}`),
      },
      content: {
        types: [...CONTENT_TYPES],
        statuses: [...CONTENT_STATUSES],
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
      site: {
        endpoints: endpoints
          .filter(
            (e) =>
              e.path.startsWith("/overview") ||
              e.path.startsWith("/analytics") ||
              e.path.startsWith("/settings") ||
              e.path.startsWith("/prompts") ||
              e.path.startsWith("/reserved-paths") ||
              e.path.startsWith("/posse") ||
              e.path.startsWith("/ai") ||
              e.path.startsWith("/unfurl"),
          )
          .map((e) => `${e.method} ${e.path}`),
      },
      help: {
        endpoints: ["GET /help", "GET /openapi.json"],
      },
    },
    guardrails: [
      "Creates default to draft unless publish:true",
      "Deletes and space merges require confirm:true (body or ?confirm=true)",
      "Never invent note/content/media/tag/comment IDs (UUIDs)",
      "Do not use public /api/search.json for admin work",
      "This help document is read-only",
      "Ask the operator before deleting published content, notes, or media",
    ],
    markdown,
  }
}
