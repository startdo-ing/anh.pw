# anh.pw — product vision

Personal site at [https://anh.pw](https://anh.pw), self-hosted on a home server.

---

## Stack

| Layer | Choice |
|-------|--------|
| Runtime | Bun |
| Site | Astro 6.4.4 |
| Interactive UI | Svelte 5.56.2 |
| Database | Postgres 18 |
| ORM | Drizzle |
| Auth (admin only) | Keycloak — see [KEYCLOAK-INTEGRATION-GUIDE](./guides/KEYCLOAK-INTEGRATION-GUIDE.md) |
| Visual language | Notion Beige — see [design.md](../design.md) |

---

## Core idea

**One spatial surface, four filtered views.**

Every piece of content — blog post, quote, link, image — is a **block** on a 2D canvas. The visitor pans and zooms with mouse or keyboard. Clicking a block animates it to fullscreen to read the full content.

The four public routes are not four different apps. They are the **same canvas component** with different filters:

| Route | Filter | Purpose |
|-------|--------|---------|
| `/` | All types, mixed | Homepage — random subset of blocks on each visit |
| `/daily/*` | Posts | Writings, tags, comments |
| `/quotes/*` | Quotes | Curated quote collection |
| `/links/*` | Links | Saved links, articles, bookmarks |

Global affordances on every canvas view:

- **Search** — fixed icon top-right, or `Ctrl+K` / `Ctrl+F` → floating spotlight-style query over title, body, and tags
- **Deep links** — each block has a canonical URL (e.g. `/daily/my-post`) for sharing and SEO; opening that URL lands directly in fullscreen for that block

### Canvas vs. classic pages (important)

The canvas is the **discovery layer**. Each item still has a normal server-rendered detail page behind the fullscreen animation so that:

- Search engines can index content
- Links work without JavaScript
- Accessibility tools get a real document, not only a spatial UI

Homepage “sexy” direction: warm Notion Beige palette, generous whitespace, blocks as soft cards with subtle depth — calm and explorable, not flashy.

### Canvas layout

**Auto-layout with manual nudge.**

- When you publish (or update) content, the app **places blocks automatically** — e.g. grid or force-directed packing so nothing overlaps and new items get a sensible slot.
- In `/dash`, you can **nudge** a block: drag on a mini-map or edit `canvas_x` / `canvas_y` offsets so important pieces sit where you want.
- Stored coordinates are **offsets from the auto-computed position**, not the only source of truth — re-layout on publish should respect nudges where possible.

### Homepage behavior

On each first visit to `/`, show a **random sample** of published blocks (all types). Refresh or return later → a new random set. Filtered routes (`/daily`, `/quotes`, `/links`) show all items of that type, laid out the same way (not random).

### Link blocks

On the canvas, clicking a **link** block opens the **external URL in a new tab** (`target="_blank"`, `rel="noopener"`). Optional on-site note page at `/links/:slug` still exists for SEO and your commentary; the canvas gesture is “go to the thing,” not “open a reader on anh.pw first.”

### Who can create content

**Author-only.** This is a personal site — only you publish posts, quotes, and links, via `/dash` after Keycloak login. The public site is read-only. Visitors may leave moderated comments on posts; they cannot create or edit any site content.

---

## Content model (draft)

```
content_items
  id, type (post | quote | link | image)
  slug, title, summary, body (markdown)
  status (draft | published)
  published_at
  canvas_offset_x, canvas_offset_y   -- manual nudge on top of auto-layout
  created_at, updated_at

tags, content_tags            -- many-to-many

media_assets
  id, filename, mime, size, storage_path, created_at

comments
  id, content_item_id
  author_name, author_email
  body, status (pending | approved | spam)
  verification_token          -- optional email confirm
  created_at
```

Posts get tags and comments. Quotes and links are lighter (title + body or URL + note). Images can be first-class blocks or inline in markdown.

---

## Admin — `/dash`

Private CMS for you only. Sign in via Keycloak (`auth.startdo.ing`), same pattern as other startdoing apps.

**v1 editor (GitHub-style):**

1. Tab **Write** — plain markdown textarea
2. Tab **Preview** — rendered HTML

Paste or upload an image in Write → server stores the file → inserts `![alt](/media/…)` at the caret. No WYSIWYG in v1; add later if needed.

**Dash capabilities:**

- CRUD for all content types
- Publish / unpublish
- Mini-map preview with drag-to-nudge (offsets applied on top of auto-layout)
- Comment moderation queue (approve / reject / mark spam)
- Tag management

---

## File storage (no S3 required for v1)

On a home server, start simple:

| Concern | v1 approach |
|---------|-------------|
| Where files live | Local disk, e.g. `data/uploads/` or a Docker volume |
| Metadata | `media_assets` table in Postgres |
| Serving | App route `/media/:id` or static files behind reverse proxy |
| Backups | Filesystem backup + Postgres dump |

**Later**, if you want an S3-compatible API (MinIO on the same box, or Cloudflare R2), keep the same `media_assets` abstraction — only the storage driver changes.

---

## Comments — proposed design

**Visitors do not register.** Form: name, email, comment.

| Step | Behavior |
|------|----------|
| Submit | Save as `pending`; show “Thanks, awaiting moderation” |
| Email | If email looks valid, send a **verification link** (not just a copy). Clicking confirms the address and optionally lets them edit/delete their comment within a time window |
| Moderation | You approve in `/dash`; only `approved` comments render on the post |
| Your replies | v1: reply from dash only (shown on site). v2: optional email thread via Reply-To |

**Abuse controls (lightweight):**

- Rate limit by IP (e.g. 3 comments / hour)
- Honeypot field
- Optional Cloudflare Turnstile if spam appears
- No anonymous edit after verification window closes

Public conversation on the post is **your choice per thread** — you can keep email as the “official” channel and use the site as a curated subset.

---

## Suggested build order

Ship value early; add the canvas once content exists.

1. **Foundation** — Astro + Postgres + Drizzle, design tokens, Keycloak `/dash` login
2. **Content** — markdown posts, tags, media upload, classic list + detail pages at `/daily/*`
3. **Collections** — quotes and links with the same CRUD + detail pages
4. **Canvas** — spatial homepage and filtered views; block → fullscreen animation
5. **Search** — spotlight (`Ctrl+K`) over indexed content
6. **Comments** — form, moderation, email verification

---

## Related docs

- [Design tokens](./guides/DESIGN-TOKENS.md)
- [Keycloak integration](./guides/KEYCLOAK-INTEGRATION-GUIDE.md)
- [Backup & smoke tests](./guides/BACKUP.md)
- [Visual source of truth](../design.md)
