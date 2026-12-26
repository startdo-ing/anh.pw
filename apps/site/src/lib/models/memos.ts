import { db } from "@anh-pw/db"
import { memos } from "@anh-pw/db/schema"
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  notInArray,
  or,
  type SQL,
  sql,
} from "drizzle-orm"
import { lockActionsOfNotes, redactActionsOfDeletedNotes } from "../assistant/actionLog"
import { redactConversationsOfDeletedNotes } from "../assistant/purgedNotes"
import { emitNoteEvent } from "../automations/hook"
import {
  deriveMemoTitleAndDescription,
  extractPersonMentionIds,
  isMemoMaturity,
  type MemoMaturity,
} from "../knowledge/refs"
import { parseAndStripLinkDetails } from "../notes/linkDetails"
import {
  aggregateSidebarStats,
  DEFAULT_UNSPACED_SPACE_ID,
  getMemoCalendarDateKeys,
  getSaigonDayBounds,
  getSaigonMonthBounds,
  isReservedSpaceName,
  mergeKnownSpaces,
  normalizeRegisteredSpaces,
  parseRegisteredSpaces,
  type RegisteredSpace,
  type SidebarStats,
} from "../notes/listing"
import {
  compareTaskMemos,
  DEFAULT_NOTES_TIMEZONE,
  isTaskMemo,
  type MemoStructuredMetadata,
  matchesTaskScope,
  mergeIncomingMemoMetadata,
  resolveMemoTaskSummary,
  type TaskPriority,
  type TaskScope,
} from "../notes/metadata"
import {
  extractMemoTasks,
  MEMO_TASK_LINE_RE,
  type MemoTaskItem,
  reorderMemoTaskContent,
  type TaskDropPosition,
} from "../notes/taskList"
import {
  indexMemoEmbeddings,
  purgeEntityEmbeddings,
  purgeManyEntityEmbeddings,
} from "./knowledgeEmbeddings"
import {
  markKnowledgeTargetRemoved,
  markManyKnowledgeTargetsRemoved,
  removeKnowledgeLinksForSource,
  removeManyKnowledgeLinksForSources,
  syncIncomingTargetMetadata,
  syncOutgoingKnowledgeLinks,
} from "./knowledgeLinks"
import { deleteMemoExclusiveAssets, stampMemoAssetSpace } from "./mediaSpace"
import { getSetting, setSetting } from "./siteSettings"

export { extractMemoTasks, type MemoTaskItem }

export type MemoMetadata = MemoStructuredMetadata

export type MemoItem = typeof memos.$inferSelect

export interface ListMemosOptions {
  tag?: string
  space?: string
  lockedSpaces?: readonly string[]
  visibility?: "private" | "protected" | "public"
  search?: string
  date?: string // YYYY-MM-DD
  month?: string // YYYY-MM
  onlyPinned?: boolean
  onlyTasks?: boolean
  onlyDeleted?: boolean
  excludeCompleted?: boolean
  includeContactNotes?: boolean
  taskScope?: TaskScope
  priority?: TaskPriority
  hasGeo?: boolean
  includeArchived?: boolean
  /**
   * Notes waiting in the Inbox (`metadata.inbox === true`) are left out of every
   * list until they are filed. `"only"` returns just those, `"include"` returns
   * both. The trash (`onlyDeleted`) always shows both.
   */
  inbox?: "only" | "include"
  limit?: number
  offset?: number
}

/** True for a note that is still waiting in the Inbox. Safe on NULL metadata. */
export const MEMO_IN_INBOX_SQL = sql`COALESCE(${memos.metadata} @> '{"inbox": true}'::jsonb, false)`

/** True for a note that is NOT waiting in the Inbox. Safe on NULL metadata. */
export const MEMO_NOT_IN_INBOX_SQL = sql`${MEMO_IN_INBOX_SQL} = false`

/** Standard active-note filter: not soft-deleted, not archived, not waiting in Inbox. */
export function activeMemoConditions(): SQL[] {
  return [isNull(memos.deletedAt), eq(memos.isArchived, false), MEMO_NOT_IN_INBOX_SQL]
}

const TASK_CHECKLIST_SQL_REGEX = "(^|\\n)[ \\t]*[-*+][ \\t]+\\[[ xX]\\][ \\t\\r\\n]"
const TASK_CHECKED_SQL_REGEX = "(^|\\n)[ \\t]*[-*+][ \\t]+\\[[xX]\\]([ \\t\\r\\n]|$)"
const TASK_UNCHECKED_SQL_REGEX = "(^|\\n)[ \\t]*[-*+][ \\t]+\\[ \\]([ \\t\\r\\n]|$)"

function buildJsonbDateInRangeSql(
  jsonPath: SQL,
  dateOrMonthPrefix: string,
  isExactDate: boolean,
  bounds: { start: Date; end: Date },
): SQL {
  const dateMatch = isExactDate
    ? sql`${jsonPath} = ${dateOrMonthPrefix}`
    : sql`(${jsonPath} ~ '^\\d{4}-\\d{2}-\\d{2}$' AND ${jsonPath} LIKE ${`${dateOrMonthPrefix}-%`})`
  const tsExpr = sql`(CASE WHEN ${jsonPath} ~ '^\\d{4}-\\d{2}-\\d{2}T' THEN (${jsonPath})::timestamptz END)`
  const tsMatch = sql`(${tsExpr} >= ${bounds.start.toISOString()}::timestamptz AND ${tsExpr} < ${bounds.end.toISOString()}::timestamptz)`
  return sql`(${dateMatch} OR ${tsMatch})`
}

export function buildMemosWhereClause(options: ListMemosOptions) {
  const {
    tag,
    space,
    lockedSpaces,
    visibility,
    search,
    date,
    month,
    onlyPinned,
    onlyTasks,
    onlyDeleted,
    excludeCompleted,
    includeContactNotes,
    taskScope,
    priority,
    hasGeo,
    includeArchived = false,
    inbox,
  } = options
  const conditions = []

  if (onlyDeleted) {
    conditions.push(isNotNull(memos.deletedAt))
  } else {
    conditions.push(isNull(memos.deletedAt))
  }

  if (!includeArchived && !onlyDeleted) {
    conditions.push(eq(memos.isArchived, false))
  }

  if (inbox === "only") {
    conditions.push(sql`${MEMO_IN_INBOX_SQL} = true`)
  } else if (inbox !== "include" && !onlyDeleted) {
    conditions.push(sql`${MEMO_IN_INBOX_SQL} = false`)
  }

  if (visibility) {
    conditions.push(eq(memos.visibility, visibility))
  }

  if (onlyPinned) {
    conditions.push(eq(memos.isPinned, true))
  }

  if (!onlyTasks && !taskScope && !onlyDeleted && !includeContactNotes) {
    conditions.push(eq(memos.streamScope, "main"))
  }

  if (onlyTasks || taskScope) {
    conditions.push(
      or(
        sql`${memos.content} ~ ${TASK_CHECKLIST_SQL_REGEX}`,
        sql`COALESCE((${memos.metadata}->'task'->>'enabled')::boolean, false) = true`,
        sql`${memos.metadata}->'task'->>'status' IS NOT NULL`,
        sql`${memos.metadata}->'task'->>'dueAt' IS NOT NULL`,
        sql`${memos.metadata}->'task'->>'scheduledAt' IS NOT NULL`,
      ),
    )
  }

  if (excludeCompleted) {
    conditions.push(
      sql`COALESCE(${memos.metadata}->'task'->>'status', '') NOT IN ('done', 'cancelled')`,
    )
    conditions.push(
      sql`NOT (${memos.metadata}->'task'->>'status' IS NULL AND ${memos.content} ~ ${TASK_CHECKED_SQL_REGEX} AND NOT (${memos.content} ~ ${TASK_UNCHECKED_SQL_REGEX}))`,
    )
  }

  if (priority) {
    conditions.push(sql`${memos.metadata}->'task'->>'priority' = ${priority}`)
  }

  if (hasGeo) {
    conditions.push(sql`${memos.metadata} ? 'geo'`)
  }

  if (space === DEFAULT_UNSPACED_SPACE_ID) {
    conditions.push(or(isNull(memos.space), eq(memos.space, "")))
  } else if (space) {
    conditions.push(eq(memos.space, space))
  } else if (lockedSpaces && lockedSpaces.length > 0) {
    conditions.push(or(isNull(memos.space), notInArray(memos.space, [...lockedSpaces])))
  }

  if (search?.trim()) {
    const pattern = `%${search.trim()}%`
    conditions.push(
      sql`(${memos.content} ILIKE ${pattern} OR ${memos.metadata}::text ILIKE ${pattern})`,
    )
  }

  if (tag) {
    const cleanTag = tag.replace(/^#/, "").trim()
    conditions.push(sql`${memos.metadata}->'tags' ? ${cleanTag}`)
  }

  if (date) {
    const bounds = getSaigonDayBounds(date)
    if (bounds) {
      conditions.push(
        or(
          and(gte(memos.createdAt, bounds.start), lt(memos.createdAt, bounds.end)),
          buildJsonbDateInRangeSql(sql`${memos.metadata}->'task'->>'dueAt'`, date, true, bounds),
          buildJsonbDateInRangeSql(
            sql`${memos.metadata}->'task'->>'scheduledAt'`,
            date,
            true,
            bounds,
          ),
          sql`EXISTS (
            SELECT 1
            FROM jsonb_each_text(COALESCE(${memos.metadata}->'custom', '{}'::jsonb)) AS kv(key, value)
            WHERE kv.value = ${date}
          )`,
        ),
      )
    }
  } else if (month) {
    const bounds = getSaigonMonthBounds(month)
    if (bounds) {
      conditions.push(
        or(
          and(gte(memos.createdAt, bounds.start), lt(memos.createdAt, bounds.end)),
          buildJsonbDateInRangeSql(sql`${memos.metadata}->'task'->>'dueAt'`, month, false, bounds),
          buildJsonbDateInRangeSql(
            sql`${memos.metadata}->'task'->>'scheduledAt'`,
            month,
            false,
            bounds,
          ),
          sql`EXISTS (
            SELECT 1
            FROM jsonb_each_text(COALESCE(${memos.metadata}->'custom', '{}'::jsonb)) AS kv(key, value)
            WHERE kv.value LIKE ${`${month}-%`}
          )`,
        ),
      )
    }
  }

  return conditions.length > 0 ? and(...conditions) : undefined
}

export function extractTags(content: string, existingTags: string[] = []): string[] {
  const tagsSet = new Set<string>()
  for (const t of existingTags) {
    if (t) tagsSet.add(t.replace(/^#/, "").trim())
  }
  const { cleanedMarkdown } = parseAndStripLinkDetails(content)
  const stripped = cleanedMarkdown.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, "")
  const matches = stripped.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu)
  for (const match of matches) {
    if (match[1]) {
      tagsSet.add(match[1].trim())
    }
  }
  return Array.from(tagsSet).filter(Boolean)
}

async function resolveLockedSpacesOption(options: ListMemosOptions): Promise<readonly string[]> {
  if (options.space) return []
  if (options.lockedSpaces !== undefined) return options.lockedSpaces
  return getLockedSpaceNames()
}

export async function listMemos(options: ListMemosOptions = {}): Promise<MemoItem[]> {
  const { limit = 50, offset = 0, taskScope } = options
  const lockedSpaces = await resolveLockedSpacesOption(options)
  const whereClause = buildMemosWhereClause({ ...options, lockedSpaces })

  if (taskScope) {
    const candidates = await db
      .select()
      .from(memos)
      .where(whereClause)
      .orderBy(desc(memos.isPinned), desc(memos.createdAt), asc(memos.id))

    const filtered = candidates
      .filter((m) =>
        matchesTaskScope(
          resolveMemoTaskSummary(m, { timeZone: DEFAULT_NOTES_TIMEZONE }),
          taskScope,
          { timeZone: DEFAULT_NOTES_TIMEZONE },
        ),
      )
      .sort((a, b) =>
        compareTaskMemos(a, b, {
          timeZone: DEFAULT_NOTES_TIMEZONE,
          mode: taskScope === "completed" ? "completed" : "agenda",
        }),
      )

    return filtered.slice(offset, offset + limit)
  }

  return db
    .select()
    .from(memos)
    .where(whereClause)
    .orderBy(
      ...(options.onlyDeleted
        ? [desc(memos.deletedAt), asc(memos.id)]
        : [desc(memos.isPinned), desc(memos.createdAt), asc(memos.id)]),
    )
    .limit(limit)
    .offset(offset)
}

export async function countMemos(options: ListMemosOptions = {}): Promise<number> {
  const lockedSpaces = await resolveLockedSpacesOption(options)
  const whereClause = buildMemosWhereClause({ ...options, lockedSpaces })

  if (options.taskScope) {
    const scope = options.taskScope
    const candidates = await db
      .select({ id: memos.id, content: memos.content, metadata: memos.metadata })
      .from(memos)
      .where(whereClause)

    return candidates.filter((m) =>
      matchesTaskScope(resolveMemoTaskSummary(m, { timeZone: DEFAULT_NOTES_TIMEZONE }), scope, {
        timeZone: DEFAULT_NOTES_TIMEZONE,
      }),
    ).length
  }

  const rows = await db.select({ value: count() }).from(memos).where(whereClause)
  return Number(rows[0]?.value ?? 0)
}

export interface PublicMemoSummary {
  id: string
  content: string
  maturity: MemoMaturity
  isPinned: boolean
  space: string | null
  metadata: MemoMetadata | null
  createdAt: Date
  updatedAt: Date
}

/** Public memos only — strictly visibility = 'public' and not archived. Never leaks passwordHash or private notes. */
export async function listPublicMemos(options?: {
  limit?: number
  offset?: number
  tag?: string
  space?: string
  search?: string
}): Promise<{ notes: PublicMemoSummary[]; total: number }> {
  const limit = Math.min(Math.max(options?.limit ?? 30, 1), 100)
  const offset = Math.max(options?.offset ?? 0, 0)

  const conditions = [
    eq(memos.visibility, "public"),
    eq(memos.isArchived, false),
    isNull(memos.deletedAt),
  ]
  if (options?.tag?.trim()) {
    const cleanTag = options.tag.replace(/^#/, "").trim()
    if (cleanTag) conditions.push(sql`${memos.metadata}->'tags' ? ${cleanTag}`)
  }
  if (options?.space?.trim()) {
    conditions.push(eq(memos.space, options.space.trim()))
  }
  if (options?.search?.trim()) {
    const pattern = `%${options.search.trim()}%`
    conditions.push(
      sql`(${memos.content} ILIKE ${pattern} OR ${memos.metadata}::text ILIKE ${pattern})`,
    )
  }
  const whereClause = and(...conditions)

  const [rows, countRows] = await Promise.all([
    db
      .select({
        id: memos.id,
        content: memos.content,
        maturity: memos.maturity,
        isPinned: memos.isPinned,
        space: memos.space,
        metadata: memos.metadata,
        createdAt: memos.createdAt,
        updatedAt: memos.updatedAt,
      })
      .from(memos)
      .where(whereClause)
      .orderBy(desc(memos.isPinned), desc(memos.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ count: sql<number>`COUNT(*)::int` }).from(memos).where(whereClause),
  ])

  return {
    notes: rows as PublicMemoSummary[],
    total: Number(countRows[0]?.count ?? 0),
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function getMemoById(id: string): Promise<MemoItem | null> {
  if (!id || !UUID_REGEX.test(id)) return null
  try {
    const rows = await db.select().from(memos).where(eq(memos.id, id)).limit(1)
    return rows[0] ?? null
  } catch {
    return null
  }
}

export async function createMemo(input: {
  /** Chosen by the device for a note written offline, so sending it twice cannot make two notes. */
  id?: string
  /** When a note written offline was actually written. */
  createdAt?: Date
  content: string
  visibility?: "private" | "protected" | "public"
  maturity?: MemoMaturity
  password?: string | null
  isPinned?: boolean
  space?: string | null
  streamScope?: "main" | "contact"
  personIds?: string[]
  metadata?: MemoMetadata
}): Promise<MemoItem> {
  const space = await ensureSpaceRegistered(input.space)
  const templated = await applySpaceTemplateToMemo({
    space,
    content: input.content,
    metadata: mergeIncomingMemoMetadata({}, input.metadata),
    mode: "create",
  })
  const tags = extractTags(templated.content, templated.metadata.tags || [])
  const metadata: MemoMetadata = {
    ...templated.metadata,
    tags,
  }

  let passwordHash: string | null = null
  if (input.visibility === "protected" && input.password?.trim()) {
    const { hashPostPassword } = await import("../auth/postPassword")
    passwordHash = await hashPostPassword(input.password.trim())
  }

  const [row] = await db
    .insert(memos)
    .values({
      ...(input.id ? { id: input.id } : {}),
      ...(input.createdAt ? { createdAt: input.createdAt } : {}),
      content: templated.content,
      visibility: input.visibility ?? "private",
      maturity: isMemoMaturity(input.maturity) ? input.maturity : "seedling",
      passwordHash,
      isPinned: input.isPinned ?? false,
      space,
      streamScope: input.streamScope === "contact" ? "contact" : "main",
      metadata,
    })
    .returning()

  if (row) {
    const mentionedPersonIds = extractPersonMentionIds(row.content)
    const { syncMemoPersonLinks } = await import("./relationships")
    await Promise.all([
      syncOutgoingKnowledgeLinks("memo", row.id, [row.content]),
      syncMemoPersonLinks(row.id, mentionedPersonIds, input.personIds),
    ]).catch((err) => {
      console.error("[KnowledgeLinks] Failed syncing memo outgoing links on create:", err)
    })
    void indexMemoEmbeddings(row.id).catch((err) => {
      console.error("[Embeddings] Failed indexing memo on create:", err)
    })
    // Automations: queued for after the write; never blocks or fails it.
    emitNoteEvent("note.created", row)
  }

  return row
}

export async function updateMemo(
  id: string,
  input: {
    content?: string
    visibility?: "private" | "protected" | "public"
    maturity?: MemoMaturity
    password?: string | null
    isPinned?: boolean
    isArchived?: boolean
    space?: string | null
    streamScope?: "main" | "contact"
    personIds?: string[]
    metadata?: MemoMetadata
  },
): Promise<MemoItem | null> {
  const existing = await getMemoById(id)
  if (!existing || existing.deletedAt) return null

  const newContent = input.content !== undefined ? input.content : existing.content
  const existingMeta = (existing.metadata || {}) as MemoMetadata
  const mergedMeta =
    input.metadata !== undefined
      ? mergeIncomingMemoMetadata(existingMeta, input.metadata)
      : existingMeta
  const tags = extractTags(newContent, mergedMeta.tags || [])

  const updatedMeta: MemoMetadata = {
    ...mergedMeta,
    tags,
  }

  const newVisibility = input.visibility !== undefined ? input.visibility : existing.visibility
  let passwordHash = existing.passwordHash
  if (newVisibility === "protected") {
    if (input.password !== undefined) {
      if (input.password?.trim()) {
        const { hashPostPassword } = await import("../auth/postPassword")
        passwordHash = await hashPostPassword(input.password.trim())
      } else {
        passwordHash = null
      }
    }
  } else {
    passwordHash = null
  }

  const nextSpace =
    input.space !== undefined ? await ensureSpaceRegistered(input.space) : existing.space
  const movedIntoSpace = Boolean(nextSpace && nextSpace !== existing.space)
  const templatedMeta = movedIntoSpace
    ? (
        await applySpaceTemplateToMemo({
          space: nextSpace,
          content: newContent,
          metadata: updatedMeta,
          mode: "move",
        })
      ).metadata
    : updatedMeta

  const nextMaturity =
    input.maturity !== undefined && isMemoMaturity(input.maturity)
      ? input.maturity
      : existing.maturity

  const [row] = await db
    .update(memos)
    .set({
      content: newContent,
      visibility: newVisibility,
      maturity: nextMaturity,
      passwordHash,
      isPinned: input.isPinned !== undefined ? input.isPinned : existing.isPinned,
      isArchived: input.isArchived !== undefined ? input.isArchived : existing.isArchived,
      space: nextSpace,
      streamScope:
        input.streamScope === "contact" || input.streamScope === "main"
          ? input.streamScope
          : existing.streamScope,
      metadata: templatedMeta,
      updatedAt: new Date(),
    })
    .where(eq(memos.id, id))
    .returning()

  if (row) {
    const derived = deriveMemoTitleAndDescription(row.content)
    const mentionedPersonIds = extractPersonMentionIds(row.content)
    const { syncMemoPersonLinks } = await import("./relationships")
    await Promise.all([
      syncOutgoingKnowledgeLinks("memo", row.id, [row.content]),
      syncMemoPersonLinks(row.id, mentionedPersonIds, input.personIds),
      syncIncomingTargetMetadata("memo", row.id, {
        title: derived.title,
        description: derived.description,
        isRemoved: Boolean(row.deletedAt),
      }),
    ]).catch((err) => {
      console.error("[KnowledgeLinks] Failed syncing memo links on update:", err)
    })
    void indexMemoEmbeddings(row.id).catch((err) => {
      console.error("[Embeddings] Failed indexing memo on update:", err)
    })
    // Automations: queued for after the write; never blocks or fails it.
    emitNoteEvent("note.updated", row)
  }

  return row ?? null
}

/**
 * Deletes notes for good, together with what the assistant's log and conversations
 * keep of them. Only `candidateIds` that still match `condition` go: a note an undo
 * took out of the trash meanwhile survives, and one trashed meanwhile is left for
 * next time. Logs first, notes last (see `lockActionsOfNotes` for why).
 */
export async function purgeMemos(
  candidateIds: readonly string[],
  condition?: SQL,
): Promise<string[]> {
  if (candidateIds.length === 0) return []
  return db.transaction(async (tx) => {
    await lockActionsOfNotes(candidateIds, tx)
    const doomed = await tx
      .select({ id: memos.id })
      .from(memos)
      .where(and(inArray(memos.id, [...candidateIds]), condition))
    const ids = doomed.map((memo) => memo.id)
    if (ids.length === 0) return []
    // Conversations before the log: a confirmation this waits for may add an entry to it.
    await redactConversationsOfDeletedNotes(ids, tx)
    await redactActionsOfDeletedNotes(ids, tx)
    // Prune JSONB references from shelf_items that have no foreign key to memos.
    const idList = sql.join(
      ids.map((id) => sql`${id}`),
      sql`, `,
    )
    await tx.execute(sql`
      UPDATE shelf_items
      SET linked_refs = COALESCE(
        (
          SELECT jsonb_agg(elem)
          FROM jsonb_array_elements(linked_refs) AS elem
          WHERE NOT (elem->>'type' = 'memo' AND (elem->>'id') IN (${idList}))
        ),
        '[]'::jsonb
      ),
      updated_at = NOW()
      WHERE EXISTS (
        SELECT 1
        FROM jsonb_array_elements(linked_refs) AS elem
        WHERE elem->>'type' = 'memo' AND (elem->>'id') IN (${idList})
      )
    `)
    const deleted = await tx
      .delete(memos)
      .where(and(inArray(memos.id, ids), condition))
      .returning({ id: memos.id })
    return deleted.map((memo) => memo.id)
  })
}

/**
 * Daily housekeeping cleanup for any orphaned references left behind by purged or deleted memos
 * (JSONB `shelf_items.linked_refs`, `knowledge_links`, and `knowledge_embeddings`).
 */
export async function cleanupOrphanedMemoReferences(): Promise<{
  shelfItemsUpdated: number
  orphanSourceLinksDeleted: number
  staleTargetLinksMarked: number
  orphanEmbeddingsDeleted: number
}> {
  const [shelfRes, sourceLinksRes, targetLinksRes, embeddingsRes] = await Promise.all([
    db.execute(sql`
      WITH updated AS (
        UPDATE shelf_items
        SET linked_refs = COALESCE(
          (
            SELECT jsonb_agg(elem)
            FROM jsonb_array_elements(linked_refs) AS elem
            WHERE elem->>'type' != 'memo'
               OR EXISTS (SELECT 1 FROM memos m WHERE m.id::text = elem->>'id')
          ),
          '[]'::jsonb
        ),
        updated_at = NOW()
        WHERE EXISTS (
          SELECT 1
          FROM jsonb_array_elements(linked_refs) AS elem
          WHERE elem->>'type' = 'memo'
            AND NOT EXISTS (SELECT 1 FROM memos m WHERE m.id::text = elem->>'id')
        )
        RETURNING id
      )
      SELECT count(*)::int AS count FROM updated
    `),
    db.execute(sql`
      WITH deleted AS (
        DELETE FROM knowledge_links kl
        WHERE kl.source_type = 'memo'
          AND NOT EXISTS (SELECT 1 FROM memos m WHERE m.id = kl.source_id)
        RETURNING id
      )
      SELECT count(*)::int AS count FROM deleted
    `),
    db.execute(sql`
      WITH marked AS (
        UPDATE knowledge_links kl
        SET is_target_removed = true, updated_at = NOW()
        WHERE kl.target_type = 'memo'
          AND kl.is_target_removed = false
          AND NOT EXISTS (
            SELECT 1 FROM memos m WHERE m.id = kl.target_id AND m.deleted_at IS NULL
          )
        RETURNING id
      )
      SELECT count(*)::int AS count FROM marked
    `),
    db.execute(sql`
      WITH deleted AS (
        DELETE FROM knowledge_embeddings ke
        WHERE ke.entity_type = 'memo'
          AND NOT EXISTS (
            SELECT 1
            FROM memos m
            WHERE m.id = ke.entity_id
              AND m.deleted_at IS NULL
              AND m.is_archived = false
              AND m.visibility = 'public'
          )
        RETURNING id
      )
      SELECT count(*)::int AS count FROM deleted
    `),
  ])

  const readCount = (res: unknown): number => {
    const rows = Array.isArray(res) ? res : (res as { rows?: Array<{ count?: unknown }> })?.rows
    return Number(rows?.[0]?.count ?? 0)
  }

  return {
    shelfItemsUpdated: readCount(shelfRes),
    orphanSourceLinksDeleted: readCount(sourceLinksRes),
    staleTargetLinksMarked: readCount(targetLinksRes),
    orphanEmbeddingsDeleted: readCount(embeddingsRes),
  }
}

export interface DeleteMemoOutcome {
  deleted: boolean
  softDeleted: boolean
  memo: MemoItem | null
}

/**
 * Delete a memo:
 * - If not yet soft-deleted (`deletedAt === null`) and `!options.permanent`, moves it to the Recycle Bin (`deletedAt = now`).
 * - If already soft-deleted or `options.permanent`, permanently deletes it from the database.
 */
export async function deleteMemoWithOutcome(
  id: string,
  options: { deleteAttachments?: boolean; permanent?: boolean } = {},
): Promise<DeleteMemoOutcome> {
  const existing = await getMemoById(id)
  if (!existing) return { deleted: false, softDeleted: false, memo: null }

  if (!existing.deletedAt && !options.permanent) {
    const now = new Date()
    const [row] = await db
      .update(memos)
      .set({ deletedAt: now, updatedAt: now })
      .where(eq(memos.id, id))
      .returning()
    if (row) {
      await Promise.all([
        markKnowledgeTargetRemoved("memo", id),
        purgeEntityEmbeddings("memo", id),
      ]).catch((err) => {
        console.error("[KnowledgeLinks] Failed marking soft-deleted memo removed:", err)
      })
    }
    return { deleted: Boolean(row), softDeleted: true, memo: row ?? null }
  }

  // Hard delete: keep assets scoped to the note's space (hidden if locked) after the note is gone,
  // or remove the ones nothing else references.
  if (options.deleteAttachments) await deleteMemoExclusiveAssets(existing)
  else await stampMemoAssetSpace(existing)
  const result = await purgeMemos([existing.id])
  if (result.length > 0) {
    await Promise.all([
      markKnowledgeTargetRemoved("memo", id),
      removeKnowledgeLinksForSource("memo", id),
      purgeEntityEmbeddings("memo", id),
    ]).catch((err) => {
      console.error("[KnowledgeLinks] Failed updating links on hard-deleted memo:", err)
    })
  }
  return { deleted: result.length > 0, softDeleted: false, memo: null }
}

export async function deleteMemo(
  id: string,
  options: { deleteAttachments?: boolean; permanent?: boolean } = {},
): Promise<boolean> {
  const outcome = await deleteMemoWithOutcome(id, options)
  return outcome.deleted
}

export async function restoreMemo(id: string): Promise<MemoItem | null> {
  const existing = await getMemoById(id)
  if (!existing) return null
  const [row] = await db
    .update(memos)
    .set({ deletedAt: null, updatedAt: new Date() })
    .where(eq(memos.id, id))
    .returning()
  if (row) {
    const derived = deriveMemoTitleAndDescription(row.content)
    await syncIncomingTargetMetadata("memo", row.id, {
      title: derived.title,
      description: derived.description,
      isRemoved: false,
    }).catch((err) => {
      console.error("[KnowledgeLinks] Failed restoring memo target metadata:", err)
    })
    void indexMemoEmbeddings(row.id).catch((err) => {
      console.error("[Embeddings] Failed reindexing restored memo:", err)
    })
  }
  return row ?? null
}

export async function emptyTrash(): Promise<number> {
  const inTrash = isNotNull(memos.deletedAt)
  const trashed = await db.select().from(memos).where(inTrash)
  for (const m of trashed) await stampMemoAssetSpace(m)
  const deletedIds = await purgeMemos(
    trashed.map((m) => m.id),
    inTrash,
  )
  if (deletedIds.length > 0) {
    await Promise.all([
      markManyKnowledgeTargetsRemoved("memo", deletedIds),
      removeManyKnowledgeLinksForSources("memo", deletedIds),
      purgeManyEntityEmbeddings("memo", deletedIds),
    ]).catch((err) => {
      console.error("[KnowledgeLinks] Failed updating links/embeddings on emptyTrash:", err)
    })
  }
  return deletedIds.length
}

/** Toggles an inline checklist item directly within memo content without full edit mode */
export async function toggleMemoTask(
  id: string,
  taskIndex: number,
  completed: boolean,
): Promise<MemoItem | null> {
  const memo = await getMemoById(id)
  if (!memo || memo.deletedAt) return null

  const lines = memo.content.split("\n")
  let currentTaskIdx = 0
  let modified = false

  const newLines = lines.map((line) => {
    const taskMatch = line.match(MEMO_TASK_LINE_RE)
    if (taskMatch) {
      if (currentTaskIdx === taskIndex) {
        modified = true
        const newBox = completed ? "[x]" : "[ ]"
        line = `${taskMatch[1]}${newBox}${taskMatch[3]}`
      }
      currentTaskIdx++
    }
    return line
  })

  if (!modified) return memo

  return updateMemo(id, { content: newLines.join("\n") })
}

/** Reorders an inline checklist item directly within memo content without full edit mode */
export async function reorderMemoTask(
  id: string,
  fromIndex: number,
  targetIndex: number,
  position: TaskDropPosition,
): Promise<MemoItem | null> {
  const memo = await getMemoById(id)
  if (!memo || memo.deletedAt) return null

  const nextContent = reorderMemoTaskContent(memo.content, fromIndex, targetIndex, position)
  if (nextContent === null) return memo

  return updateMemo(id, { content: nextContent })
}

export interface MemosStats extends SidebarStats {
  heatmap: Record<string, number> // YYYY-MM-DD -> count
}

export async function getMemosStats(): Promise<MemosStats> {
  const [allMemos, trashedMemos, registered] = await Promise.all([
    db
      .select({
        id: memos.id,
        content: memos.content,
        isPinned: memos.isPinned,
        isArchived: memos.isArchived,
        space: memos.space,
        streamScope: memos.streamScope,
        metadata: memos.metadata,
        createdAt: memos.createdAt,
      })
      .from(memos)
      .where(and(...activeMemoConditions())),
    db
      .select({
        id: memos.id,
        space: memos.space,
      })
      .from(memos)
      .where(isNotNull(memos.deletedAt)),
    getRegisteredSpaces(),
  ])

  const lockedSpaceSet = new Set(registered.filter((s) => s.locked).map((s) => s.name))
  const trashCount = trashedMemos.filter((m) => !m.space || !lockedSpaceSet.has(m.space)).length
  const heatmap: Record<string, number> = {}
  let extraContactTasksCount = 0
  const entries = allMemos
    .filter((m) => {
      if (m.streamScope !== "contact") return true
      if (isTaskMemo(m) && (!m.space || !lockedSpaceSet.has(m.space))) {
        extraContactTasksCount += 1
      }
      return false
    })
    .map((m) => {
      const meta = (m.metadata || {}) as MemoMetadata
      if (!m.space || !lockedSpaceSet.has(m.space)) {
        for (const dateStr of getMemoCalendarDateKeys(m, { timeZone: DEFAULT_NOTES_TIMEZONE })) {
          heatmap[dateStr] = (heatmap[dateStr] || 0) + 1
        }
      }

      return {
        isPinned: m.isPinned,
        hasTask: isTaskMemo(m),
        space: m.space,
        tags: meta.tags || [],
      }
    })

  const sidebar = aggregateSidebarStats(entries, registered)
  return {
    ...sidebar,
    tasksCount: sidebar.tasksCount + extraContactTasksCount,
    trashCount,
    heatmap,
  }
}

async function getScopedSidebarStats(
  whereClause: ReturnType<typeof buildMemosWhereClause>,
): Promise<SidebarStats> {
  const [rows, registered, distinctSpaceRows] = await Promise.all([
    db
      .select({
        content: memos.content,
        isPinned: memos.isPinned,
        space: memos.space,
        metadata: memos.metadata,
      })
      .from(memos)
      .where(whereClause),
    getRegisteredSpaces(),
    db
      .selectDistinct({ space: memos.space })
      .from(memos)
      .where(and(...activeMemoConditions(), isNotNull(memos.space))),
  ])

  const entries = rows.map((m) => {
    const meta = (m.metadata || {}) as MemoMetadata
    return {
      isPinned: m.isPinned,
      hasTask: isTaskMemo(m),
      space: m.space,
      tags: meta.tags || [],
    }
  })

  const knownSpaces = mergeKnownSpaces(
    registered,
    distinctSpaceRows.map((r) => r.space),
  )

  return aggregateSidebarStats(entries, knownSpaces)
}

/** Build view-scoped sidebar counters & tags for a specific month in Calendar view. */
export async function getMemosMonthStats(month: string): Promise<SidebarStats> {
  return getScopedSidebarStats(buildMemosWhereClause({ month, includeArchived: false }))
}

/** Build view-scoped sidebar counters & tags for the Tasks & Agenda view. */
export async function getMemosTasksStats(): Promise<SidebarStats> {
  return getScopedSidebarStats(buildMemosWhereClause({ onlyTasks: true, includeArchived: false }))
}

/** Build view-scoped sidebar counters & tags for the Recycle Bin (Trash) view. */
export async function getMemosTrashStats(): Promise<SidebarStats> {
  return getScopedSidebarStats(buildMemosWhereClause({ onlyDeleted: true, includeArchived: false }))
}

// ─── Spaces Management Functions ──────────────────────────────────────────────

export const MEMO_SPACES_SETTING_KEY = "memo_spaces"
export { normalizeRegisteredSpaces, parseRegisteredSpaces }

export async function getRegisteredSpaces(): Promise<RegisteredSpace[]> {
  try {
    const raw = await getSetting(MEMO_SPACES_SETTING_KEY)
    return parseRegisteredSpaces(raw)
  } catch {
    return []
  }
}

export async function getLockedSpaceNames(
  registeredSpaces?: readonly RegisteredSpace[],
): Promise<string[]> {
  const spaces = registeredSpaces ?? (await getRegisteredSpaces())
  return spaces.filter((s) => s.locked).map((s) => s.name)
}

export async function saveRegisteredSpaces(
  spacesList: readonly (string | RegisteredSpace)[],
): Promise<void> {
  const normalized = normalizeRegisteredSpaces(spacesList)
  await setSetting(MEMO_SPACES_SETTING_KEY, JSON.stringify(normalized))
}

/** Normalize a memo space name and auto-register it in `memo_spaces` when absent. */
export async function ensureSpaceRegistered(
  space: string | null | undefined,
): Promise<string | null> {
  const trimmed = space?.trim() ?? ""
  if (!trimmed || isReservedSpaceName(trimmed)) return null

  const current = await getRegisteredSpaces()
  if (!current.some((s) => s.name === trimmed)) {
    await saveRegisteredSpaces([
      ...current,
      { name: trimmed, locked: false, defaultTemplateId: null },
    ])
  }
  return trimmed
}

async function applySpaceTemplateToMemo(input: {
  space: string | null
  content: string
  metadata: MemoMetadata
  mode: "create" | "move"
}): Promise<{ content: string; metadata: MemoMetadata }> {
  if (!input.space) return { content: input.content, metadata: input.metadata }
  const spaces = await getRegisteredSpaces()
  const registered = spaces.find((s) => s.name === input.space)
  if (!registered?.defaultTemplateId) return { content: input.content, metadata: input.metadata }
  const { getNoteTemplateById } = await import("./noteTemplates")
  const template = await getNoteTemplateById(registered.defaultTemplateId)
  if (!template) return { content: input.content, metadata: input.metadata }
  const { applyTemplateStarterBody, applyTemplateToMetadata } = await import("../notes/templates")
  return {
    content:
      input.mode === "create"
        ? applyTemplateStarterBody(input.content, template.starterBody)
        : input.content,
    metadata: applyTemplateToMetadata(input.metadata, template, input.mode),
  }
}

export async function setSpaceDefaultTemplate(
  spaceName: string,
  defaultTemplateId: string | null,
): Promise<void> {
  const trimmed = spaceName.trim()
  if (!trimmed) throw new Error("Space name cannot be empty.")
  if (trimmed === DEFAULT_UNSPACED_SPACE_ID || isReservedSpaceName(trimmed)) {
    throw new Error("Default space cannot have a template.")
  }
  const current = await getRegisteredSpaces()
  const exists = current.some((s) => s.name === trimmed)
  const updated = exists
    ? current.map((s) => (s.name === trimmed ? { ...s, defaultTemplateId } : s))
    : [...current, { name: trimmed, locked: false, defaultTemplateId }]
  await saveRegisteredSpaces(updated)
}

export async function createSpace(name: string, locked = false): Promise<string> {
  const trimmed = name.trim()
  if (!trimmed) throw new Error("Space name cannot be empty.")
  if (isReservedSpaceName(trimmed)) {
    throw new Error(`"${trimmed}" is reserved for the default unspaced notes space.`)
  }
  const current = await getRegisteredSpaces()
  if (!current.some((s) => s.name === trimmed)) {
    await saveRegisteredSpaces([...current, { name: trimmed, locked, defaultTemplateId: null }])
  }
  return trimmed
}

export async function setSpaceLocked(spaceName: string, locked: boolean): Promise<void> {
  const trimmed = spaceName.trim()
  if (!trimmed) throw new Error("Space name cannot be empty.")
  if (trimmed === DEFAULT_UNSPACED_SPACE_ID || isReservedSpaceName(trimmed)) {
    throw new Error("Default space cannot be locked.")
  }

  const current = await getRegisteredSpaces()
  const exists = current.some((s) => s.name === trimmed)
  const updated = exists
    ? current.map((s) => (s.name === trimmed ? { ...s, locked } : s))
    : [...current, { name: trimmed, locked, defaultTemplateId: null }]
  await saveRegisteredSpaces(updated)
}

export async function renameSpace(oldName: string, newName: string): Promise<void> {
  const trimmedOld = oldName.trim()
  const trimmedNew = newName.trim()
  if (!trimmedOld || !trimmedNew) throw new Error("Space names cannot be empty.")
  if (trimmedOld === DEFAULT_UNSPACED_SPACE_ID) {
    throw new Error("Default space cannot be renamed.")
  }
  if (isReservedSpaceName(trimmedNew)) {
    throw new Error(`"${trimmedNew}" is reserved for the default unspaced notes space.`)
  }
  if (trimmedOld === trimmedNew) return

  // 1. Update in memos
  await db
    .update(memos)
    .set({ space: trimmedNew, updatedAt: new Date() })
    .where(eq(memos.space, trimmedOld))

  // 2. Update in registered spaces list (preserve lock state)
  const current = await getRegisteredSpaces()
  const oldEntry = current.find((s) => s.name === trimmedOld)
  const updated = current.map((s) =>
    s.name === trimmedOld
      ? { name: trimmedNew, locked: s.locked, defaultTemplateId: s.defaultTemplateId ?? null }
      : s,
  )
  if (!updated.some((s) => s.name === trimmedNew)) {
    updated.push({
      name: trimmedNew,
      locked: Boolean(oldEntry?.locked),
      defaultTemplateId: oldEntry?.defaultTemplateId ?? null,
    })
  }
  const { renameSpaceViews } = await import("./noteSpaceViews")
  await renameSpaceViews(trimmedOld, trimmedNew)
  await saveRegisteredSpaces(updated)
}

export async function mergeSpaces(sourceName: string, targetName: string): Promise<void> {
  const trimmedSource = sourceName.trim()
  const trimmedTarget = targetName.trim()
  if (!trimmedSource || !trimmedTarget) throw new Error("Space names cannot be empty.")
  if (trimmedSource === trimmedTarget) return

  const isSourceDefault = trimmedSource === DEFAULT_UNSPACED_SPACE_ID
  const isTargetDefault = trimmedTarget === DEFAULT_UNSPACED_SPACE_ID

  // 1. Move all memos from source to target (default space maps to NULL space)
  await db
    .update(memos)
    .set({ space: isTargetDefault ? null : trimmedTarget, updatedAt: new Date() })
    .where(
      isSourceDefault
        ? or(isNull(memos.space), eq(memos.space, ""))
        : eq(memos.space, trimmedSource),
    )

  // 2. Update registered spaces list (never add or remove the built-in default space)
  const current = await getRegisteredSpaces()
  const updated = isSourceDefault ? [...current] : current.filter((s) => s.name !== trimmedSource)
  if (!isTargetDefault && !updated.some((s) => s.name === trimmedTarget)) {
    updated.push({ name: trimmedTarget, locked: false, defaultTemplateId: null })
  }
  await saveRegisteredSpaces(updated)
  if (!isSourceDefault) {
    const { deleteSpaceViews } = await import("./noteSpaceViews")
    await deleteSpaceViews(trimmedSource)
  }
}

export async function deleteSpace(spaceName: string, deleteNotes = false): Promise<void> {
  const trimmed = spaceName.trim()
  if (!trimmed) throw new Error("Space name cannot be empty.")
  if (trimmed === DEFAULT_UNSPACED_SPACE_ID) {
    throw new Error("Default space cannot be removed.")
  }

  if (deleteNotes) {
    // Delete all notes in this space (assets stay scoped to the space)
    const inSpace = eq(memos.space, trimmed)
    const spaceMemos = await db.select().from(memos).where(inSpace)
    for (const m of spaceMemos) await stampMemoAssetSpace(m)
    const deletedIds = await purgeMemos(
      spaceMemos.map((m) => m.id),
      inSpace,
    )
    if (deletedIds.length > 0) {
      await Promise.all([
        markManyKnowledgeTargetsRemoved("memo", deletedIds),
        removeManyKnowledgeLinksForSources("memo", deletedIds),
        purgeManyEntityEmbeddings("memo", deletedIds),
      ]).catch((err) => {
        console.error("[KnowledgeLinks] Failed cleaning up links/embeddings on deleteSpace:", err)
      })
    }
  } else {
    // Unassign space from memos (keep notes intact in All Notes)
    await db
      .update(memos)
      .set({ space: null, updatedAt: new Date() })
      .where(eq(memos.space, trimmed))
  }

  // Remove from registered spaces list
  const current = await getRegisteredSpaces()
  await saveRegisteredSpaces(current.filter((s) => s.name !== trimmed))
  const { deleteSpaceViews } = await import("./noteSpaceViews")
  await deleteSpaceViews(trimmed)
}
