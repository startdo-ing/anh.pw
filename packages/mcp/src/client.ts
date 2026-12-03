/** Thin HTTP client for anh.pw /api/agent/* */

export class AgentApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body: unknown,
  ) {
    super(message)
    this.name = "AgentApiError"
  }
}

export function createAgentClient() {
  const baseUrl = (
    process.env.APP_URL ??
    process.env.AGENT_API_BASE_URL ?? // legacy alias
    "http://localhost:3512"
  ).replace(/\/$/, "")
  const token = (
    process.env.MANAGEMENT_API_TOKEN ??
    process.env.ANH_PW_API_TOKEN ??
    process.env.API_TOKEN
  )?.trim()
  if (!token) {
    throw new Error(
      "API token is required (set MANAGEMENT_API_TOKEN or ANH_PW_API_TOKEN from /dash/tokens)",
    )
  }

  async function request<T = unknown>(
    method: string,
    path: string,
    opts?: { json?: unknown; form?: FormData; query?: Record<string, string | undefined> },
  ): Promise<T> {
    const url = new URL(`${baseUrl}${path}`)
    if (opts?.query) {
      for (const [key, value] of Object.entries(opts.query)) {
        if (value !== undefined && value !== "") url.searchParams.set(key, value)
      }
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    }

    let body: BodyInit | undefined
    if (opts?.form) {
      body = opts.form
    } else if (opts?.json !== undefined) {
      headers["Content-Type"] = "application/json"
      body = JSON.stringify(opts.json)
    }

    const res = await fetch(url, { method, headers, body })
    const text = await res.text()
    let parsed: unknown = null
    if (text) {
      try {
        parsed = JSON.parse(text)
      } catch {
        parsed = text
      }
    }

    if (!res.ok) {
      const message =
        typeof parsed === "object" &&
        parsed !== null &&
        "error" in parsed &&
        typeof (parsed as { error: unknown }).error === "string"
          ? (parsed as { error: string }).error
          : `HTTP ${res.status}`
      throw new AgentApiError(res.status, message, parsed)
    }

    return parsed as T
  }

  return {
    baseUrl,
    // Discovery & Overview
    getHelp: () => request("GET", "/api/agent/help"),
    getOpenApiSpec: () => request("GET", "/api/agent/openapi.json"),
    getOverview: () => request("GET", "/api/agent/overview"),
    getAnalytics: (range?: string) => request("GET", "/api/agent/analytics", { query: { range } }),
    getSettings: () => request("GET", "/api/agent/settings"),
    updateSettings: (json: Record<string, unknown>) =>
      request("PATCH", "/api/agent/settings", { json }),

    // Notes (Memos)
    listNotes: (query?: {
      tag?: string
      space?: string
      search?: string
      date?: string
      month?: string
      visibility?: string
      onlyPinned?: string
      onlyTasks?: string
      taskScope?: string
      priority?: string
      hasGeo?: string
      includeArchived?: string
      includeLockedSpaces?: string
      limit?: string
      offset?: string
    }) => request("GET", "/api/agent/notes", { query }),
    getNote: (id: string) => request("GET", `/api/agent/notes/${id}`),
    createNote: (json: Record<string, unknown>) => request("POST", "/api/agent/notes", { json }),
    updateNote: (id: string, json: Record<string, unknown>) =>
      request("PATCH", `/api/agent/notes/${id}`, { json }),
    deleteNote: (id: string) =>
      request("DELETE", `/api/agent/notes/${id}`, { json: { confirm: true } }),
    promoteNote: (id: string, json: Record<string, unknown>) =>
      request("POST", `/api/agent/notes/${id}/promote`, { json }),
    listNoteSpaces: () => request("GET", "/api/agent/notes/spaces"),
    manageNoteSpace: (json: Record<string, unknown>) =>
      request("POST", "/api/agent/notes/spaces", { json }),
    listNoteAttachments: (query?: {
      tag?: string
      space?: string
      date?: string
      onlyPinned?: string
      onlyTasks?: string
      category?: string
      unused?: string
    }) => request("GET", "/api/agent/notes/attachments", { query }),

    // Content & Translations
    listContent: (query: {
      type?: string
      status?: string
      tag?: string
      q?: string
      limit?: string
      offset?: string
    }) => request("GET", "/api/agent/content", { query }),
    searchContent: (query: { q: string; status?: string; type?: string; limit?: string }) =>
      request("GET", "/api/agent/content/search", { query }),
    getContent: (id: string) => request("GET", `/api/agent/content/${id}`),
    createContent: (json: Record<string, unknown>) =>
      request("POST", "/api/agent/content", { json }),
    updateContent: (id: string, json: Record<string, unknown>) =>
      request("PATCH", `/api/agent/content/${id}`, { json }),
    publishContent: (
      id: string,
      payload:
        | boolean
        | {
            published?: boolean
            status?: string
            password?: string
            scheduledAt?: string
            posseChannels?: Record<string, boolean> | null
          },
    ) =>
      request("POST", `/api/agent/content/${id}/publish`, {
        json: typeof payload === "boolean" ? { published: payload } : payload,
      }),
    upsertTranslation: (id: string, locale: string, json: Record<string, unknown>) =>
      request("PUT", `/api/agent/content/${id}/translations/${encodeURIComponent(locale)}`, {
        json,
      }),
    deleteTranslation: (id: string, locale: string) =>
      request("DELETE", `/api/agent/content/${id}/translations/${encodeURIComponent(locale)}`, {
        json: { confirm: true },
      }),
    deleteContent: (id: string) =>
      request("DELETE", `/api/agent/content/${id}`, { json: { confirm: true } }),
    checkSlug: (slug: string, excludeId?: string) =>
      request("GET", "/api/agent/content/check-slug", { query: { slug, excludeId } }),
    unfurlUrl: (url: string) => request("POST", "/api/agent/unfurl", { json: { url } }),

    // Media
    listMedia: (query?: {
      q?: string
      kind?: string
      usage?: string
      tag?: string
      limit?: string
      cursor?: string
    }) => request("GET", "/api/agent/media", { query }),
    getMedia: (id: string) => request("GET", `/api/agent/media/${id}`),
    uploadMedia: (form: FormData) => request("POST", "/api/agent/media", { form }),
    importMediaUrl: (url: string) =>
      request("POST", "/api/agent/media/import-url", { json: { url } }),
    updateMedia: (id: string, json: Record<string, unknown>) =>
      request("PATCH", `/api/agent/media/${id}`, { json }),
    deleteMedia: (id: string) =>
      request("DELETE", `/api/agent/media/${id}`, { json: { confirm: true } }),

    // Tags
    listTags: () => request("GET", "/api/agent/tags"),
    createTag: (name: string) => request("POST", "/api/agent/tags", { json: { name } }),
    updateTag: (id: string, name: string) =>
      request("PATCH", `/api/agent/tags/${id}`, { json: { name } }),
    deleteTag: (id: string) =>
      request("DELETE", `/api/agent/tags/${id}`, { json: { confirm: true } }),

    // Comments
    listComments: (status?: string) => request("GET", "/api/agent/comments", { query: { status } }),
    moderateComment: (id: string, action: "approve" | "reject" | "spam") =>
      request("POST", `/api/agent/comments/${id}/moderate`, { json: { action } }),
    deleteComment: (id: string) =>
      request("DELETE", `/api/agent/comments/${id}`, { json: { confirm: true } }),

    // Pages
    listPages: () => request("GET", "/api/agent/pages"),
    getPage: (key: string, locale?: string) =>
      request("GET", `/api/agent/pages/${key}`, { query: { locale } }),
    updatePage: (key: string, json: Record<string, unknown>) =>
      request("PATCH", `/api/agent/pages/${key}`, { json }),

    // Reserved Paths, Prompts, AI & POSSE
    listReservedPaths: () => request("GET", "/api/agent/reserved-paths"),
    createReservedPath: (path: string, note?: string) =>
      request("POST", "/api/agent/reserved-paths", { json: { path, note } }),
    updateReservedPath: (id: string, path: string, note?: string | null) =>
      request("PATCH", `/api/agent/reserved-paths/${id}`, { json: { path, note } }),
    deleteReservedPath: (id: string) =>
      request("DELETE", `/api/agent/reserved-paths/${id}`, { json: { confirm: true } }),
    listPrompts: () => request("GET", "/api/agent/prompts"),
    updatePrompt: (key: string, json: { prompt?: string; restore?: boolean }) =>
      request("PATCH", `/api/agent/prompts/${encodeURIComponent(key)}`, { json }),
    aiGenerate: (json: Record<string, unknown>) =>
      request("POST", "/api/agent/ai/generate", { json }),
    aiImprove: (json: Record<string, unknown>) =>
      request("POST", "/api/agent/ai/improve", { json }),
    aiTranslate: (json: Record<string, unknown>) =>
      request("POST", "/api/agent/ai/translate", { json }),
    getPosseStatus: () => request("GET", "/api/agent/posse/status"),
    verifyPosse: (json: { channel?: string; mode?: string }) =>
      request("POST", "/api/agent/posse/verify", { json }),
  }
}

export type AgentClient = ReturnType<typeof createAgentClient>
