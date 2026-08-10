# AI assistants

To manage anh.pw via the Agent Management API:

1. **Always call `GET /api/agent/help` first** (or MCP `get_help`). That response is the live entrypoint: endpoint schemas, examples, workflows, and guardrails.
2. For env/setup only, see [`docs/guides/AGENT-HANDOFF.md`](docs/guides/AGENT-HANDOFF.md) and [`docs/guides/AGENT-API.md`](docs/guides/AGENT-API.md).

You need `APP_URL` (site origin) and `MANAGEMENT_API_TOKEN`. Prefer search → draft → publish. Site pages (`about` / `legal` / `affiliate`) use `/api/agent/pages`.
