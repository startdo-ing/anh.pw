export const AGENT_SCOPE_CATALOG = [
  {
    scope: "*",
    label: "Full access",
    description:
      "Unrestricted access to notes, content, media, pages, tags, comments, and settings.",
  },
  {
    scope: "notes:read",
    label: "Notes (read)",
    description: "List, search, and read notes/memos, spaces, and attachments.",
  },
  {
    scope: "notes:write",
    label: "Notes (read & write)",
    description: "Create, edit, toggle tasks, pin, archive, delete notes, and manage spaces.",
  },
  {
    scope: "content:read",
    label: "Content (read)",
    description: "List, search, and read posts, articles, quotes, links, videos, and translations.",
  },
  {
    scope: "content:write",
    label: "Content (read & write)",
    description:
      "Create, edit, schedule, publish/unpublish, translate, promote, and delete content.",
  },
  {
    scope: "media:read",
    label: "Media (read)",
    description: "List and inspect media assets and usage.",
  },
  {
    scope: "media:write",
    label: "Media (read & write)",
    description: "Upload files, import remote images, rename, tag, and delete media assets.",
  },
  {
    scope: "pages:read",
    label: "Pages (read)",
    description: "Read configurable static pages (about, legal, affiliate).",
  },
  {
    scope: "pages:write",
    label: "Pages (read & write)",
    description: "Edit configurable static pages across locales.",
  },
  {
    scope: "tags:read",
    label: "Tags (read)",
    description: "List tags and post usage counts.",
  },
  {
    scope: "tags:write",
    label: "Tags (read & write)",
    description: "Create, rename, and delete tags.",
  },
  {
    scope: "comments:read",
    label: "Comments (read)",
    description: "List comments across moderation statuses.",
  },
  {
    scope: "comments:write",
    label: "Comments (read & write)",
    description: "Approve, reject, mark spam, and delete comments.",
  },
  {
    scope: "site:read",
    label: "Site & settings (read)",
    description:
      "Read overview stats, analytics, AI prompts, reserved paths, POSSE status, and settings.",
  },
  {
    scope: "site:write",
    label: "Site & settings (read & write)",
    description: "Update AI prompts, reserved paths, POSSE checks, and site settings.",
  },
] as const

export type AgentScope = (typeof AGENT_SCOPE_CATALOG)[number]["scope"]

const VALID_SCOPES = new Set<string>(AGENT_SCOPE_CATALOG.map((item) => item.scope))

export function isValidAgentScope(value: string): value is AgentScope {
  return VALID_SCOPES.has(value)
}

export function normalizeScopes(input: unknown): AgentScope[] {
  if (!Array.isArray(input) || input.length === 0) {
    return ["*"]
  }
  const cleaned: AgentScope[] = []
  const seen = new Set<string>()
  for (const item of input) {
    const raw = typeof item === "string" ? item.trim() : ""
    if (!raw || !isValidAgentScope(raw) || seen.has(raw)) continue
    if (raw === "*") return ["*"]
    seen.add(raw)
    cleaned.push(raw)
  }
  return cleaned.length > 0 ? cleaned : ["*"]
}

export function hasTokenScope(grantedScopes: readonly string[], required?: AgentScope): boolean {
  if (!required) return true
  if (grantedScopes.includes("*")) return true
  if (grantedScopes.includes(required)) return true
  if (required.endsWith(":read")) {
    const writeScope = `${required.slice(0, -5)}:write`
    if (grantedScopes.includes(writeScope)) return true
  }
  return false
}
