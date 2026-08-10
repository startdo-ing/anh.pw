# Agent Management API + MCP

**External CLI agents:** start with [AGENT-HANDOFF.md](./AGENT-HANDOFF.md) (workflows, env, curl).

Machine-facing admin surface for anh.pw. Humans keep using `/dash` (Keycloak). Agents use `/api/agent/*` with a bearer token, or the local MCP package that wraps those routes.

## Grant access

1. Set a long random token on the **server** (`.env` / systemd):

```bash
MANAGEMENT_API_TOKEN=…long-random-string…
```

2. Restart the site process so it picks up the env var.

3. Give the **same token** to the agent as `MANAGEMENT_API_TOKEN`, plus `APP_URL` (site origin — same var as the server).

If `MANAGEMENT_API_TOKEN` is unset, `/api/agent/*` returns `503` (fail closed). Wrong/missing bearer → `401`.

Rotate access by changing the token and restarting.

## HTTP API

Base: `${APP_URL}/api/agent`  
Auth header: `Authorization: Bearer $MANAGEMENT_API_TOKEN`

| Method | Path | Notes |
|---|---|---|
| GET | `/help` | **Entrypoint** — live operating guide with endpoint schemas, examples, shapes (start here) |
| GET | `/pages` | List configurable pages (about/legal/affiliate) |
| GET | `/pages/:key?locale=` | Get page (one locale or all) |
| PATCH | `/pages/:key` | Update page fields for a locale |
| GET | `/content?type=&status=` | List |
| GET | `/content/search?q=&type=&status=&limit=` | **Agent** search (drafts+published). Full payloads: id, body, tags, dates, url — not public UI cards |
| GET | `/content/:id` | Get |
| POST | `/content` | Create (draft unless `"publish": true`) |
| PATCH | `/content/:id` | Update fields |
| POST | `/content/:id/publish` | `{ "published": true\|false }` |
| DELETE | `/content/:id` | Body `{ "confirm": true }` |
| GET | `/content/check-slug?slug=` | Slug availability |
| GET/POST | `/media` | List / multipart upload (`file`) |
| DELETE | `/media/:id` | `{ "confirm": true }` |
| GET/POST | `/tags` | List / `{ "name" }` |
| DELETE | `/tags/:id` | `{ "confirm": true }` |
| GET | `/comments?status=` | Moderation list |
| POST | `/comments/:id/moderate` | `{ "action": "approve\|reject\|spam" }` |

### curl examples

```bash
export TOKEN=…your-token…
export BASE=https://anh.pw

# Search (drafts + published) — admin payloads with body/tags/dates
curl -s -H "Authorization: Bearer $TOKEN" \
  --get "$BASE/api/agent/content/search" --data-urlencode "q=beginnings" | jq

# List drafts
curl -s -H "Authorization: Bearer $TOKEN" "$BASE/api/agent/content?status=draft" | jq

# Create a draft quote
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"type":"quote","title":"On beginnings","body":"> Start where you are."}' \
  "$BASE/api/agent/content" | jq

# Publish
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"published":true}' \
  "$BASE/api/agent/content/<id>/publish" | jq
```

## MCP (optional)

Package: `@anh-pw/mcp` → `packages/mcp`. Works with any MCP host (including Cursor).

```bash
# from repo root
bun install
bun run mcp
```

Cursor MCP config (user or project):

```json
{
  "mcpServers": {
    "anh-pw": {
      "command": "bun",
      "args": ["run", "--cwd", "/absolute/path/to/anh.pw/packages/mcp", "start"],
      "env": {
        "APP_URL": "https://anh.pw",
        "MANAGEMENT_API_TOKEN": "…same-token-as-server…"
      }
    }
  }
}
```

For local dev, set `APP_URL` to `http://localhost:3512`. (`AGENT_API_BASE_URL` still works as a legacy alias.)

### Tools

`get_help`, `list_pages`, `get_page`, `update_page`, `list_content`, `search_content`, `get_content`, `create_content`, `update_content`, `publish_content`, `delete_content`, `check_slug`, `list_media`, `upload_media`, `delete_media`, `list_tags`, `create_tag`, `delete_tag`, `list_comments`, `moderate_comment`

Guardrails: creates default to draft; deletes require `confirm: true`.

`search_content` is for **agent workflow** (find then update/delete/publish). It returns full admin fields (including body / generous excerpt), not the lightweight public `/api/search.json` UI cards.