# Agent handoff — manage anh.pw

**Start here** if you are an AI assistant (CLI, coding agent, or MCP host) tasked with managing [anh.pw](https://anh.pw).

**First call (always):** `GET /api/agent/help` (or MCP `get_help`) — live entrypoint with request/response schemas, examples, and workflows. Keep this handoff for env/setup detail.

Humans use `/dash` (Keycloak). You use the **Agent Management API** over HTTPS (`/api/agent/*`), or the optional MCP package that wraps the same routes. Do **not** use the public site search (`/api/search.json`) — that returns lightweight UI cards, not admin payloads.

Full endpoint table and MCP tool names: [AGENT-API.md](./AGENT-API.md).

---

## What anh.pw is / what you can manage

anh.pw is a personal publishing site (posts, articles, quotes, media, tags, comments) plus configurable static pages.

You can:

| Area | Capabilities |
|---|---|
| **Help** | `GET /help` — operating guide (start here) |
| **Content** | List, **search** (drafts + published), get by id, create, update, publish/unpublish, delete |
| **Pages** | List/get/update `about`, `legal`, `affiliate` (per locale `en`/`zh`/`vi`; Markdown body). Humans: `/dash/pages` |
| **Media** | List, upload (multipart), delete; embed returned `cdnUrl` in Markdown |
| **Tags** | List, create, delete |
| **Comments** | List by status, moderate (`approve` / `reject` / `spam`) |

Content types: `post`, `article`, `image`, `link`, `code`, `video`, `quote`. Bodies are **Markdown**.

---

## Permission model

1. The **server** must have `MANAGEMENT_API_TOKEN` set (long random secret). If unset, all `/api/agent/*` routes return `503` (fail closed).
2. Every agent request sends:

```http
Authorization: Bearer <MANAGEMENT_API_TOKEN>
```

3. Wrong or missing bearer → `401`.

You never use Keycloak cookies for this API. Rotate access by changing the server token and restarting the site process; update the token in your env to match.

---

## Env vars you need

| Variable | Required | Meaning |
|---|---|---|
| `APP_URL` | Yes (for clients) | Site origin, e.g. `https://anh.pw` or `http://localhost:3512`. Same as the server. No trailing slash. |
| `MANAGEMENT_API_TOKEN` | Yes | Same secret as the server’s `MANAGEMENT_API_TOKEN`. |

API base path is always `${APP_URL}/api/agent`. (`AGENT_API_BASE_URL` is a legacy alias for `APP_URL`.)

Example shell setup:

```bash
export APP_URL=https://anh.pw
export MANAGEMENT_API_TOKEN='…same-as-server…'
export BASE="$APP_URL"
export TOKEN="$MANAGEMENT_API_TOKEN"
```

---

## Recommended workflow

0. **Help first (always)** — `GET /api/agent/help` (or MCP `get_help`) before mutations.
1. **Search first** — `GET /api/agent/content/search?q=…` (or MCP `search_content`). Returns admin-rich hits: `id`, `type`, `slug`, `title`, `status`, `summary`, `body` (may truncate with `bodyTruncated`), `tagNames`, dates, public `url`. Default status scope is drafts **and** published.
2. **Get if needed** — `GET /api/agent/content/:id` when you need the full body or before a careful edit.
3. **Mutate with guardrails**
   - Create defaults to **draft** unless `"publish": true` (prefer draft).
   - Prefer draft → review → `POST …/publish` with `{ "published": true }`.
   - Deletes require JSON `{ "confirm": true }` (also accepted as `?confirm=true` on some routes).
4. **Never invent IDs** — resolve them via search/list. Confirm destructive actions with the operator when unclear.
5. **Site pages** — `GET/PATCH /api/agent/pages/:key` for `about` | `legal` | `affiliate` (include `locale`). Body is Markdown.

Do **not** treat public `/api/search.json` as your discovery tool.

---

## Content & media notes

- **Create/update fields (JSON):** `type`, `title` (required on create), `slug` (optional; auto from title), `summary`, `body` (Markdown), `externalUrl`, `tagNames` (string array), `publish` (create only).
- **Publish separately:** `POST /api/agent/content/:id/publish` with `{ "published": true|false }`.
- **Media:** `POST /api/agent/media` multipart field `file`. Response includes `cdnUrl` (e.g. assets CDN). Embed in Markdown:

  ```markdown
  ![alt text](https://assets.anh.pw/…)
  ```

  Then PATCH the content `body` to include that Markdown.
- **Slug check:** `GET /api/agent/content/check-slug?slug=…` before inventing a custom slug.

---

## Safety rules

- Do not guess UUIDs; **search** (or list) first.
- Prefer **drafts**, then publish when asked or after confirmation.
- Deletes need `confirm: true`; ask the human before deleting published content or media.
- Don’t put secrets in content bodies or commit real tokens to git.
- Prefer HTTP/curl or the MCP package; don’t scrape `/dash`.

---

## Example curl workflows

Assume:

```bash
export BASE="${APP_URL:-https://anh.pw}"
export TOKEN="$MANAGEMENT_API_TOKEN"
auth=(-H "Authorization: Bearer $TOKEN")
json=(-H "Content-Type: application/json")
```

### 1) Find a quote and update it

```bash
# Search
curl -s "${auth[@]}" --get "$BASE/api/agent/content/search" \
  --data-urlencode "q=beginnings" --data-urlencode "type=quote" | jq

# Take id from results, then update body
ID='…uuid-from-search…'
curl -s -X PATCH "${auth[@]}" "${json[@]}" \
  -d '{"body":"> Start where you are.\n\n— revised"}' \
  "$BASE/api/agent/content/$ID" | jq
```

### 2) Create a draft article

```bash
curl -s -X POST "${auth[@]}" "${json[@]}" \
  -d '{
    "type": "article",
    "title": "Working notes",
    "summary": "Draft for review",
    "body": "# Working notes\n\nOutline goes here.",
    "tagNames": ["notes"]
  }' \
  "$BASE/api/agent/content" | jq

# Later, publish
ID='…uuid-from-create…'
curl -s -X POST "${auth[@]}" "${json[@]}" \
  -d '{"published":true}' \
  "$BASE/api/agent/content/$ID/publish" | jq
```

### 3) Upload an image and attach it to a post

```bash
# Upload
curl -s -X POST "${auth[@]}" \
  -F "file=@./photo.jpg" \
  "$BASE/api/agent/media" | jq
# → note cdnUrl

CDN='https://assets.anh.pw/…from-response…'
ID='…existing-post-id…'

# Optionally fetch current body, then PATCH with image Markdown appended
curl -s -X PATCH "${auth[@]}" "${json[@]}" \
  -d "{\"body\":\"Intro paragraph.\\n\\n![Photo]($CDN)\\n\"}" \
  "$BASE/api/agent/content/$ID" | jq
```

### Delete (confirm required)

```bash
curl -s -X DELETE "${auth[@]}" "${json[@]}" \
  -d '{"confirm":true}' \
  "$BASE/api/agent/content/$ID" | jq
```

---

## Optional: MCP package

If your host speaks MCP, run `@anh-pw/mcp` from this monorepo (`bun run mcp` at repo root). It needs the same `APP_URL` and `MANAGEMENT_API_TOKEN`. Prefer `search_content` before mutations. Tool list and host config notes: [AGENT-API.md](./AGENT-API.md).

---

## Quick reference

| Do | Don’t |
|---|---|
| `Authorization: Bearer …` on `/api/agent/*` | Use public `/api/search.json` for admin work |
| Search → get → draft update → publish | Invent content/media IDs |
| Embed media via `cdnUrl` in Markdown | Rely on `/dash` UI automation |
| Require `confirm: true` for deletes | Publish by default without ask |

Endpoint details: [AGENT-API.md](./AGENT-API.md).
