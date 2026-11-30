#!/usr/bin/env bun
/**
 * anh.pw MCP server — wraps /api/agent/* for Cursor and other hosts.
 * Tool schemas are registered with a typed wrapper to avoid Zod+SDK deep instantiation errors.
 */
import { readFile } from "node:fs/promises"
import { basename } from "node:path"
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { z } from "zod"
import { AgentApiError, type AgentClient, createAgentClient } from "./client"

type ToolResult = {
  content: Array<{ type: "text"; text: string }>
  isError?: boolean
}

type ToolHandler = (args: Record<string, unknown>) => Promise<ToolResult>

function textResult(data: unknown): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  }
}

function errorResult(error: unknown): ToolResult {
  if (error instanceof AgentApiError) {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            { error: error.message, status: error.status, body: error.body },
            null,
            2,
          ),
        },
      ],
      isError: true,
    }
  }
  const message = error instanceof Error ? error.message : String(error)
  return {
    content: [{ type: "text", text: JSON.stringify({ error: message }, null, 2) }],
    isError: true,
  }
}

function str(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key]
  return typeof value === "string" ? value : undefined
}

function bool(args: Record<string, unknown>, key: string): boolean | undefined {
  const value = args[key]
  return typeof value === "boolean" ? value : undefined
}

function strArray(args: Record<string, unknown>, key: string): string[] | undefined {
  const value = args[key]
  if (!Array.isArray(value)) return undefined
  return value.map((v) => String(v))
}

function registerTool(
  server: McpServer,
  name: string,
  description: string,
  inputSchema: Record<string, z.ZodTypeAny>,
  handler: ToolHandler,
): void {
  // Cast avoids TS2589 (excessively deep instantiation) with Zod + MCP SDK generics.
  ;(
    server.registerTool as (
      n: string,
      c: object,
      cb: (a: Record<string, unknown>) => unknown,
    ) => void
  )(name, { description, inputSchema }, handler)
}

function registerTools(server: McpServer, api: AgentClient): void {
  registerTool(
    server,
    "list_content",
    "List anh.pw content items. Filter by type and/or status (draft|scheduled|public|unlisted|protected|published).",
    {
      type: z.enum(["post", "article", "image", "link", "code", "video", "quote"]).optional(),
      status: z
        .enum(["draft", "scheduled", "public", "unlisted", "protected", "published"])
        .optional(),
    },
    async (args) => {
      try {
        return textResult(
          await api.listContent({ type: str(args, "type"), status: str(args, "status") }),
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "search_content",
    "Agent workflow search on anh.pw (not public UI search). Returns actionable admin payloads: id, type, slug, title, status, summary, body (generous; bodyTruncated if cut), tagNames, externalUrl, dates, url. Searches drafts+published by default so you can update/delete/publish without guessing.",
    {
      q: z.string().min(2).describe("Search query (min 2 characters)"),
      type: z
        .enum(["post", "article", "image", "link", "code", "video", "quote"])
        .optional()
        .describe("Optional content type filter"),
      status: z
        .enum(["all", "draft", "scheduled", "public", "unlisted", "protected", "published"])
        .optional()
        .describe("Default all (includes drafts)"),
      limit: z.number().int().min(1).max(100).optional().describe("Max results (default 25)"),
    },
    async (args) => {
      try {
        const q = str(args, "q")
        if (!q || q.length < 2) return errorResult(new Error("q must be at least 2 characters"))
        const limit = typeof args.limit === "number" ? args.limit : undefined
        return textResult(
          await api.searchContent({
            q,
            type: str(args, "type"),
            status: str(args, "status"),
            limit: limit !== undefined ? String(limit) : undefined,
          }),
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "get_content",
    "Get a single anh.pw content item by id.",
    { id: z.string().uuid() },
    async (args) => {
      try {
        const id = str(args, "id")
        if (!id) return errorResult(new Error("id is required"))
        return textResult(await api.getContent(id))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  const translationSchema = z.object({
    locale: z.string().describe("Locale code, e.g. 'en', 'zh', 'vi'"),
    title: z.string().min(1).describe("Translated title"),
    summary: z.string().nullable().optional().describe("Translated summary"),
    body: z.string().optional().describe("Translated Markdown body"),
    seoTitle: z.string().nullable().optional(),
    seoDescription: z.string().nullable().optional(),
  })

  registerTool(
    server,
    "create_content",
    "Create anh.pw content. Defaults to draft unless publish=true. Types: post, article, image, link, code, video, quote. Body is Markdown. Supports multilingual content via primaryLanguage and translations array.",
    {
      type: z.enum(["post", "article", "image", "link", "code", "video", "quote"]).optional(),
      title: z
        .string()
        .min(1)
        .optional()
        .describe(
          "Required except for link/video when externalUrl is set (auto-fetched from the page).",
        ),
      body: z.string().optional(),
      summary: z
        .string()
        .optional()
        .describe("Optional. For links, auto-fetched from the page if omitted."),
      seoTitle: z.string().nullable().optional(),
      seoDescription: z.string().nullable().optional(),
      slug: z.string().optional(),
      externalUrl: z
        .string()
        .optional()
        .describe("Required for link/video. Server fetches OG/meta for title, summary, cover."),
      coverMediaAssetId: z.string().uuid().optional(),
      tagNames: z.array(z.string()).optional(),
      publish: z
        .boolean()
        .optional()
        .describe("If true, publish immediately. Prefer false (draft) unless asked."),
      status: z
        .enum(["draft", "scheduled", "public", "unlisted", "protected"])
        .optional()
        .describe(
          "Visibility status: draft | scheduled | public | unlisted | protected (default: draft)",
        ),
      password: z.string().optional().describe("Password for protected content"),
      scheduledAt: z
        .string()
        .optional()
        .describe("ISO-8601 publish date/time in the future when status is scheduled"),
      primaryLanguage: z.string().optional().describe("Primary content language (default: 'vi')."),
      allowedLanguages: z.array(z.string()).optional().describe("Allowed display languages."),
      languageFallbacks: z
        .record(z.string(), z.string())
        .optional()
        .describe("Per-language fallback mapping, e.g. { 'zh': 'en' }."),
      translations: z
        .array(translationSchema)
        .optional()
        .describe("Translations for other languages."),
    },
    async (args) => {
      try {
        return textResult(
          await api.createContent({
            type: str(args, "type") ?? "post",
            title: str(args, "title"),
            body: str(args, "body"),
            summary: str(args, "summary"),
            seoTitle: str(args, "seoTitle"),
            seoDescription: str(args, "seoDescription"),
            slug: str(args, "slug"),
            externalUrl: str(args, "externalUrl"),
            coverMediaAssetId: str(args, "coverMediaAssetId"),
            tagNames: strArray(args, "tagNames"),
            publish: bool(args, "publish") ?? false,
            status: str(args, "status"),
            password: str(args, "password"),
            scheduledAt: str(args, "scheduledAt"),
            primaryLanguage: str(args, "primaryLanguage"),
            allowedLanguages: strArray(args, "allowedLanguages"),
            languageFallbacks:
              typeof args.languageFallbacks === "object" && args.languageFallbacks !== null
                ? (args.languageFallbacks as Record<string, string>)
                : undefined,
            translations: Array.isArray(args.translations) ? args.translations : undefined,
          }),
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "update_content",
    "Update fields on an existing anh.pw content item. Supports multilingual content via primaryLanguage, allowedLanguages, languageFallbacks, and translations array.",
    {
      id: z.string().uuid(),
      title: z.string().optional(),
      body: z.string().optional(),
      summary: z.string().nullable().optional(),
      seoTitle: z.string().nullable().optional(),
      seoDescription: z.string().nullable().optional(),
      slug: z.string().optional(),
      type: z.enum(["post", "article", "image", "link", "code", "video", "quote"]).optional(),
      status: z.enum(["draft", "scheduled", "public", "unlisted", "protected"]).optional(),
      password: z.string().optional().describe("Password for protected content"),
      scheduledAt: z
        .string()
        .nullable()
        .optional()
        .describe("ISO-8601 publish date/time in the future when status is scheduled"),
      externalUrl: z.string().nullable().optional(),
      coverMediaAssetId: z.string().uuid().nullable().optional(),
      tagNames: z.array(z.string()).optional(),
      unfurl: z
        .boolean()
        .optional()
        .describe("Force re-fetch of externalUrl into empty title/summary/cover."),
      primaryLanguage: z.string().optional().describe("Primary content language."),
      allowedLanguages: z.array(z.string()).optional().describe("Allowed display languages."),
      languageFallbacks: z
        .record(z.string(), z.string())
        .optional()
        .describe("Per-language fallback mapping."),
      translations: z
        .array(translationSchema)
        .optional()
        .describe("Translations for other languages."),
    },
    async (args) => {
      try {
        const id = str(args, "id")
        if (!id) return errorResult(new Error("id is required"))
        const patch: Record<string, unknown> = {}
        for (const key of [
          "title",
          "body",
          "summary",
          "seoTitle",
          "seoDescription",
          "slug",
          "type",
          "status",
          "password",
          "scheduledAt",
          "externalUrl",
          "coverMediaAssetId",
          "tagNames",
          "unfurl",
          "primaryLanguage",
          "allowedLanguages",
          "languageFallbacks",
          "translations",
        ] as const) {
          if (key in args) patch[key] = args[key]
        }
        return textResult(await api.updateContent(id, patch))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "publish_content",
    "Publish, unpublish, or set visibility status for an anh.pw content item.",
    {
      id: z.string().uuid(),
      published: z.boolean().optional().describe("true to publish, false to revert to draft"),
      status: z
        .enum(["draft", "scheduled", "public", "unlisted", "protected"])
        .optional()
        .describe("Target status: draft | scheduled | public | unlisted | protected"),
      password: z.string().optional().describe("Password if setting to protected"),
      scheduledAt: z
        .string()
        .optional()
        .describe("ISO-8601 publish date/time in the future when status is scheduled"),
    },
    async (args) => {
      try {
        const id = str(args, "id")
        const published = bool(args, "published")
        const status = str(args, "status")
        const password = str(args, "password")
        const scheduledAt = str(args, "scheduledAt")
        if (!id || (published === undefined && !status)) {
          return errorResult(new Error("id and either published or status are required"))
        }
        return textResult(
          await api.publishContent(id, { published, status, password, scheduledAt }),
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "delete_content",
    "Permanently delete anh.pw content. Requires confirm=true.",
    {
      id: z.string().uuid(),
      confirm: z.literal(true).describe("Must be true to delete"),
    },
    async (args) => {
      if (args.confirm !== true) return errorResult(new Error("confirm must be true"))
      try {
        const id = str(args, "id")
        if (!id) return errorResult(new Error("id is required"))
        return textResult(await api.deleteContent(id))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "check_slug",
    "Check whether a content slug is available on anh.pw.",
    {
      slug: z.string().min(1),
      excludeId: z.string().uuid().optional(),
    },
    async (args) => {
      try {
        const slug = str(args, "slug")
        if (!slug) return errorResult(new Error("slug is required"))
        return textResult(await api.checkSlug(slug, str(args, "excludeId")))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "list_media",
    "List media assets uploaded to anh.pw (R2 / assets.anh.pw). Supports search, type/usage/tag filters, and cursor pagination.",
    {
      q: z.string().optional().describe("Filename search"),
      kind: z.enum(["all", "image", "video", "pdf"]).optional().describe("MIME kind filter"),
      usage: z
        .enum(["all", "used", "unused"])
        .optional()
        .describe("Whether the asset is referenced by content (cover, gallery, or Markdown body)"),
      tag: z.string().optional().describe("Media tag slug filter"),
      limit: z.number().int().min(1).max(100).optional().describe("Page size (default 48)"),
      cursor: z.string().optional().describe("Pagination cursor from previous nextCursor"),
    },
    async (args) => {
      try {
        const limit = typeof args.limit === "number" ? String(args.limit) : str(args, "limit")
        return textResult(
          await api.listMedia({
            q: str(args, "q"),
            kind: str(args, "kind"),
            usage: str(args, "usage"),
            tag: str(args, "tag"),
            limit,
            cursor: str(args, "cursor"),
          }),
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "upload_media",
    "Upload a local image/file to anh.pw media library. Returns cdnUrl to embed in Markdown as ![alt](cdnUrl).",
    {
      path: z.string().describe("Absolute path to a local file"),
      filename: z.string().optional().describe("Optional override for the uploaded filename"),
    },
    async (args) => {
      try {
        const path = str(args, "path")
        if (!path) return errorResult(new Error("path is required"))
        const bytes = await readFile(path)
        const name = str(args, "filename") || basename(path)
        const form = new FormData()
        form.append("file", new Blob([new Uint8Array(bytes)]), name)
        return textResult(await api.uploadMedia(form))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "delete_media",
    "Delete a media asset from anh.pw. Requires confirm=true.",
    {
      id: z.string().uuid(),
      confirm: z.literal(true),
    },
    async (args) => {
      if (args.confirm !== true) return errorResult(new Error("confirm must be true"))
      try {
        const id = str(args, "id")
        if (!id) return errorResult(new Error("id is required"))
        return textResult(await api.deleteMedia(id))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(server, "list_tags", "List all tags on anh.pw.", {}, async () => {
    try {
      return textResult(await api.listTags())
    } catch (error) {
      return errorResult(error)
    }
  })

  registerTool(
    server,
    "create_tag",
    "Create a tag on anh.pw.",
    { name: z.string().min(1) },
    async (args) => {
      try {
        const name = str(args, "name")
        if (!name) return errorResult(new Error("name is required"))
        return textResult(await api.createTag(name))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "delete_tag",
    "Delete a tag by id. Requires confirm=true.",
    {
      id: z.string().uuid(),
      confirm: z.literal(true),
    },
    async (args) => {
      if (args.confirm !== true) return errorResult(new Error("confirm must be true"))
      try {
        const id = str(args, "id")
        if (!id) return errorResult(new Error("id is required"))
        return textResult(await api.deleteTag(id))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "list_comments",
    "List comments for moderation. Optional status filter: pending, approved, spam.",
    {
      status: z.enum(["pending", "approved", "spam"]).optional(),
    },
    async (args) => {
      try {
        return textResult(await api.listComments(str(args, "status")))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "moderate_comment",
    "Approve, reject, or mark a comment as spam.",
    {
      id: z.string().uuid(),
      action: z.enum(["approve", "reject", "spam"]),
    },
    async (args) => {
      try {
        const id = str(args, "id")
        const action = str(args, "action")
        if (!id || (action !== "approve" && action !== "reject" && action !== "spam")) {
          return errorResult(new Error("id and action (approve|reject|spam) are required"))
        }
        return textResult(await api.moderateComment(id, action))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "get_help",
    "ENTRYPOINT: Fetch the live anh.pw agent operating guide (endpoints with request/response schemas, workflows, examples, guardrails). Always call this first before any other anh.pw tool.",
    {},
    async () => {
      try {
        return textResult(await api.getHelp())
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "list_pages",
    "List configurable site pages (about, legal, affiliate) and locale status.",
    {},
    async () => {
      try {
        return textResult(await api.listPages())
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "get_page",
    "Get a site page (about|legal|affiliate). Omit locale to get all locales; pass locale for one.",
    {
      key: z.enum(["about", "legal", "affiliate"]),
      locale: z.enum(["en", "zh", "vi"]).optional(),
    },
    async (args) => {
      try {
        const key = str(args, "key")
        if (!key) return errorResult(new Error("key is required"))
        return textResult(await api.getPage(key, str(args, "locale")))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "update_page",
    "Update a site page locale. Requires locale plus at least one of eyebrow, title, lede, body (Markdown).",
    {
      key: z.enum(["about", "legal", "affiliate"]),
      locale: z.enum(["en", "zh", "vi"]),
      eyebrow: z.string().nullable().optional(),
      title: z.string().optional(),
      lede: z.string().nullable().optional(),
      body: z.string().optional(),
    },
    async (args) => {
      try {
        const key = str(args, "key")
        const locale = str(args, "locale")
        if (!key || !locale) return errorResult(new Error("key and locale are required"))
        const json: Record<string, unknown> = { locale }
        if ("eyebrow" in args) json.eyebrow = args.eyebrow
        if ("title" in args) json.title = args.title
        if ("lede" in args) json.lede = args.lede
        if ("body" in args) json.body = args.body
        return textResult(await api.updatePage(key, json))
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}

async function main() {
  const api = createAgentClient()
  const server = new McpServer({
    name: "anh-pw",
    version: "0.2.0",
  })

  registerTools(server, api)

  const transport = new StdioServerTransport()
  await server.connect(transport)
  console.error(`anh.pw MCP connected (API: ${api.baseUrl})`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
