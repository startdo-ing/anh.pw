/**
 * What the assistant's own tables keep of a note that is deleted permanently:
 * tool results and answers (`assistant_messages`), arguments and confirm cards
 * (`assistant_proposals`). The action log has its own part in `./actionLog.ts`.
 *
 * An answer that repeats a note need not name it ("say that again, shorter"), so
 * in every conversation that used the note, everything from that turn onwards is
 * redacted. The owner's own messages stay, and so do the rows: which tools ran,
 * the ids that pair a call with its result, the cards and the `untrusted` mark.
 */
import { db } from "@anh-pw/db"
import { assistantMessages, assistantProposals, memos } from "@anh-pw/db/schema"
import { and, eq, gte, inArray, or, type SQL, sql } from "drizzle-orm"

type Executor = Pick<typeof db, "execute" | "select" | "update">

const PURGED_ANSWER =
  "(This answer may have repeated a note that has since been deleted permanently, so it is not available any more.)"

const PURGED_RESULT = JSON.stringify({
  removed: true,
  message:
    "This result may have repeated a note that has since been deleted permanently, so it is not available any more.",
})

const PURGED_PROPOSAL_SUMMARY = "A change prepared from a note that was later deleted permanently"

/** Shown on the card of a change that can no longer be confirmed. */
export const PURGED_PROPOSAL_ERROR =
  "It was prepared in a conversation that used a note which has since been deleted permanently. Ask for the change again if you still want it."

const PURGED_PROPOSAL_VALUES = {
  args: {},
  // `reason` and `untrusted` say nothing about the note.
  preview: sql`jsonb_strip_nulls(jsonb_build_object(
    'summary', ${PURGED_PROPOSAL_SUMMARY}::text,
    'fields', '[]'::jsonb,
    'reason', ${assistantProposals.preview}->'reason',
    'untrusted', ${assistantProposals.preview}->'untrusted'
  ))`,
  status: sql`case when ${assistantProposals.status} = 'pending' then 'failed' else ${assistantProposals.status} end`,
  // An earlier error can quote what the change contained.
  error: sql`case when ${assistantProposals.status} in ('pending', 'failed') then ${PURGED_PROPOSAL_ERROR}::text end`,
  resolvedAt: sql`coalesce(${assistantProposals.resolvedAt}, now())`,
}

/** Redacts one conversation from the turn that contains row `seq`. */
async function redactFrom(conversationId: string, seq: number, executor: Executor): Promise<void> {
  const rows = await executor
    .select({
      // The question that started the turn; a turn without one starts at the row itself.
      from: sql<string>`coalesce(max(${assistantMessages.seq}) filter (where ${assistantMessages.role} = 'user'), ${seq})`,
    })
    .from(assistantMessages)
    .where(
      and(
        eq(assistantMessages.conversationId, conversationId),
        sql`${assistantMessages.seq} <= ${seq}`,
      ),
    )
  const from = Number(rows[0]?.from ?? seq)

  // By time, not by tool call id: those repeat within a conversation, and a proposal is
  // stored before the row that mentions it.
  await executor
    .update(assistantProposals)
    .set(PURGED_PROPOSAL_VALUES)
    .where(
      and(
        eq(assistantProposals.conversationId, conversationId),
        sql`${assistantProposals.createdAt} >= (select ${assistantMessages.createdAt} from ${assistantMessages} where ${assistantMessages.conversationId} = ${conversationId} and ${assistantMessages.seq} = ${from})`,
      ),
    )
  await executor
    .update(assistantMessages)
    .set({
      // Empty text stays empty: a stopped or failed turn is only a marker.
      content: sql`case
        when ${assistantMessages.role} = 'tool' then ${PURGED_RESULT}
        when ${assistantMessages.content} = '' or jsonb_typeof(${assistantMessages.toolCalls}) = 'array' then ''
        else ${PURGED_ANSWER} end`,
      toolCalls: sql`case when jsonb_typeof(${assistantMessages.toolCalls}) = 'array' then (
        select jsonb_agg(jsonb_set(entry.call, '{arguments}', '"{}"'::jsonb) order by entry.position)
        from jsonb_array_elements(${assistantMessages.toolCalls}) with ordinality as entry(call, position)
      ) else ${assistantMessages.toolCalls} end`,
      meta: sql`${assistantMessages.meta} - 'sources'`,
    })
    .where(
      and(
        eq(assistantMessages.conversationId, conversationId),
        gte(assistantMessages.seq, from),
        sql`${assistantMessages.role} <> 'user'`,
      ),
    )
}

/**
 * Redacts every conversation that used a note `isGone` holds for. Proposals about
 * the note go first: a confirmation that is running holds its card's row lock while
 * it writes, so this waits for it before anything else is read.
 */
async function redactConversations(
  isGone: (noteId: SQL) => SQL,
  executor: Executor,
  conversationIds?: readonly string[],
): Promise<number> {
  const target = sql`${assistantProposals.preview}->'target'`
  const cards = await executor
    .update(assistantProposals)
    .set(PURGED_PROPOSAL_VALUES)
    .where(
      and(
        sql`${target}->>'type' = 'note'`,
        isGone(sql`${target}->>'id'`),
        conversationIds
          ? inArray(assistantProposals.conversationId, [...conversationIds])
          : undefined,
      ),
    )
    .returning({ id: assistantProposals.id })

  const uses = await executor
    .select({
      conversationId: assistantMessages.conversationId,
      seq: sql<string>`min(${assistantMessages.seq})`,
    })
    .from(assistantMessages)
    .where(
      and(
        or(
          sql`exists (
            select 1 from jsonb_array_elements(
              case when jsonb_typeof(${assistantMessages.meta}->'sources') = 'array'
                then ${assistantMessages.meta}->'sources' else '[]'::jsonb end
            ) as entry(source)
            where entry.source->>'type' = 'note' and ${isGone(sql`entry.source->>'id'`)}
          )`,
          cards.length > 0
            ? inArray(
                sql`${assistantMessages.meta}->>'proposalId'`,
                cards.map((card) => card.id),
              )
            : undefined,
        ),
        conversationIds
          ? inArray(assistantMessages.conversationId, [...conversationIds])
          : undefined,
      ),
    )
    .groupBy(assistantMessages.conversationId)
  for (const use of uses) await redactFrom(use.conversationId, Number(use.seq), executor)
  return uses.length
}

/** Pass the transaction that deletes the notes, so neither happens alone. */
export async function redactConversationsOfDeletedNotes(
  memoIds: readonly string[],
  executor: Executor = db,
): Promise<void> {
  if (memoIds.length === 0) return
  await redactConversations((noteId) => inArray(noteId, [...memoIds]), executor)
}

/**
 * The same for notes that went before the conversations were cleaned with them, or
 * while a turn was still running. Daily housekeeping; `conversationIds` is for tests.
 */
export async function redactOrphanedNoteConversations(
  conversationIds?: readonly string[],
): Promise<number> {
  return db.transaction((tx) =>
    redactConversations(
      (noteId) => sql`not exists (select 1 from ${memos} where ${memos.id}::text = ${noteId})`,
      tx,
      conversationIds,
    ),
  )
}
