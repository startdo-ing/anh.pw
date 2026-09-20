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
  deploy.mjs         # Release rsync + symlink flip (home → VPS)
  migrate-vps.mjs    # Orchestrate DB migrate on the VPS over SSH
  remote-migrate.sh  # Sourced-env migrate runner (executes on the VPS)
```

## Deploy

Self-hosted: Caddy reverse proxy + systemd on the VPS. The GitHub Actions runner lives on the home server (`runs-on: [self-hosted, home]`) and syncs to production over SSH.

See [deploy/caddy/Caddyfile](deploy/caddy/Caddyfile) and [deploy/systemd/](deploy/systemd/).

**GitHub Actions** (push to `main`): [`.github/workflows/deploy-site.yml`](.github/workflows/deploy-site.yml)

1. Build on home. `/etc/startdoing/anh.pw.env` stays the source of truth (`root:startdoing` 640); keep `DATABASE_URL` on `127.0.0.1`.
2. Overwrite that env file on the VPS.
3. Apply migrations **on the VPS** via `ssh bizchain` (`bun ./scripts/migrate-vps.mjs`). Postgres is localhost-only there; do not migrate from home.
4. Rsync the release into `/srv/startdoing/anh.pw` on the VPS and flip `current`.
5. Sync Caddy if needed, then `systemctl restart startdoing.anh.pw` on the VPS.

SSH from the runner: host alias `bizchain` → `root@103.77.160.220` using `~/.ssh/vps_deploy`.

| Secret / env | Value |
|---|---|
| `VPS_DEPLOY_PATH_ANH_PW` | Deploy root on the VPS, e.g. `/srv/startdoing/anh.pw` |

Home prerequisites: Bun, `/etc/startdoing/anh.pw.env`, working `ssh bizchain`.
VPS prerequisites: systemd unit `startdoing.anh.pw`, Caddy site config, deploy path writable by root.

**Manual deploy from home:**

```bash
bun ./scripts/migrate-vps.mjs --remote-host bizchain
bun ./scripts/deploy.mjs \
  --source apps/site/dist \
  --target-path /srv/startdoing/anh.pw \
  --sha "$(git rev-parse HEAD)" \
  --remote-host bizchain
ssh bizchain 'systemctl restart startdoing.anh.pw'
```

Backups: [docs/guides/BACKUP.md](docs/guides/BACKUP.md)

## AI assistants

Machine agents managing this site: read [`AGENT.md`](./AGENT.md) → [`docs/guides/AGENT-HANDOFF.md`](./docs/guides/AGENT-HANDOFF.md).
