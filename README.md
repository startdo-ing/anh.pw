# anh.pw

Personal site — Bun + Astro SSR + Svelte + Postgres + Drizzle.

See [docs/README.md](docs/README.md) for product vision.

## Quick start

```bash
cp .env.example .env.local
# Edit DATABASE_URL, SESSION_SECRET, KEYCLOAK_*

bun install
bun run db:migrate
bun run db:seed   # optional dev data
bun run dev       # http://localhost:3460
```

## Scripts

| Command | Description |
|---------|-------------|
| `bun run dev` | Astro dev server on port 3460 |
| `bun run build` | Production build |
| `bun run start` | Run production server |
| `bun run db:migrate` | Apply SQL migrations |
| `bun run db:seed` | Seed sample content |

## Deploy

Home server: Caddy + systemd. See [deploy/caddy/Caddyfile](deploy/caddy/Caddyfile) and [deploy/systemd/startdoing.anh-pw.service](deploy/systemd/startdoing.anh-pw.service).

**Manual deploy:**

```bash
DEPLOY_ROOT=/srv/startdoing/anh-pw bun ./scripts/deploy.mjs
sudo systemctl restart startdoing.anh-pw
```

**GitHub Actions** (push to `main`): [`.github/workflows/deploy-site.yml`](.github/workflows/deploy-site.yml)

Reuses the same secrets as other startdoing home-server workflows (`HOME_SERVER_HOST`, `HOME_SERVER_USER`, `HOME_SERVER_SSH_KEY`, `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`). Add repo-specific:

| Secret | Example |
|--------|---------|
| `HOME_SERVER_ANH_PW_PATH` | `/home/you/startdoing/anh.pw` — git clone path on the server |

Server prerequisites: Bun, `/etc/startdoing/anh-pw.env`, systemd unit installed, Caddy configured.

Backups: [docs/guides/BACKUP.md](docs/guides/BACKUP.md)
