# anh.pw — Feature Roadmap & Progress Tracker

This file tracks multi-phase implementation progress for `anh.pw` so work can be paused and resumed cleanly across sessions or agents.

## Status Summary

| Phase | Scope | Status | Notes |
|---|---|---|---|
| **Phase 1** | Knowledge Graph (Bi-directional Backlinks, Auto-Sync, Maturity Stages, Hover Preview + Right-Side Drawer) | `Done` | Completed 2026-12-08 (`0022_knowledge_graph.sql`) |
| **Phase 2** | Telegram Bot Quick-Capture (Text, Photo→R2, Voice, Slash Commands) | `Done` | Completed 2026-12-08 (owner-only webhook capture + R2 + voice transcription) |
| **Phase 3** | Unified `pgvector` Index → Hybrid Search, Related Items, Ask anh.pw | `Done` | Completed 2026-12-08 (`0023_knowledge_embeddings.sql`, auto-pgvector + JSONB fallback) |
| **Phase 4** | Personal OS (`/now`, `/shelf`, Dynamic OG Cards for notes/quotes/now/shelf) | `Done` | Completed 2026-12-08 (`0024_personal_os.sql`, `/now`, `/shelf`, `/dash/shelf`, OG cards) |

---

## Phase 1: Knowledge Graph (Notes ↔ Articles)

### Checklist
- [x] Schema: `memo_maturity` enum (`seedling | budding | evergreen`), `memos.maturity` column, `knowledge_links` table + idempotent migration (`packages/db/migrations/0022_knowledge_graph.sql`)
- [x] Core library: `[[note:<uuid>]]` / `[[article:<uuid>]]` parser (`apps/site/src/lib/knowledge/refs.ts`), link sync on source save, target title/description auto-sync on update, removed-target tombstone handling (`apps/site/src/lib/models/knowledgeLinks.ts`, hooked into `content.ts` & `memos.ts`)
- [x] APIs: `/api/knowledge/preview.json`, `/api/knowledge/detail.json`, `/api/knowledge/search.json`
- [x] Markdown renderer: render `[[...]]` tokens as interactive knowledge chips/links with live title + removed/unavailable states (`apps/site/src/lib/renderMarkdown.ts`)
- [x] UI: Hover link preview popover + accessible Right-Side Reader Drawer with chained history stack (`apps/site/src/components/KnowledgeGraphOverlay.svelte`)
- [x] UI: "Referenced by" backlinks section on articles and public notes (`apps/site/src/components/KnowledgeBacklinks.svelte`, wired into `posts/[slug].astro` and `notes/[id].astro`)
- [x] UI: Maturity stage badges on public notes (`notes/[id].astro`) + selector in notes editor (`NotesApp.svelte`)
- [x] UI: Stable-ID reference picker modal (`apps/site/src/components/KnowledgeRefPickerModal.svelte`) wired into `PostComposer.svelte` and `NotesApp.svelte`
- [x] Verification: `bun run typecheck` (0 errors), Biome lint on all touched files (0 errors), 15/15 unit tests pass, `astro build` succeeds

### Resume Notes
- **Before testing Phase 1 on local/VPS DB**: apply migration `packages/db/migrations/0022_knowledge_graph.sql` via `bun run db:migrate` (local) or `bun ./scripts/migrate-vps.mjs` (VPS).
- **Ready to start Phase 2**: Telegram Bot Quick-Capture (`apps/site/src/lib/telegram/bot.ts` & `apps/site/src/pages/api/telegram/webhook.ts`).

---

## Phase 2: Telegram Bot Quick-Capture

### Checklist
- [x] Owner-only `TELEGRAM_CHAT_ID` check (`isOwnerTelegramChat`) + `sendTelegramMessage` confirmation helper (`apps/site/src/lib/telegram/bot.ts`, `apps/site/src/pages/api/telegram/webhook.ts`)
- [x] Plain text → `memo` (`private` by default, `#public`, `#seedling|#budding|#evergreen`, `space:<name>`, `#tags`)
- [x] Photo / Image Document → Telegram File API download → R2 upload (`lib/media/storage.ts#saveUpload`) → attached to `memo`
- [x] Voice memo / Audio → download `.ogg` → best-effort R2 upload + OpenAI-compatible `/audio/transcriptions` (`transcribeAudioBuffer`) → draft `memo`
- [x] Slash commands: `/note`, `/daily`, `/link` (via `lib/unfurl.ts`), `/quote`, `/help` (`apps/site/src/lib/telegram/commands.ts` & `capture.ts`)
- [x] Verification & tests: `commands.test.ts` (6/6 passed), `bun run typecheck` (0 errors), Biome check (0 errors), `astro build` succeeded

### Resume Notes
- Optional env vars for voice transcription: `AI_TRANSCRIPTION_ENDPOINT`, `AI_TRANSCRIPTION_API_KEY`, `AI_TRANSCRIPTION_MODEL` (defaults to `AI_ENDPOINT` / `AI_API_KEY` + `whisper-1`).
- **Ready to start Phase 3**: Semantic Search & AI-Native Hub (`pgvector` `knowledge_embeddings`, Hybrid Search, Related Items, Ask anh.pw).

---

## Phase 3: Semantic Search & AI-Native Hub

### Checklist
- [x] Unified `knowledge_embeddings` table (`packages/db/src/schema.ts`, `packages/db/migrations/0023_knowledge_embeddings.sql`) — auto-enables `pgvector` + HNSW index when available, with exact JSONB cosine similarity fallback so migrations never fail
- [x] Strict public-only indexing pipeline (`apps/site/src/lib/ai/embeddings.ts`, `apps/site/src/lib/models/knowledgeEmbeddings.ts`) hooked into `content.ts` & `memos.ts` + CLI backfill (`scripts/reindex-embeddings.ts`) + admin API (`POST /api/dash/knowledge/reindex`)
- [x] Hybrid Search (`apps/site/src/pages/api/search.json.ts`) fusing keyword + semantic results across published articles & public notes via Reciprocal Rank Fusion (RRF)
- [x] Related Notes & Articles (`apps/site/src/components/RelatedKnowledge.svelte`) deduplicated against Phase 1 explicit `knowledge_links` and wired into `posts/[slug].astro` & `notes/[id].astro`
- [x] "Ask anh.pw" grounded RAG (`POST /api/ai/ask`, `/ask` page, `AskBrainWidget.svelte`) with clickable citations opening directly in the Phase 1 Right-Side Drawer + aligned `llms.txt`

### Resume Notes
- After running `0023_knowledge_embeddings.sql`, backfill existing published articles & public notes via `bun ./scripts/reindex-embeddings.ts` (or `POST /api/dash/knowledge/reindex` while logged in as admin).
- Optional env vars: `AI_EMBEDDING_ENDPOINT`, `AI_EMBEDDING_API_KEY`, `AI_EMBEDDING_MODEL` (defaults to `AI_ENDPOINT` / `AI_API_KEY` + `text-embedding-3-small` or `text-embedding-004`).
- **Ready to start Phase 4**: Personal OS Pages (`/now`, `/shelf`, and Dynamic OG Cards for public notes, quotes, `/now`, and `/shelf`).

---

## Phase 4: Personal OS Pages ("Living" Hub)

### Checklist
- [x] `/now` page (`apps/site/src/pages/now.astro`) backed by `site_pages` (`pageKey = 'now'`, editable at `/dash/pages/now/edit`, supports `?format=md`) + live `#now` public notes, currently consuming `/shelf` items, and recent `#daily` highlights (all opening in the Phase 1 Right-Side Drawer)
- [x] `/shelf` (`shelf_items` table in `packages/db/src/schema.ts`, `packages/db/migrations/0024_personal_os.sql`, model `apps/site/src/lib/models/shelf.ts`, admin API `/api/dash/shelf`, `/dash/shelf` CRUD manager with Phase 1 Knowledge Picker, and public `/shelf` gallery linked to Phase 1 Right-Side Drawer)
- [x] Dynamic OG cards (`apps/site/src/lib/og/generateOgImage.ts` & `apps/site/src/pages/og/[...slug].ts`) for `/og/notes/[id].png` (with maturity badge), polished `/og/quotes/[slug].png`, `/og/now.png`, `/og/shelf.png`, and `/og/ask.png`, wired into page `<meta property="og:image">` tags + aligned `llms.txt`

### Deployment Checklist (All 4 Phases — Post-Review Hardened)
- **Code Review Hardening (2026-12-08)**: All Critical, High, and Medium/Low security, privacy, cache, Svelte 5, dark mode, mobile tap, and a11y findings resolved and verified (`bun run typecheck`, Biome 0 errors, 25/25 unit tests, `astro build`).
1. Apply migrations `0022_knowledge_graph.sql`, `0023_knowledge_embeddings.sql`, and `0024_personal_os.sql` via `bun run db:migrate` (local) or `bun ./scripts/migrate-vps.mjs` (VPS).
2. Backfill semantic embeddings for existing published articles & public notes via `bun ./scripts/reindex-embeddings.ts` (or `POST /api/dash/knowledge/reindex` while logged in as admin).
3. Verify Telegram webhook points to `https://anh.pw/api/telegram/webhook` with `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, and `TELEGRAM_WEBHOOK_SECRET` set.
4. Optional env overrides: `AI_TRANSCRIPTION_MODEL` (default `whisper-1`), `AI_EMBEDDING_MODEL` (default `text-embedding-3-small` / `text-embedding-004`).
