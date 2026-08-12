# anh.pw — product vision & technical reference

Personal site at [https://anh.pw](https://anh.pw), self-hosted on a home server (VPS + Caddy).

---

## Stack

| Layer | Choice |
|---|---|
| Runtime | Bun |
| Site | Astro 5 (SSR, Node adapter) |
| Interactive UI | Svelte 5 (Runes) |
| Styling | Tailwind CSS v4 (`@tailwindcss/vite`) |
| Database | PostgreSQL 18 |
| ORM | Drizzle ORM + drizzle-kit |
| Auth (admin) | Keycloak OIDC — see [KEYCLOAK-INTEGRATION-GUIDE](./guides/KEYCLOAK-INTEGRATION-GUIDE.md) |
| Auth (readers) | Keycloak OIDC (separate reader client — social login for comments) |
| Media / CDN | Cloudflare R2 via `assets.anh.pw` |
| Notifications | Telegram Bot (1-click comment moderation) |
| Visual language | Notion Beige palette — see [DESIGN-TOKENS](./guides/DESIGN-TOKENS.md) |

---

## Core idea

**One chronological feed, deeply filtered.**

Every piece of content — post, article, image, link, code snippet, video — lives in a single `content_items` table. The homepage shows a reverse-chronological infinite-scroll feed of everything published. Visitors filter by type or tag. A heatmap shows yearly posting activity and doubles as a date-jump navigation.

### Public routes

| Route | Purpose |
|---|---|
| `/` | Infinite feed — all types, reverse-chron, filterable by type + tag |
| `/[slug]` | Detail page for any content item + comments |
| `/tags` | Tag cloud (weighted by usage) |
| `/about` | Static about page |
| `/api/feed.json` | Cursor-paginated JSON feed (type, tag, date filters) |
| `/api/heatmap.json` | 365-day post-count data for the heatmap |
| `/api/search.json` | Full-text search (ILIKE on title/body/summary) |
| `/api/comments/:contentId` | GET approved comments; POST new comment |

### Content types

| Type | Icon | Description |
|---|---|---|
| `post` | ✏️ | Short personal entries |
| `article` | 📰 | Long-form with full Markdown body |
| `image` | 📸 | Photo-first, caption optional |
| `link` | 🔗 | External URL + optional note; click goes straight to external site |
| `code` | 💻 | Code snippet or project note |
| `video` | 🎥 | Video embed or self-hosted |

### POSSE cross-posting

When publishing, the admin can tick which channels to syndicate to. Channels are stored as `posse_channels` JSONB on `content_items`. Real clients post `title + summary + canonical URL` to:

- 𝕏 (Twitter API v2 via OAuth 1.0a)
- Facebook Graph API (Page feed)
- Zalo OA API (article create + token refresh)
- LinkedIn UGC Posts API

Credentials live in env (`POSSE_*`). Use **Test credentials** in the composer, or `POST /api/dash/posse/verify.json`, to validate tokens. Set `POSSE_DRY_RUN=1` to simulate without leaving the server. Full setup: [POSSE.md](./guides/POSSE.md).

---

## Content model

```sql
-- Enums
content_type:   post | article | image | link | code | video
content_status: draft | published
comment_status: pending | approved | spam
user_role:      admin

-- Admin users (Keycloak-backed)
users
  id uuid PK
  keycloak_sub text UNIQUE
  email text UNIQUE
  display_name text
  role user_role DEFAULT 'admin'
  is_active boolean DEFAULT true
  created_at, updated_at

-- All content
content_items
  id uuid PK
  type content_type
  slug text UNIQUE
  title text
  summary text
  body text (Markdown)
  external_url text          -- for links
  status content_status DEFAULT 'draft'
  published_at timestamptz
  posse_channels jsonb       -- { x, facebook, zalo, linkedin }
  created_at, updated_at

-- Tags (many-to-many with content)
tags            id, name UNIQUE, slug UNIQUE
content_tags    content_item_id FK, tag_id FK  (composite PK)

-- Media (Cloudflare R2)
media_assets    id, filename, mime, size, storage_path, cdn_url, width, height
content_media   content_item_id FK, media_asset_id FK, display_order  (composite PK)

-- Reader identity (social login via Keycloak reader client)
commentors
  keycloak_sub text PK
  display_name text
  avatar_url text
  approved_count integer DEFAULT 0   -- incremented on each approval
  is_trusted boolean DEFAULT false   -- true when approved_count >= 3

-- Comments (moderated)
comments
  id uuid PK
  content_item_id FK → content_items
  commentor_sub FK → commentors
  body text
  status comment_status DEFAULT 'pending'
  auto_approved boolean DEFAULT false  -- true if commentor.is_trusted at submit time
  created_at
```

**Trust threshold** — after 3 approved comments, `is_trusted` is set to `true` and future comments auto-approve without moderation.

---

## Auth flows

### Admin (`/dash`)

1. Visit `/auth` → redirect to Keycloak admin client
2. Keycloak callback → `/auth/callback` exchanges code for tokens
3. If no local users exist → `/setup/first-admin` to bootstrap the first admin account
4. Session stored as HMAC-signed cookie (`SESSION_SECRET`); 7-day TTL
5. All `/dash` and `/api/dash/*` routes are protected by middleware

### Readers (comments)

1. Click "Đăng nhập để bình luận" → redirect to Keycloak reader client
2. Callback → `/auth/reader-callback` sets `readerAuth` in session
3. Session is shared; reader identity separate from admin identity
4. Commentors logged out via `/auth/logout` (clears entire session)

---

## Admin — `/dash`

Private CMS, admin-only. Sidebar nav with:

| Section | Routes |
|---|---|
| Overview | `/dash` — stats cards (published, drafts, pending comments, tags), recent content table |
| Posts | `/dash/posts` — filter by type/status; `/dash/posts/new`; `/dash/posts/[id]/edit` |
| Media | `/dash/media` — R2-backed media library (requires `R2_*` + `CDN_BASE_URL`) |
| Tags | `/dash/tags` — create/delete, usage counts |
| Comments | `/dash/comments` — Pending / Approved / Spam tabs; approve/reject/block actions |

**Comment moderation also works via Telegram** — each pending comment triggers a bot message with inline keyboard buttons `[✅ Approve] [❌ Reject] [🚫 Block Spam]`. Callback handled at `POST /api/telegram/webhook`.

### Editor

Markdown textarea with live-updating character/tag counts. POSSE checkboxes on the sidebar. Save draft or publish in one click.

---

## Comments

Readers sign in with Keycloak (social / SSO). Anonymous comments are not supported.

| Step | Behaviour |
|---|---|
| Submit | Saved as `pending`; site shows "Bình luận đang chờ duyệt 🙏" |
| Auto-approve | If `commentor.is_trusted` → immediately `approved`, no notification |
| Notification | Telegram bot message with approve/reject/block buttons |
| Approve | Sets `approved`, increments `approvedCount`; if count ≥ 3 → `isTrusted = true` |
| Reject | Returns to `pending` (or admin re-reviews) |
| Block | Marks `spam`; future comments from that sub are not auto-approved |

---

## Media / CDN

Media assets are uploaded from the dash to **Cloudflare R2** (S3 API). Metadata is stored in `media_assets`; public URLs use `CDN_BASE_URL`.

| Env var | Purpose |
|---|---|
| `R2_ACCOUNT_ID` | Cloudflare account ID (R2 S3 endpoint host) |
| `R2_ACCESS_KEY_ID` | R2 API token access key |
| `R2_SECRET_ACCESS_KEY` | R2 API token secret |
| `R2_BUCKET_NAME` | Bucket name |
| `CDN_BASE_URL` | Public base URL (e.g. `https://assets.anh.pw`) |

---

## Environment variables

See [`.env.example`](../.env.example) for the full list. Required:

```
APP_URL                          # e.g. https://anh.pw
DATABASE_URL                     # postgres://...
SESSION_SECRET                   # ≥ 32 chars, random

KEYCLOAK_URL                     # e.g. https://auth.bizchain.vn
KEYCLOAK_REALM
KEYCLOAK_CLIENT_ID               # admin client
KEYCLOAK_CLIENT_SECRET

KEYCLOAK_READER_CLIENT_ID        # reader/social client
KEYCLOAK_READER_CLIENT_SECRET

TELEGRAM_BOT_TOKEN               # optional — comment moderation
TELEGRAM_CHAT_ID
TELEGRAM_WEBHOOK_SECRET

R2_ACCOUNT_ID                    # media uploads (Cloudflare R2)
R2_ACCESS_KEY_ID
R2_SECRET_ACCESS_KEY
R2_BUCKET_NAME
CDN_BASE_URL

# Optional POSSE_* — see docs/guides/POSSE.md
```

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

Self-hosted via Caddy (reverse proxy) + Docker Compose. See [deploy/](../deploy/) and [BACKUP.md](./guides/BACKUP.md).

```
Internet → Caddy (anh.pw) → Astro SSR (port 3512)
                           → assets.anh.pw (Cloudflare R2)
                           → Keycloak (auth.bizchain.vn)
```

---

## Related docs

- [Agent handoff (CLI / machine agents)](./guides/AGENT-HANDOFF.md) — start here for external agents; prefer live `GET /api/agent/help`
- [Agent Management API + MCP](./guides/AGENT-API.md)
- [Keycloak integration](./guides/KEYCLOAK-INTEGRATION-GUIDE.md)
- [Design tokens](./guides/DESIGN-TOKENS.md)
- [Backup & smoke tests](./guides/BACKUP.md)
