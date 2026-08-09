# anh.pw

Personal site — Bun + Astro 5 SSR + Svelte 5 + PostgreSQL + Drizzle ORM.

→ [docs/README.md](docs/README.md) — full product vision, content model & auth flows

## Quick start

```bash
cp .env.example .env.local
# Edit DATABASE_URL, SESSION_SECRET, KEYCLOAK_* at minimum

bun install
bun run db:generate   # generate SQL from schema
bun run db:migrate    # apply migrations
bun run dev           # http://localhost:3512
```

## Scripts

| Command | Description |
|---|---|
| `bun run dev` | Astro dev server (port 3512, auto-reloads) |
| `bun run build` | Production build (`packages/db` → `apps/site`) |
| `bun run start` | Run the production Node server |
| `bun run db:generate` | Generate SQL migrations from Drizzle schema |
| `bun run db:migrate` | Apply pending migrations to the database |
| `bun run typecheck` | Type-check all packages with `tsc` |
| `bun run lint` | Biome lint across the monorepo |
| `bun run lint:fix` | Biome lint + auto-fix |
| `bun run format` | Biome format (write) |
| `bun run check` | format + typecheck + lint (CI gate) |

## Monorepo layout

```
apps/
  site/          # Astro 5 SSR site (the main app)
packages/
  db/            # Drizzle schema + client (shared)
deploy/
  caddy/         # Caddyfile
  systemd/       # systemd service unit
docs/
  README.md      # Product vision & technical reference
  guides/        # Keycloak setup, design tokens, backup
scripts/
  deploy.mjs     # Manual deploy helper
```

## Deploy

Self-hosted: Caddy reverse proxy + systemd. See [deploy/caddy/Caddyfile](deploy/caddy/Caddyfile) and [deploy/systemd/](deploy/systemd/).

**Manual deploy:**

```bash
DEPLOY_ROOT=/srv/startdoing/anh.pw bun ./scripts/deploy.mjs
sudo systemctl restart startdoing.anh-pw
```

**GitHub Actions** (push to `main`): [`.github/workflows/deploy-site.yml`](.github/workflows/deploy-site.yml)

Uses shared home-server secrets (`HOME_SERVER_HOST`, `HOME_SERVER_USER`, `HOME_SERVER_SSH_KEY`, `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`) plus:

| Secret | Value |
|---|---|
| `HOME_SERVER_ANH_PW_PATH` | Git clone path on the server, e.g. `/home/you/startdoing/anh.pw` |

Server prerequisites: Bun, `/etc/startdoing/anh.pw.env`, systemd unit installed, Caddy configured.

Backups: [docs/guides/BACKUP.md](docs/guides/BACKUP.md)

## AI assistants

Machine agents managing this site: read [`AGENT.md`](./AGENT.md) → [`docs/guides/AGENT-HANDOFF.md`](./docs/guides/AGENT-HANDOFF.md).
