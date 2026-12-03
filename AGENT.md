# AI assistants

To manage anh.pw via the Agent Management API:

1. **Create an API token** in `/dash/` or `/dash/tokens` (or use `MANAGEMENT_API_TOKEN` in server env).
2. **Always call `GET /api/agent/help` first** (or MCP `get_help`) — or fetch `GET /api/agent/openapi.json` for OpenAPI 3.1 schemas.
3. Public site discovery for AI readers: `GET /llms.txt`. Public posts, quotes, pages, and public notes also return Markdown via `Accept: text/markdown` or `?format=md`.
4. For setup & full workflows, see [`docs/guides/AGENT-HANDOFF.md`](docs/guides/AGENT-HANDOFF.md) and [`docs/guides/AGENT-API.md`](docs/guides/AGENT-API.md).

You need `APP_URL` (site origin) and an API token (`Authorization: Bearer <token>`). Prefer search → draft → publish.
