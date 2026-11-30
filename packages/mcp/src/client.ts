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
  const token = process.env.MANAGEMENT_API_TOKEN?.trim()
  if (!token) {
    throw new Error("MANAGEMENT_API_TOKEN is required for the anh.pw MCP server")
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
    listContent: (query: { type?: string; status?: string }) =>
      request("GET", "/api/agent/content", { query }),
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
        | { published?: boolean; status?: string; password?: string; scheduledAt?: string },
    ) =>
      request("POST", `/api/agent/content/${id}/publish`, {
        json: typeof payload === "boolean" ? { published: payload } : payload,
      }),
    deleteContent: (id: string) =>
      request("DELETE", `/api/agent/content/${id}`, { json: { confirm: true } }),
    checkSlug: (slug: string, excludeId?: string) =>
      request("GET", "/api/agent/content/check-slug", { query: { slug, excludeId } }),
    listMedia: (query?: {
      q?: string
      kind?: string
      usage?: string
      tag?: string
      limit?: string
      cursor?: string
    }) => request("GET", "/api/agent/media", { query }),
    uploadMedia: (form: FormData) => request("POST", "/api/agent/media", { form }),
    deleteMedia: (id: string) =>
      request("DELETE", `/api/agent/media/${id}`, { json: { confirm: true } }),
    listTags: () => request("GET", "/api/agent/tags"),
    createTag: (name: string) => request("POST", "/api/agent/tags", { json: { name } }),
    deleteTag: (id: string) =>
      request("DELETE", `/api/agent/tags/${id}`, { json: { confirm: true } }),
    listComments: (status?: string) => request("GET", "/api/agent/comments", { query: { status } }),
    moderateComment: (id: string, action: "approve" | "reject" | "spam") =>
      request("POST", `/api/agent/comments/${id}/moderate`, { json: { action } }),
    getHelp: () => request("GET", "/api/agent/help"),
    listPages: () => request("GET", "/api/agent/pages"),
    getPage: (key: string, locale?: string) =>
      request("GET", `/api/agent/pages/${key}`, { query: { locale } }),
    updatePage: (key: string, json: Record<string, unknown>) =>
      request("PATCH", `/api/agent/pages/${key}`, { json }),
  }
}

export type AgentClient = ReturnType<typeof createAgentClient>
