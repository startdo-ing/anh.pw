#!/usr/bin/env bun
/**
 * anh.pw MCP server — wraps /api/agent/* for Cursor, Claude, and other MCP hosts.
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

function numStr(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key]
  return typeof value === "number" && Number.isFinite(value) ? String(value) : str(args, key)
}

function boolStr(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key]
  if (typeof value === "boolean") return value ? "true" : "false"
  return str(args, key)
}

function buildNoteFilterParam(
  args: Record<string, unknown>,
  allowGeo: boolean,
): string | undefined {
  const tokens = new Set<string>()
  const rawFilter = strArray(args, "filter")
  if (rawFilter) {
    for (const item of rawFilter) {
      const normalized = item.trim().toLowerCase()
      if (normalized) tokens.add(normalized)
    }
  }
  if (bool(args, "onlyPinned")) tokens.add("pinned")
  if (bool(args, "onlyTasks")) tokens.add("tasks")
  if (allowGeo && bool(args, "hasGeo")) tokens.add("geo")
  return tokens.size > 0 ? [...tokens].join(",") : undefined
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
  // ── Discovery & Overview ───────────────────────────────────────────────────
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
    "get_openapi_spec",
    "Fetch the live OpenAPI 3.1 specification for all /api/agent/* endpoints.",
    {},
    async () => {
      try {
        return textResult(await api.getOpenApiSpec())
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "get_overview",
    "Get anh.pw dashboard overview (content counts, pending comments, tags, and recent notes).",
    {},
    async () => {
      try {
        return textResult(await api.getOverview())
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  // ── Notes / Memos ──────────────────────────────────────────────────────────
  registerTool(
    server,
    "list_notes",
    "List personal notes (memos) with optional tag, space, search, date, month, visibility, pinned, task, and archive filters.",
    {
      tag: z.string().optional().describe("Tag name without #"),
      space: z
        .string()
        .optional()
        .describe("Space name (or __UNSPACED__ for notes without a space)"),
      search: z.string().optional().describe("Search substring in note content"),
      date: z.string().optional().describe("YYYY-MM-DD (Asia/Ho_Chi_Minh)"),
      month: z.string().optional().describe("YYYY-MM (Asia/Ho_Chi_Minh)"),
      visibility: z.enum(["all", "private", "protected", "public"]).optional(),
      filter: z
        .array(z.enum(["pinned", "tasks", "geo"]))
        .optional()
        .describe("Filter flags (e.g. ['pinned', 'tasks', 'geo'])"),
      onlyPinned: z.boolean().optional(),
      onlyTasks: z.boolean().optional(),
      taskScope: z
        .enum(["agenda", "today", "week", "month", "completed", "all"])
        .optional()
        .describe("Filter and sort tasks by agenda scope"),
      priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
      hasGeo: z.boolean().optional().describe("Only notes with geo location metadata"),
      includeArchived: z.boolean().optional(),
      includeLockedSpaces: z.boolean().optional(),
      limit: z.number().int().min(1).max(500).optional(),
      offset: z.number().int().min(0).optional(),
    },
    async (args) => {
      try {
        return textResult(
          await api.listNotes({
            tag: str(args, "tag"),
            space: str(args, "space"),
            search: str(args, "search"),
            date: str(args, "date"),
            month: str(args, "month"),
            visibility: str(args, "visibility"),
            filter: buildNoteFilterParam(args, true),
            taskScope: str(args, "taskScope"),
            priority: str(args, "priority"),
            includeArchived: boolStr(args, "includeArchived"),
            includeLockedSpaces: boolStr(args, "includeLockedSpaces"),
            limit: numStr(args, "limit"),
            offset: numStr(args, "offset"),
          }),
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "get_note",
    "Get a single personal note (memo) by UUID, including parsed checklist tasks.",
    { id: z.string().uuid() },
    async (args) => {
      try {
        const id = str(args, "id")
        if (!id) return errorResult(new Error("id is required"))
        return textResult(await api.getNote(id))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "create_note",
    "Create a personal note (memo) in Markdown with inline #tags and optional - [ ] checklist tasks.",
    {
      content: z.string().min(1).describe("Markdown content"),
      visibility: z.enum(["private", "protected", "public"]).optional().describe("Default private"),
      password: z.string().optional().describe("Required if visibility is protected"),
      isPinned: z.boolean().optional(),
      space: z.string().nullable().optional().describe("Space name (auto-created if new)"),
      metadata: z
        .record(z.unknown())
        .optional()
        .describe(
          "Optional structured metadata: task ({ status, dueAt, priority }), geo ({ lat, lng, label }), custom",
        ),
    },
    async (args) => {
      try {
        const payload: Record<string, unknown> = { content: str(args, "content") }
        for (const key of ["visibility", "password", "isPinned", "space", "metadata"] as const) {
          if (key in args) payload[key] = args[key]
        }
        return textResult(await api.createNote(payload))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "update_note",
    "Update a personal note (memo): edit/append content, change visibility/space/pin/archive, or toggle a checklist task in place.",
    {
      id: z.string().uuid(),
      content: z.string().optional().describe("Full replacement Markdown content"),
      appendContent: z
        .string()
        .optional()
        .describe("Markdown text to append to the end of the note"),
      visibility: z.enum(["private", "protected", "public"]).optional(),
      password: z.string().nullable().optional(),
      isPinned: z.boolean().optional(),
      isArchived: z.boolean().optional(),
      space: z.string().nullable().optional(),
      metadata: z
        .record(z.unknown())
        .optional()
        .describe("Structured metadata updates (task, geo, custom); set null to clear a block"),
      taskIndex: z.number().int().min(0).optional().describe("0-based checklist task index"),
      taskCompleted: z.boolean().optional().describe("New completion state for taskIndex"),
    },
    async (args) => {
      try {
        const id = str(args, "id")
        if (!id) return errorResult(new Error("id is required"))
        const patch: Record<string, unknown> = {}
        for (const key of [
          "content",
          "appendContent",
          "visibility",
          "password",
          "isPinned",
          "isArchived",
          "space",
          "metadata",
          "taskIndex",
          "taskCompleted",
        ] as const) {
          if (key in args) patch[key] = args[key]
        }
        return textResult(await api.updateNote(id, patch))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "delete_note",
    "Permanently delete a personal note (memo). Requires confirm=true.",
    {
      id: z.string().uuid(),
      confirm: z.literal(true),
    },
    async (args) => {
      if (args.confirm !== true) return errorResult(new Error("confirm must be true"))
      try {
        const id = str(args, "id")
        if (!id) return errorResult(new Error("id is required"))
        return textResult(await api.deleteNote(id))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "promote_note_to_content",
    "Convert a personal note (memo) into a CMS post/article draft (optionally expanded with site AI).",
    {
      id: z.string().uuid(),
      type: z.enum(["post", "article", "image", "link", "code", "video", "quote"]).optional(),
      title: z.string().optional(),
      slug: z.string().optional(),
      summary: z.string().optional(),
      body: z.string().optional(),
      tagNames: z.array(z.string()).optional(),
      publish: z.boolean().optional(),
      status: z.enum(["draft", "scheduled", "public", "unlisted", "protected"]).optional(),
      scheduledAt: z.string().optional(),
      password: z.string().optional(),
      useAi: z.boolean().optional().describe("Expand note outline into an article using site AI"),
      language: z.string().optional(),
      tone: z.string().optional(),
      instructions: z.string().optional(),
      archiveNote: z.boolean().optional(),
    },
    async (args) => {
      try {
        const id = str(args, "id")
        if (!id) return errorResult(new Error("id is required"))
        const payload: Record<string, unknown> = {}
        for (const key of [
          "type",
          "title",
          "slug",
          "summary",
          "body",
          "tagNames",
          "publish",
          "status",
          "scheduledAt",
          "password",
          "useAi",
          "language",
          "tone",
          "instructions",
          "archiveNote",
        ] as const) {
          if (key in args) payload[key] = args[key]
        }
        return textResult(await api.promoteNote(id, payload))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "list_note_spaces",
    "List all note spaces, note counts, and lock states.",
    {},
    async () => {
      try {
        return textResult(await api.listNoteSpaces())
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "manage_note_space",
    "Create, lock/unlock, rename, merge, or delete note spaces. Merge/delete require confirm=true.",
    {
      action: z.enum(["create", "set_locked", "rename", "merge", "delete"]),
      name: z.string().optional(),
      locked: z.boolean().optional(),
      oldName: z.string().optional(),
      newName: z.string().optional(),
      sourceName: z.string().optional(),
      targetName: z.string().optional(),
      spaceName: z.string().optional(),
      deleteNotes: z.boolean().optional(),
      confirm: z.boolean().optional(),
    },
    async (args) => {
      try {
        return textResult(await api.manageNoteSpace(args))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "list_note_attachments",
    "List files and images referenced across notes as well as unused uploads.",
    {
      tag: z.string().optional(),
      space: z.string().optional(),
      date: z.string().optional(),
      filter: z
        .array(z.enum(["pinned", "tasks"]))
        .optional()
        .describe("Filter flags (e.g. ['pinned', 'tasks'])"),
      onlyPinned: z.boolean().optional(),
      onlyTasks: z.boolean().optional(),
      category: z.enum(["media", "audio", "documents"]).optional(),
      unused: z.boolean().optional(),
    },
    async (args) => {
      try {
        return textResult(
          await api.listNoteAttachments({
            tag: str(args, "tag"),
            space: str(args, "space"),
            date: str(args, "date"),
            filter: buildNoteFilterParam(args, false),
            category: str(args, "category"),
            unused: boolStr(args, "unused"),
          }),
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  // ── Content & Publishing ───────────────────────────────────────────────────
  registerTool(
    server,
    "list_content",
    "List anh.pw content items. Filter by type, status, tag, search text, limit, or offset.",
    {
      type: z.enum(["post", "article", "image", "link", "code", "video", "quote"]).optional(),
      status: z
        .enum(["draft", "scheduled", "public", "unlisted", "protected", "published"])
        .optional(),
      tag: z.string().optional(),
      q: z.string().optional(),
      limit: z.number().int().min(1).max(200).optional(),
      offset: z.number().int().min(0).optional(),
    },
    async (args) => {
      try {
        return textResult(
          await api.listContent({
            type: str(args, "type"),
            status: str(args, "status"),
            tag: str(args, "tag"),
            q: str(args, "q"),
            limit: numStr(args, "limit"),
            offset: numStr(args, "offset"),
          }),
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "search_content",
    "Agent workflow search on anh.pw (not public UI search). Searches primary and translated fields across drafts+published.",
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
        return textResult(
          await api.searchContent({
            q,
            type: str(args, "type"),
            status: str(args, "status"),
            limit: numStr(args, "limit"),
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
    "Get a single anh.pw content item by id (includes translations, gallery media, cover, and aliases).",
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
    title: z
      .string()
      .optional()
      .describe("Translated title (for quote: optional author)"),
    summary: z
      .string()
      .nullable()
      .optional()
      .describe("Translated summary (for quote: optional Markdown description/notes)"),
    body: z
      .string()
      .optional()
      .describe("Translated Markdown body (for quote: required quote content)"),
    seoTitle: z.string().nullable().optional(),
    seoDescription: z.string().nullable().optional(),
  })

  const posseChannelsSchema = z.object({
    x: z.boolean().optional(),
    facebook: z.boolean().optional(),
    zalo: z.boolean().optional(),
    linkedin: z.boolean().optional(),
  })

  registerTool(
    server,
    "create_content",
    "Create anh.pw content. Defaults to draft unless publish=true. Types: post, article, image, link, code, video, quote. For quote: body=quote content (required), title=author (optional), summary=Markdown description/notes (optional). Supports gallery mediaIds, POSSE channels, scheduling, and translations.",
    {
      type: z.enum(["post", "article", "image", "link", "code", "video", "quote"]).optional(),
      title: z
        .string()
        .optional()
        .describe(
          "Required except for quote (optional author) and link/video when externalUrl is set (auto-fetched from the page).",
        ),
      body: z
        .string()
        .optional()
        .describe("Markdown body. Required for quote (the quote content itself)."),
      summary: z
        .string()
        .optional()
        .describe(
          "Optional. For quote, Markdown description/notes (collapsed on /quotes/<slug>, shown by default in Quick Reader). For links, auto-fetched if omitted.",
        ),
      seoTitle: z.string().nullable().optional(),
      seoDescription: z.string().nullable().optional(),
      slug: z.string().optional(),
      externalUrl: z
        .string()
        .optional()
        .describe("Required for link/video. Server fetches OG/meta for title, summary, cover."),
      coverMediaAssetId: z.string().uuid().optional(),
      mediaIds: z.array(z.string().uuid()).optional().describe("Gallery media asset UUIDs"),
      posseChannels: posseChannelsSchema.optional(),
      tagNames: z.array(z.string()).optional(),
      publish: z
        .boolean()
        .optional()
        .describe("If true, publish immediately. Prefer false (draft) unless asked."),
      status: z
        .enum(["draft", "scheduled", "public", "unlisted", "protected"])
        .optional()
        .describe("Visibility status (default: draft)"),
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
            mediaIds: strArray(args, "mediaIds"),
            posseChannels:
              typeof args.posseChannels === "object" && args.posseChannels !== null
                ? args.posseChannels
                : undefined,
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
    "Update fields, gallery mediaIds, slug (+ keepPreviousSlug), POSSE channels, status, or translations on an existing anh.pw content item.",
    {
      id: z.string().uuid(),
      title: z.string().optional(),
      body: z.string().optional(),
      summary: z.string().nullable().optional(),
      seoTitle: z.string().nullable().optional(),
      seoDescription: z.string().nullable().optional(),
      slug: z.string().optional(),
      keepPreviousSlug: z.boolean().optional().describe("Save old slug as 301 alias when renaming"),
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
      mediaIds: z.array(z.string().uuid()).optional(),
      posseChannels: posseChannelsSchema.nullable().optional(),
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
          "keepPreviousSlug",
          "type",
          "status",
          "password",
          "scheduledAt",
          "externalUrl",
          "coverMediaAssetId",
          "mediaIds",
          "posseChannels",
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
    "Publish, unpublish, schedule, or set visibility status for an anh.pw content item.",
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
      posseChannels: posseChannelsSchema.nullable().optional(),
    },
    async (args) => {
      try {
        const id = str(args, "id")
        const published = bool(args, "published")
        const status = str(args, "status")
        const password = str(args, "password")
        const scheduledAt = str(args, "scheduledAt")
        const posseChannels =
          typeof args.posseChannels === "object"
            ? (args.posseChannels as Record<string, boolean> | null)
            : undefined
        if (!id || (published === undefined && !status)) {
          return errorResult(new Error("id and either published or status are required"))
        }
        return textResult(
          await api.publishContent(id, { published, status, password, scheduledAt, posseChannels }),
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "upsert_translation",
    "Add or update a single translation locale on an existing content item without overwriting other locales.",
    {
      id: z.string().uuid(),
      locale: z.string().min(2),
      title: z.string().optional().describe("Translated title (optional author for quote)"),
      summary: z
        .string()
        .nullable()
        .optional()
        .describe("Translated summary (Markdown description/notes for quote)"),
      body: z
        .string()
        .optional()
        .describe("Translated Markdown body (required quote content for quote)"),
      seoTitle: z.string().nullable().optional(),
      seoDescription: z.string().nullable().optional(),
    },
    async (args) => {
      try {
        const id = str(args, "id")
        const locale = str(args, "locale")
        if (!id || !locale) return errorResult(new Error("id and locale are required"))
        const payload: Record<string, unknown> = {}
        for (const key of ["title", "summary", "body", "seoTitle", "seoDescription"] as const) {
          if (key in args) payload[key] = args[key]
        }
        return textResult(await api.upsertTranslation(id, locale, payload))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "delete_translation",
    "Delete a single translation locale from a content item. Requires confirm=true.",
    {
      id: z.string().uuid(),
      locale: z.string().min(2),
      confirm: z.literal(true),
    },
    async (args) => {
      if (args.confirm !== true) return errorResult(new Error("confirm must be true"))
      try {
        const id = str(args, "id")
        const locale = str(args, "locale")
        if (!id || !locale) return errorResult(new Error("id and locale are required"))
        return textResult(await api.deleteTranslation(id, locale))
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
    "unfurl_url",
    "Fetch Open Graph title, description, and import cover image from an external URL.",
    { url: z.string().url() },
    async (args) => {
      try {
        const url = str(args, "url")
        if (!url) return errorResult(new Error("url is required"))
        return textResult(await api.unfurlUrl(url))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  // ── Media ──────────────────────────────────────────────────────────────────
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
        return textResult(
          await api.listMedia({
            q: str(args, "q"),
            kind: str(args, "kind"),
            usage: str(args, "usage"),
            tag: str(args, "tag"),
            limit: numStr(args, "limit"),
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
    "get_media",
    "Get details, tags, and usage for a single media asset by UUID.",
    { id: z.string().uuid() },
    async (args) => {
      try {
        const id = str(args, "id")
        if (!id) return errorResult(new Error("id is required"))
        return textResult(await api.getMedia(id))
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
      tags: z.array(z.string()).optional().describe("Optional initial media tags"),
    },
    async (args) => {
      try {
        const path = str(args, "path")
        if (!path) return errorResult(new Error("path is required"))
        const bytes = await readFile(path)
        const name = str(args, "filename") || basename(path)
        const form = new FormData()
        form.append("file", new Blob([new Uint8Array(bytes)]), name)
        const tags = strArray(args, "tags")
        if (tags?.length) form.append("tags", tags.join(","))
        return textResult(await api.uploadMedia(form))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "import_media_url",
    "Import an image from a remote URL into the anh.pw R2 media library.",
    { url: z.string().url() },
    async (args) => {
      try {
        const url = str(args, "url")
        if (!url) return errorResult(new Error("url is required"))
        return textResult(await api.importMediaUrl(url))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "update_media",
    "Rename a media asset filename and/or update its media tags.",
    {
      id: z.string().uuid(),
      filename: z.string().optional(),
      tagNames: z.array(z.string()).optional(),
      action: z.enum(["add", "remove"]).optional(),
      tag: z.string().optional(),
    },
    async (args) => {
      try {
        const id = str(args, "id")
        if (!id) return errorResult(new Error("id is required"))
        const patch: Record<string, unknown> = {}
        for (const key of ["filename", "tagNames", "action", "tag"] as const) {
          if (key in args) patch[key] = args[key]
        }
        return textResult(await api.updateMedia(id, patch))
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

  // ── Tags ───────────────────────────────────────────────────────────────────
  registerTool(
    server,
    "list_tags",
    "List all tags on anh.pw with slugs and counts.",
    {},
    async () => {
      try {
        return textResult(await api.listTags())
      } catch (error) {
        return errorResult(error)
      }
    },
  )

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
    "update_tag",
    "Rename an existing tag on anh.pw.",
    {
      id: z.string().uuid(),
      name: z.string().min(1),
    },
    async (args) => {
      try {
        const id = str(args, "id")
        const name = str(args, "name")
        if (!id || !name) return errorResult(new Error("id and name are required"))
        return textResult(await api.updateTag(id, name))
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

  // ── Comments ───────────────────────────────────────────────────────────────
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
    "delete_comment",
    "Permanently delete a comment by UUID. Requires confirm=true.",
    {
      id: z.string().uuid(),
      confirm: z.literal(true),
    },
    async (args) => {
      if (args.confirm !== true) return errorResult(new Error("confirm must be true"))
      try {
        const id = str(args, "id")
        if (!id) return errorResult(new Error("id is required"))
        return textResult(await api.deleteComment(id))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  // ── Pages ──────────────────────────────────────────────────────────────────
  registerTool(
    server,
    "list_pages",
    "List configurable site pages (about, now, features, legal, affiliate) and locale status.",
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
    "Get a site page (about|now|features|legal|affiliate). Omit locale to get all locales; pass locale for one.",
    {
      key: z.enum(["about", "now", "features", "legal", "affiliate"]),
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
      key: z.enum(["about", "now", "features", "legal", "affiliate"]),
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

  // ── Reserved Paths, AI Prompts, Settings, Analytics, POSSE ────────────────
  registerTool(
    server,
    "list_reserved_paths",
    "List reserved URL paths/slugs on anh.pw.",
    {},
    async () => {
      try {
        return textResult(await api.listReservedPaths())
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "create_reserved_path",
    "Reserve a URL path/slug so posts cannot claim it.",
    {
      path: z.string().min(1),
      note: z.string().optional(),
    },
    async (args) => {
      try {
        const path = str(args, "path")
        if (!path) return errorResult(new Error("path is required"))
        return textResult(await api.createReservedPath(path, str(args, "note")))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "update_reserved_path",
    "Update a reserved URL path or its note.",
    {
      id: z.string().uuid(),
      path: z.string().min(1),
      note: z.string().nullable().optional(),
    },
    async (args) => {
      try {
        const id = str(args, "id")
        const path = str(args, "path")
        if (!id || !path) return errorResult(new Error("id and path are required"))
        return textResult(
          await api.updateReservedPath(id, path, args.note === null ? null : str(args, "note")),
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "delete_reserved_path",
    "Remove a reserved URL path. Requires confirm=true.",
    {
      id: z.string().uuid(),
      confirm: z.literal(true),
    },
    async (args) => {
      if (args.confirm !== true) return errorResult(new Error("confirm must be true"))
      try {
        const id = str(args, "id")
        if (!id) return errorResult(new Error("id is required"))
        return textResult(await api.deleteReservedPath(id))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "list_prompts",
    "List customizable AI system prompts used by anh.pw.",
    {},
    async () => {
      try {
        return textResult(await api.listPrompts())
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "update_prompt",
    "Update a site AI system prompt or restore its default.",
    {
      key: z.string().min(1),
      prompt: z.string().optional(),
      restore: z.boolean().optional(),
    },
    async (args) => {
      try {
        const key = str(args, "key")
        if (!key) return errorResult(new Error("key is required"))
        return textResult(
          await api.updatePrompt(key, {
            prompt: str(args, "prompt"),
            restore: bool(args, "restore"),
          }),
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "get_analytics",
    "Fetch top articles and trending view analytics from Google Analytics.",
    { range: z.string().optional().describe("e.g. 7daysAgo, 30daysAgo, 90daysAgo") },
    async (args) => {
      try {
        return textResult(await api.getAnalytics(str(args, "range")))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "get_settings",
    "Get non-secret site settings (Google Analytics ID, AI endpoint & model).",
    {},
    async () => {
      try {
        return textResult(await api.getSettings())
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "update_settings",
    "Update site settings (googleAnalyticsId, aiEndpoint, aiModel).",
    {
      googleAnalyticsId: z.string().nullable().optional(),
      aiEndpoint: z.string().nullable().optional(),
      aiModel: z.string().nullable().optional(),
    },
    async (args) => {
      try {
        const patch: Record<string, unknown> = {}
        for (const key of ["googleAnalyticsId", "aiEndpoint", "aiModel"] as const) {
          if (key in args) patch[key] = args[key]
        }
        return textResult(await api.updateSettings(patch))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "get_posse_status",
    "Check configured POSSE social syndication channels (X, Facebook, Zalo, LinkedIn).",
    {},
    async () => {
      try {
        return textResult(await api.getPosseStatus())
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  registerTool(
    server,
    "verify_posse",
    "Verify POSSE social channel configuration or live token connectivity.",
    {
      channel: z.enum(["all", "x", "facebook", "zalo", "linkedin"]).optional(),
      mode: z.enum(["check", "live"]).optional(),
    },
    async (args) => {
      try {
        return textResult(
          await api.verifyPosse({
            channel: str(args, "channel"),
            mode: str(args, "mode"),
          }),
        )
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
    version: "0.3.0",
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
