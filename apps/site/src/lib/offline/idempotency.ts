/**
 * Writes that may be sent twice. A device that loses its connection mid-request
 * cannot know whether the write arrived, so it sends the same write again with
 * the same `Idempotency-Key`; the second one must not write again.
 *
 * The key is claimed before the write. Nothing but the id of the touched row is
 * kept, and a request without the header behaves exactly as before.
 */
import { db } from "@anh-pw/db"
import { offlineWriteKeys } from "@anh-pw/db/schema"
import { and, eq, lt } from "drizzle-orm"
import { jsonError } from "../api/jsonResponse"
import { IDEMPOTENCY_HEADER } from "./types"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** A claim this old belongs to a request that died half-way: it may be taken over. */
const STALE_CLAIM_MS = 60_000
const KEEP_MS = 90 * 86_400_000

export interface IdempotentWrite {
  /** e.g. "note.create". The same key under another scope is refused. */
  scope: string
  /**
   * Performs the write. `key` is the validated key, or null when none was sent.
   * Return the id of the touched row with the response.
   */
  run(key: string | null): Promise<{ response: Response; entityId?: string | null }>
  /** The answer for a write that already happened. Must not write anything. */
  replay(entityId: string | null): Promise<Response>
}

export async function withIdempotency(
  request: Request,
  write: IdempotentWrite,
  now: Date = new Date(),
): Promise<Response> {
  const raw = request.headers.get(IDEMPOTENCY_HEADER)
  if (raw === null) return (await write.run(null)).response
  if (!UUID_RE.test(raw)) {
    return jsonError("Idempotency-Key must be a UUID.", { status: 400 })
  }
  const key = raw.toLowerCase()

  if (!(await claim(key, write.scope, now))) {
    const [row] = await db
      .select()
      .from(offlineWriteKeys)
      .where(eq(offlineWriteKeys.key, key))
      .limit(1)
    if (row && row.scope !== write.scope) {
      return jsonError("This Idempotency-Key was used for another request.", { status: 422 })
    }
    if (row?.status === "done") return write.replay(row.entityId)
    return new Response(
      JSON.stringify({ ok: false, code: "in_progress", message: "Still being saved." }),
      { status: 409, headers: { "Content-Type": "application/json", "Retry-After": "2" } },
    )
  }

  let saved = false
  try {
    const { response, entityId } = await write.run(key)
    if (response.ok) {
      await db
        .update(offlineWriteKeys)
        .set({ status: "done", entityId: entityId ?? null, completedAt: new Date() })
        .where(eq(offlineWriteKeys.key, key))
      saved = true
    }
    return response
  } finally {
    // Refused or failed: the same key may be tried again.
    if (!saved) {
      await db
        .delete(offlineWriteKeys)
        .where(and(eq(offlineWriteKeys.key, key), eq(offlineWriteKeys.status, "running")))
        .catch(() => {})
    }
  }
}

/** True when this request owns the key. */
async function claim(key: string, scope: string, now: Date): Promise<boolean> {
  const inserted = await db
    .insert(offlineWriteKeys)
    .values({ key, scope, createdAt: now })
    .onConflictDoNothing()
    .returning({ key: offlineWriteKeys.key })
  if (inserted.length > 0) {
    void db
      .delete(offlineWriteKeys)
      .where(lt(offlineWriteKeys.createdAt, new Date(now.getTime() - KEEP_MS)))
      .catch(() => {})
    return true
  }
  const takenOver = await db
    .update(offlineWriteKeys)
    .set({ createdAt: now })
    .where(
      and(
        eq(offlineWriteKeys.key, key),
        eq(offlineWriteKeys.scope, scope),
        eq(offlineWriteKeys.status, "running"),
        lt(offlineWriteKeys.createdAt, new Date(now.getTime() - STALE_CLAIM_MS)),
      ),
    )
    .returning({ key: offlineWriteKeys.key })
  return takenOver.length > 0
}
