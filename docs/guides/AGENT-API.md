# Agent Management API + MCP

**External CLI agents:** start with [AGENT-HANDOFF.md](./AGENT-HANDOFF.md) (workflows, env, curl).

Machine-facing admin surface for anh.pw. Humans keep using `/dash` and `/notes` (Keycloak). AI agents use `/api/agent/*` with a Bearer API token, or the local MCP package that wraps those routes.

## Grant access (Dashboard API Tokens or Env)

### Option A: Create an API Token in `/dash/` (Recommended)

1. Open `https://anh.pw/dash/` or `https://anh.pw/dash/tokens`.
2. Enter a name (e.g. `Lily Assistant`, `Cursor MCP`), choose expiration and permissions (`*` full access or granular scopes like `notes:read`, `notes:write`, `content:read`, `content:write`), and click **Create API Token**.
3. Copy the generated `anh_...` token (shown once) and send it as:

```http
Authorization: Bearer anh_...
```

(`X-API-Key: anh_...` is also accepted.)

### Option B: Server Env Fallback (`MANAGEMENT_API_TOKEN`)

```bash
MANAGEMENT_API_TOKEN=…long-random-string…
```

If neither any active dashboard API token nor `MANAGEMENT_API_TOKEN` exists, `/api/agent/*` returns `503` (fail closed). Wrong, expired, or revoked tokens → `401`. Insufficient scope → `403`.

## AI-Friendly Public Discovery & Markdown Negotiation

- `GET /llms.txt` — Public AI index describing feeds, public notes, Markdown URLs, and how to authenticate to `/api/agent/*`.
- `Accept: text/markdown` or `?format=md` on `/posts/<slug>`, `/quotes/<slug>`, `/notes/<id>` (public notes), `/about`, `/affiliate`, `/legal`, and `/api/public-notes.json` returns YAML frontmatter + clean Markdown.

## HTTP API

Base: `${APP_URL}/api/agent`  
Auth header: `Authorization: Bearer <token>`

### Discovery & Overview

| Method | Path | Notes |
|---|---|---|
| GET | `/help` | **Entrypoint** — live operating guide (`?format=markdown` supported) |
| GET | `/openapi.json` | OpenAPI 3.1 specification for all agent endpoints |
| GET | `/overview` | Dashboard overview (content counts, pending comments, tags, notes stats) |

### Notes (Memos) — `/notes/*` (aliased identically at `/memos/*`)

| Method | Path | Notes |
|---|---|---|
| GET | `/notes` | Filter by `tag`, `space`, `search`/`q`, `date`, `month`, `visibility`, `filter` (`pinned,tasks,geo`), `includeArchived`, `includeLockedSpaces`, `limit`, `offset` |
| POST | `/notes` | `{ content, visibility?, password?, isPinned?, space?, metadata? }` |
| GET | `/notes/:id` | Single note with parsed `tasks[]` checklist indices |
| PATCH | `/notes/:id` | Edit `content`, `appendContent`, `visibility`, `password`, `isPinned`, `isArchived`, `space`, or toggle `taskIndex` + `taskCompleted` |
| DELETE | `/notes/:id` | `{ "confirm": true }` |
| POST | `/notes/:id/promote` | Turn note into a CMS post/article draft (`useAi: true` optional) |
| GET/POST | `/notes/spaces` | List spaces or manage (`create`, `set_locked`, `rename`, `merge`, `delete`) |
| GET | `/notes/attachments` | List note attachments and unused media uploads |

### Content & Publishing

| Method | Path | Notes |
|---|---|---|
| GET | `/content` | Filter by `type`, `status`, `tag`, `q`, `limit`, `offset` |
| GET | `/content/search?q=` | Search primary & translated content (drafts + published + all statuses) |
| GET | `/content/:id` | Get item with translations, gallery `mediaIds`/`media`, `cover`, and `aliases` |
| POST | `/content` | Create (draft unless `publish: true` or `status`). Supports `mediaIds`, `posseChannels`, `scheduledAt`, `password`, `translations` |
| PATCH | `/content/:id` | Update fields (`keepPreviousSlug: true` creates 301 alias) |
| POST | `/content/:id/publish` | `{ published \| status, scheduledAt?, password?, posseChannels? }` |
| PUT/DELETE | `/content/:id/translations/:locale` | Upsert or remove a single translation locale |
| DELETE | `/content/:id/aliases/:aliasId` | `{ "confirm": true }` |
| DELETE | `/content/:id` | `{ "confirm": true }` |
| GET | `/content/check-slug?slug=` | Slug availability |
| POST | `/unfurl` | `{ "url": "https://..." }` — extract OG title, description, cover |

### Media, Tags, Pages, Comments & Site Admin

| Method | Path | Notes |
|---|---|---|
| GET/POST | `/media` | List (paginated) / multipart upload (`file`, optional `tags`) |
| POST | `/media/import-url` | `{ "url": "https://..." }` — import remote image to R2 |
| GET/PATCH/DELETE | `/media/:id` | Get details, rename/tag, or delete (`confirm: true`) |
| GET/POST | `/tags` | List with counts / `{ "name" }` |
| PATCH/DELETE | `/tags/:id` | Rename / delete (`confirm: true`) |
| GET | `/pages` | List configurable pages (`about`/`legal`/`affiliate`) |
| GET/PATCH | `/pages/:key` | Get or update locale fields (`eyebrow`, `title`, `lede`, `body`) |
| GET | `/comments` | Moderation list (`?status=pending|approved|spam`) |
| POST | `/comments/:id/moderate` | `{ "action": "approve\|reject\|spam" }` |
| DELETE | `/comments/:id` | `{ "confirm": true }` |
| GET/POST | `/reserved-paths` | List / reserve URL path |
| PATCH/DELETE | `/reserved-paths/:id` | Update / remove reserved path (`confirm: true`) |
| GET | `/prompts` | List AI system prompts |
| PATCH | `/prompts/:key` | Update prompt or `{ "restore": true }` |
| POST | `/ai/generate` | Generate draft via site AI |
| POST | `/ai/improve` | Improve draft & SEO via site AI |
| POST | `/ai/translate` | Translate draft via site AI |
| GET | `/analytics` | Top articles & trending views (`?range=30daysAgo`) |
| GET/PATCH | `/settings` | Read/update `googleAnalyticsId`, `aiEndpoint`, `aiModel` |
| GET | `/posse/status` | POSSE channel status & dryRun flag |
| POST | `/posse/verify` | Verify POSSE channel connectivity |

## MCP (`@anh-pw/mcp`)

Package: `@anh-pw/mcp` → `packages/mcp`.

```json
{
  "mcpServers": {
    "anh-pw": {
      "command": "bun",
      "args": ["run", "--cwd", "/absolute/path/to/anh.pw/packages/mcp", "start"],
      "env": {
        "APP_URL": "https://anh.pw",
        "MANAGEMENT_API_TOKEN": "anh_…token-from-dash-tokens…"
      }
    }
  }
}
```

Tools include:
- Discovery & site: `get_help`, `get_openapi_spec`, `get_overview`, `get_analytics`, `get_settings`, `update_settings`, `list_prompts`, `update_prompt`, `list_reserved_paths`, `create_reserved_path`, `update_reserved_path`, `delete_reserved_path`, `get_posse_status`, `verify_posse`, `unfurl_url`
- Notes (Memos): `list_notes`, `get_note`, `create_note`, `update_note`, `delete_note`, `promote_note_to_content`, `list_note_spaces`, `manage_note_space`, `list_note_attachments`
- Content & Translations: `list_content`, `search_content`, `get_content`, `create_content`, `update_content`, `publish_content`, `upsert_translation`, `delete_translation`, `delete_content`, `check_slug`
- Media, Tags, Pages & Comments: `list_media`, `get_media`, `upload_media`, `import_media_url`, `update_media`, `delete_media`, `list_tags`, `create_tag`, `update_tag`, `delete_tag`, `list_pages`, `get_page`, `update_page`, `list_comments`, `moderate_comment`, `delete_comment`
