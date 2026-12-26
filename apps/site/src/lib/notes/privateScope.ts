/**
 * The readers every automated feature must use (assistant, briefs, triage,
 * automations, sync). The plain model functions do NOT enforce locked Spaces
 * when a caller passes `space=` or an id; these do, always:
 *
 * - notes in locked Spaces are never returned,
 * - notes in the trash are never returned,
 * - asking for a locked Space by name is an error, not an empty list.
 */
import { db } from "@anh-pw/db"
import { memos } from "@anh-pw/db/schema"
import { inArray } from "drizzle-orm"
import {
  getLockedSpaceNames,
  getMemoById,
  type ListMemosOptions,
  listMemos,
  type MemoItem,
} from "../models/memos"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export class LockedSpaceError extends Error {
  readonly code = "locked_space"
  readonly space: string
  constructor(space: string) {
    super(`The Space "${space}" is locked and is not available to automated features.`)
    this.name = "LockedSpaceError"
    this.space = space
  }
}

function normalize(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase()
}

/** Normalised names of the locked Spaces, read fresh from the registry. */
export async function getLockedSpaceSet(): Promise<Set<string>> {
  const names = await getLockedSpaceNames()
  return new Set(names.map(normalize).filter(Boolean))
}

/** True when `name` is a locked Space. Notes without a Space are never locked. */
export async function isLockedSpace(name: string | null | undefined): Promise<boolean> {
  const key = normalize(name)
  if (!key) return false
  return (await getLockedSpaceSet()).has(key)
}

/** Drops everything that sits in a locked Space. Pass `locked` to reuse one lookup. */
export async function filterUnlocked<T extends { space?: string | null }>(
  items: readonly T[],
  locked?: ReadonlySet<string>,
): Promise<T[]> {
  const set = locked ?? (await getLockedSpaceSet())
  if (set.size === 0) return [...items]
  return items.filter((item) => !set.has(normalize(item.space)))
}

/** `ListMemosOptions` without the switches that could widen the scope. */
export type AutomationListOptions = Omit<ListMemosOptions, "lockedSpaces" | "onlyDeleted">

/**
 * `listMemos` for automated readers: locked Spaces and the trash are always
 * excluded. Throws `LockedSpaceError` when `options.space` names a locked Space.
 */
export async function listMemosForAutomation(
  options: AutomationListOptions = {},
): Promise<MemoItem[]> {
  const lockedNames = await getLockedSpaceNames()
  const locked = new Set(lockedNames.map(normalize).filter(Boolean))
  if (options.space && locked.has(normalize(options.space))) {
    throw new LockedSpaceError(options.space)
  }
  const rows = await listMemos({ ...options, lockedSpaces: lockedNames, onlyDeleted: false })
  // Belt and braces: the SQL filter compares names exactly; this one is normalised.
  return rows.filter((memo) => !memo.deletedAt && !locked.has(normalize(memo.space)))
}

/** One note by id, or `null` when it is missing, in the trash or in a locked Space. */
export async function getMemoForAutomation(id: string): Promise<MemoItem | null> {
  const memo = await getMemoById(id)
  if (!memo || memo.deletedAt) return null
  return (await isLockedSpace(memo.space)) ? null : memo
}

/** Which of these notes an automated feature may not read (any more): deleted, in the trash, or locked. */
export async function findUnavailableNotes(ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const [rows, locked] = await Promise.all([
    db
      .select({ id: memos.id, space: memos.space, deletedAt: memos.deletedAt })
      .from(memos)
      .where(
        inArray(
          memos.id,
          ids.filter((id) => UUID_RE.test(id)),
        ),
      ),
    getLockedSpaceSet(),
  ])
  const readable = new Set(
    rows.filter((row) => !row.deletedAt && !locked.has(normalize(row.space))).map((row) => row.id),
  )
  return new Set(ids.filter((id) => !readable.has(id)))
}
