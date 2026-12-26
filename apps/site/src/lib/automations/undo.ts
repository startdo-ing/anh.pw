/**
 * Keeps an undo final. The restored note has a new version, which the run
 * ledger has not seen, so the daily job would apply the rule again the next
 * morning. This records the restored version as handled; a later edit by the
 * owner is a new version again and the rule looks at it as usual.
 */
import { db } from "@anh-pw/db"
import { automationRuns, memos } from "@anh-pw/db/schema"
import { eq, sql } from "drizzle-orm"

/** Call after an action with source "automation" was undone. */
export async function settleUndoneRun(actionId: string): Promise<void> {
  const [run] = await db
    .select({ id: automationRuns.id, memoId: automationRuns.memoId })
    .from(automationRuns)
    .where(sql`${automationRuns.actionIds} @> ${JSON.stringify([actionId])}::jsonb`)
    .limit(1)
  if (!run) return
  const [memo] = await db
    .select({ updatedAt: memos.updatedAt })
    .from(memos)
    .where(eq(memos.id, run.memoId))
    .limit(1)
  if (!memo) return
  await db
    .update(automationRuns)
    .set({ version: memo.updatedAt.toISOString() })
    .where(eq(automationRuns.id, run.id))
}
