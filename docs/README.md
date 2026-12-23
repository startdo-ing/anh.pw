# anh.pw — product map & technical reference

Personal site and private second-brain workspace at [https://anh.pw](https://anh.pw), self-hosted behind Caddy on a VPS.

---

## Stack

| Layer | Choice |
|---|---|
| Runtime | Bun |
| Site | Astro 7 (SSR, Node standalone adapter) |
| Interactive UI | Svelte 5 (Runes) |
| Styling | Tailwind CSS v4 (`@tailwindcss/vite`) + CSS custom properties |
| Database | PostgreSQL |
| ORM | Drizzle ORM + drizzle-kit |
| Auth (admin) | Keycloak OIDC — see [KEYCLOAK-INTEGRATION-GUIDE](./guides/KEYCLOAK-INTEGRATION-GUIDE.md) |
| Auth (readers) | Keycloak OIDC (separate reader client — social login for comments) |
| Media / CDN | Cloudflare R2 via `assets.anh.pw` |
| Notifications | Telegram Bot (comment moderation + owner quick-capture) |
| Agents | Scoped Bearer API (`/api/agent/*`) + MCP (`packages/mcp`) |

---

## Core idea

**Public publishing + a private Personal OS.**

The public site is a chronological, filterable feed of posts, articles, quotes, links, images, code, and video. The private workspace at `/notes` is the second brain: fleeting notes that can mature into public knowledge, plus tasks, calendar, journal, people, goals, and a life calendar.

`/notes` does not yet include a first-class inventory for physical things or digital assets. See the root [README.md](../README.md) for the current `/notes` view list.

### Public routes

| Route | Purpose |
|---|---|
| `/` | Infinite feed — all types, reverse-chron, filterable by type + tag |
| `/posts`, `/articles`, `/quotes`, `/links`, `/images`, `/code`, `/videos` | Type indexes |
| `/[slug]` or `/posts/[slug]` | Detail page for a content item + comments |
| `/notes/[id]` | Public or password-protected note |
| `/public-notes` | Public notes index |
| `/daily`, `/daily/[date]` | Daily archive |
| `/now` | Living now page |
| `/shelf` | Public reading / watching shelf |
| `/ask` | Grounded RAG over published content and public notes |
| `/features` | Public feature showcase |
| `/tags` | Tag cloud |
| `/about`, `/legal`, `/affiliate` | Editable site pages |
| `/me` | Signed-in reader profile |
| `/llms.txt` | Public AI discovery index |
| `/api/feed.json` | Cursor-paginated JSON feed |
| `/api/heatmap.json` | Post-count data for the heatmap |
| `/api/search.json` | Hybrid keyword + semantic search |
| `/api/comments/:contentId` | GET approved comments; POST new comment |

### Content types

| Type | Description |
|---|---|
| `post` | Short personal entries |
| `article` | Long-form Markdown, optional translations (`vi` / `en` / `zh`) |
| `quote` | Quote card with optional Markdown notes |
| `image` | Photo-first, caption optional |
| `link` | External URL + optional note |
| `code` | Code snippet or project note |
| `video` | Video embed or self-hosted |

Statuses include `draft`, `scheduled`, `published` / `public`, `unlisted`, and `protected` (Argon2id password).

### POSSE cross-posting

When publishing, the admin can tick which channels to syndicate to. Channels are stored as `posse_channels` JSONB on `content_items`. Real clients post `title + summary + canonical URL` to:

- 𝕏 (Twitter API v2 via OAuth 1.0a)
- Facebook Graph API (Page feed)
- Zalo OA API (article create + token refresh)
- LinkedIn UGC Posts API

Credentials live in env (`POSSE_*`). Use **Test credentials** in the composer, or `POST /api/dash/posse/verify.json`, to validate tokens. Set `POSSE_DRY_RUN=1` to simulate without leaving the server. Full setup: [POSSE.md](./guides/POSSE.md).

---

## `/notes` — private Personal OS

Admin-only (`/notes` and `/api/notes/*` require the Keycloak admin session). Public notes can still be opened at `/notes/[id]` when visibility is `public` or `protected`.

| View | Query | What it manages |
|---|---|---|
| Timeline | `/notes` | Notes, Spaces, PIN locks, tags, maturity, `[[knowledge refs]]` |
| Tasks | `?view=tasks` | Agenda / table, priorities, due dates |
| Calendar | `?view=calendar` | Notes, tasks, MRs, events, lunar dates |
| Journal | `?view=journal` | Day → year reflections + AI coach |
| People | `?view=people` | CRM dossiers, files about a person, keep-in-touch |
| Goals | `?view=goals` | Pillars, outcomes, rhythms, check-ins |
| Life | `?view=life` | Life calendar, chapters, milestones |
| Attachments | `?view=attachments` | Files on notes |
| Trash | `?view=trash` | Soft-deleted notes |

Related capture: Telegram owner commands (`/note`, `/daily`, `/link`, `/quote`, `/person`, `/mr`, `/event`, `/diary`, `/goal`), clipboard save, PWA install, Agent API notes endpoints.

**Shelf** (`shelf_items`) tracks books, papers, videos, podcasts, and courses — consumption, not owned software or hardware.

**Person assets** (`person_assets`) are photos and documents attached to a person (ID, contract, etc.), not a household or digital-asset register.

Knowledge graph: `[[note:<uuid>]]` / `[[article:<uuid>]]`, backlinks, maturity (`seedling` → `budding` → `evergreen`), hover preview, reader drawer. Semantic index: `knowledge_embeddings`.

Shipped Personal OS phases are tracked in [ROADMAP.md](./ROADMAP.md).

---

## Content model (high level)

Canonical schema lives in [`packages/db/src/schema.ts`](../packages/db/src/schema.ts). Main groups:

- **Publishing:** `users`, `content_items`, `content_translations`, `tags`, `media_assets`, `comments`, `commentors`, `slug_aliases`, `reserved_paths`, `site_pages`
- **Notes:** `memos` (visibility, maturity, space, JSON metadata for tags/tasks/geo/custom properties)
- **Knowledge:** `knowledge_links`, `knowledge_embeddings`
- **Personal OS:** `shelf_items`, `people`, `person_assets`, `schedule_items`, `journal_entries`, `goals`, `life_calendar_profile`, `life_chapters`, `life_milestones`
- **Agents:** `api_tokens`

**Trust threshold** — after 3 approved comments, `is_trusted` is set to `true` and future comments auto-approve without moderation.

---

## Auth flows

### Admin (`/dash`, `/notes`)

1. Visit `/auth` → redirect to Keycloak admin client
2. Keycloak callback → `/auth/callback` exchanges code for tokens
3. If no local users exist → `/setup/first-admin` to bootstrap the first admin account
4. Session stored as HMAC-signed cookie (`SESSION_SECRET`)
5. `/dash`, `/notes`, `/api/dash/*`, and `/api/notes/*` are protected by middleware

### Readers (comments)

1. Click the comment login control → redirect to Keycloak reader client
2. Callback → `/auth/reader-callback` sets `readerAuth` in session
3. Session is shared; reader identity is separate from admin identity
4. Commentors log out via `/auth/reader-logout` (or `/auth/logout`, which clears the whole session)

---

## Admin — `/dash`

Private CMS, admin-only. Sidebar nav:

| Section | Routes |
|---|---|
| Overview | `/dash` — stats, recent content, API tokens |
| Posts | `/dash/posts`, `/dash/posts/new`, `/dash/posts/[id]/edit` |
| Media | `/dash/media` — R2-backed media library |
| Tags | `/dash/tags` |
| Reserved paths | `/dash/reserved-paths` |
| Comments | `/dash/comments` — Pending / Approved / Spam |
| Pages | `/dash/pages` — about / legal / affiliate / now / features, per locale |
| Shelf | `/dash/shelf` |
| Prompts | `/dash/prompts` |
| Tokens | `/dash/tokens` |
| Settings | `/dash/settings` |

**Comment moderation also works via Telegram** — each pending comment can trigger a bot message with approve / reject / block actions. Callback handled at `POST /api/telegram/webhook`. The same bot accepts owner quick-capture.

### Editor

Markdown composer with live preview, media library, POSSE checkboxes, translations, schedule, visibility, and knowledge-ref picker. Save draft or publish from the dash.

---

## Comments

Readers sign in with Keycloak (social / SSO). Anonymous comments are not supported.

| Step | Behaviour |
|---|---|
| Submit | Saved as `pending` until moderation |
| Auto-approve | If `commentor.is_trusted` → immediately `approved` |
| Notification | Telegram bot message with approve/reject/block buttons |
| Approve | Sets `approved`, increments `approvedCount`; if count ≥ 3 → `isTrusted = true` |
| Reject | Returns the comment to the moderation queue |
| Block | Marks `spam` |

---

## Media / CDN

Media assets are uploaded from the dash or notes to **Cloudflare R2** (S3 API). Metadata is stored in `media_assets`; public URLs use `CDN_BASE_URL`. Locked-Space note media stays hidden even after the note is recycled.

| Env var | Purpose |
|---|---|
| `R2_ACCOUNT_ID` | Cloudflare account ID (R2 S3 endpoint host) |
| `R2_ACCESS_KEY_ID` | R2 API token access key |
| `R2_SECRET_ACCESS_KEY` | R2 API token secret |
| `R2_BUCKET_NAME` | Bucket name |
| `CDN_BASE_URL` | Public base URL (e.g. `https://assets.anh.pw`) |

---

## Environment variables

See [`.env.example`](../.env.example) for the full list. Required at minimum:

```
APP_URL                          # e.g. https://anh.pw
DATABASE_URL                     # postgres://...
SESSION_SECRET                   # ≥ 32 chars, random

KEYCLOAK_URL                     # e.g. https://auth.anh.pw
KEYCLOAK_REALM
KEYCLOAK_CLIENT_ID               # admin client
KEYCLOAK_CLIENT_SECRET

KEYCLOAK_READER_CLIENT_ID        # reader/social client
KEYCLOAK_READER_CLIENT_SECRET
```

Optional groups: `R2_*` / `CDN_BASE_URL`, `TELEGRAM_*`, `POSSE_*`, `AI_*`, `MANAGEMENT_API_TOKEN`.

---

## Running locally

```bash
# 1. Copy env
cp .env.example .env.local
# Fill in DATABASE_URL, SESSION_SECRET, KEYCLOAK_*, etc.

# 2. Install
bun install

# 3. Migrate DB
bun run db:generate
bun run db:migrate

# 4. Dev server (port 3512)
bun run dev
```

---

## Deployment

Self-hosted via Caddy (reverse proxy) + systemd. See [deploy/](../deploy/) and the root [README.md](../README.md) deploy section.

```
Internet → Caddy (anh.pw) → Astro SSR (port 3512)
                           → assets.anh.pw (Cloudflare R2)
                           → Keycloak (auth.anh.pw)
```

GitHub Actions builds on the home runner and deploys to the VPS over SSH. Migrations run on the VPS.

---

## Related docs

- [Root README](../README.md) — quick start, scripts, deploy
- [Roadmap](./ROADMAP.md) — Personal OS phases
- [Agent handoff (CLI / machine agents)](./guides/AGENT-HANDOFF.md) — start here for external agents; prefer live `GET /api/agent/help`
- [Agent Management API + MCP](./guides/AGENT-API.md)
- [Keycloak integration](./guides/KEYCLOAK-INTEGRATION-GUIDE.md)
- [POSSE](./guides/POSSE.md)
- [Markdown editor replication](./guides/MARKDOWN-EDITOR-REPLICATION.md)
