# Agent handoff — manage anh.pw

**Start here** if you are an AI assistant (CLI, coding agent, or MCP host) tasked with managing [anh.pw](https://anh.pw).

**First call (always):** `GET /api/agent/help` (or MCP `get_help`) — live entrypoint with schemas, examples, and workflows. You can also fetch `GET /api/agent/openapi.json` for the full OpenAPI 3.1 spec, or `GET /llms.txt` for public discovery.

Humans use `/dash` and `/notes` (Keycloak). You use the **Agent Management API** over HTTPS (`/api/agent/*`), or the MCP package (`@anh-pw/mcp`) that wraps those routes.

Full endpoint table and MCP tool names: [AGENT-API.md](./AGENT-API.md).

---

## What you can manage

| Area | Capabilities |
|---|---|
| **Discovery & Overview** | `GET /help`, `GET /openapi.json`, `GET /overview`, `GET /llms.txt` |
| **Notes (Memos)** | `GET/POST/PATCH/DELETE /notes` (aliased at `/memos`), toggle inline checklists, manage spaces, inspect attachments, and `POST /notes/:id/promote` into CMS drafts |
| **Content & Publishing** | List, search (drafts + published + translations), create, update, schedule, publish/unpublish, manage gallery `mediaIds`, `posseChannels`, 301 aliases, and per-locale translations |
| **Pages** | List/get/update `about`, `legal`, `affiliate` (per locale `en`/`zh`/`vi`; Markdown body) |
| **Media** | List, upload (multipart), import from URL, rename/tag, delete |
| **Tags & Reserved Paths** | List, create, rename, delete tags and reserved slugs |
| **Comments** | List by status, moderate (`approve` / `reject` / `spam`), delete |
| **AI Prompts, Analytics & Settings** | Read/edit system prompts, trigger built-in AI draft/improve/translate, read analytics, update safe site settings, verify POSSE channels |

---

## Authentication & Scopes

1. Generate an API token in `/dash/` or `/dash/tokens` (format `anh_...`, optional expiry & scopes), or use server env `MANAGEMENT_API_TOKEN`.
2. Send it on every request:

```http
Authorization: Bearer <token>
```

3. Wrong/expired/revoked bearer → `401`. Token lacking a required scope → `403`. No tokens configured → `503`.

---

## Env vars you need

| Variable | Required | Meaning |
|---|---|---|
| `APP_URL` | Yes | Site origin, e.g. `https://anh.pw` or `http://localhost:3512`. No trailing slash. |
| `MANAGEMENT_API_TOKEN` | Yes | API token from `/dash/tokens` (`anh_...`) or server env token. (`ANH_PW_API_TOKEN` also accepted by MCP.) |

---

## Recommended workflows

### Notes → Article workflow
1. `GET /api/agent/notes?tag=ideas` — search/list relevant notes.
2. `PATCH /api/agent/notes/:id` — append notes or toggle checklist tasks (`{ "taskIndex": 0, "taskCompleted": true }`).
3. `POST /api/agent/notes/:id/promote` — turn a note into a draft article (optionally with `useAi: true`).
4. Review & `POST /api/agent/content/:id/publish` with `{ "published": true }`.

### Content & Publishing workflow
1. `GET /api/agent/content/search?q=…` — find existing items across drafts, published, and translations.
2. `POST /api/agent/content` (defaults to `draft`) or `PATCH /api/agent/content/:id`.
3. `PUT /api/agent/content/:id/translations/:locale` to add/update translations safely one locale at a time.
4. `POST /api/agent/content/:id/publish` to publish, schedule (`status: "scheduled", scheduledAt`), protect, or cross-post via POSSE.

---

## Safety rules

- Never invent UUIDs — search or list first.
- Prefer **drafts**, then publish when asked or after confirmation.
- Deletes and space merges require `{ "confirm": true }` (or `?confirm=true`).
- Do not put secrets in content bodies or notes unless intentionally storing private encrypted/protected data, and never commit real tokens to git.
