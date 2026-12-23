# anh.pw

Personal site and private second-brain workspace — Bun + Astro 7 SSR + Svelte 5 + PostgreSQL + Drizzle ORM.

- Public site: publishing, digital garden, `/now`, `/shelf`, `/ask`
- Private workspace: [`/notes`](https://anh.pw/notes) — notes, tasks, calendar, journal, people, goals, life calendar
- Admin CMS: `/dash`

→ [docs/README.md](docs/README.md) — product map, content model, and auth flows  
→ [docs/ROADMAP.md](docs/ROADMAP.md) — Personal OS phases already shipped

## What `/notes` covers today

`/notes` is the admin-only Personal OS. Current views:

| View | Purpose |
|---|---|
| Timeline | Fleeting notes, Spaces, PIN-locked Spaces, tags, maturity, knowledge links |
| Tasks | Agenda, table, priorities, due dates, checklist notes |
| Calendar | Notes, tasks, MRs, events, Vietnamese lunar dates |
| Journal | Day / week / month / quarter / year reflections |
| People | Relationship CRM, dossiers, keep-in-touch, person files |
| Goals | Life pillars, outcome/rhythm goals, check-ins |
| Life | Life calendar, chapters, milestones |
| Attachments | Files attached to notes |
| Trash | Soft-deleted notes |

Nearby public Personal OS pages: `/now`, `/shelf` (books, papers, videos, podcasts, courses), `/daily`.

`/notes` does **not** yet have a first-class inventory for physical things (machines, PCs, laptops) or digital assets (subscriptions, purchased software, licenses). Notes, custom properties, attachments, tasks, and calendar dates can stand in for a while; they are not a structured Things register.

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
| `bun run start` | Run the production server |
| `bun run db:generate` | Generate SQL migrations from Drizzle schema |
| `bun run db:migrate` | Apply pending migrations to the database |
| `bun run db:seed` | Seed local sample data |
| `bun run typecheck` | Type-check db, site, and MCP packages |
| `bun run lint` | Biome lint across the monorepo |
| `bun run lint:fix` | Biome lint + auto-fix |
| `bun run format` | Biome format (write) |
| `bun run check` | format + typecheck + lint (CI gate) |
| `bun run test` | Unit tests under `apps/site/src` |
| `bun run test:e2e` | Playwright end-to-end tests |
| `bun run mcp` | Start the MCP server (`packages/mcp`) |

After editing a `.svelte` file, also run `bunx svelte-check --threshold error` in `apps/site`.

## Monorepo layout

```
apps/
  site/          # Astro 7 SSR site (public pages, /notes, /dash)
packages/
  db/            # Drizzle schema + client (shared)
  mcp/           # MCP server wrapping the Agent Management API
deploy/
  caddy/         # Caddyfile
  systemd/       # systemd service unit
docs/
  README.md      # Product map & technical reference
  ROADMAP.md     # Personal OS implementation tracker
  guides/        # Keycloak, POSSE, agent API / handoff, markdown editor
  plans/         # Historical notes/publishing plan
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
2. Copy that env file to the VPS only when it is missing, or when a manual run sets `sync_env`. Existing VPS secrets and `DATABASE_URL` stay untouched on normal deploys.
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

## AI assistants

Machine agents managing this site: read [`AGENT.md`](./AGENT.md) → [`docs/guides/AGENT-HANDOFF.md`](./docs/guides/AGENT-HANDOFF.md).
