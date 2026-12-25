/**
 * Proactive and Inbox (workstream C): inbox items, triage suggestions, share/clip/email sources.
 *
 * Placeholder: this file is owned by its feature team. Tables go here and in
 * `packages/db/migrations/0037_*.sql` (hand-written, idempotent).
 *
 * Rules:
 * - Import only from `drizzle-orm` / `drizzle-orm/pg-core`. Never import from
 *   `../schema`: this file is re-exported from it, and that would be a cycle.
 * - Declare foreign keys to tables in `schema.ts` in the SQL migration only.
 * - Personal tables have no `user_id`: the app has a single owner.
 */
export {}
