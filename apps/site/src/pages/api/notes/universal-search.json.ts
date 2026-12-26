import { db } from "@anh-pw/db"
import {
  contentItems,
  mediaAssets,
  memos,
  people,
  personAssets,
  personMemos,
  scheduleItemPeople,
  scheduleItems,
} from "@anh-pw/db/schema"
import type { APIRoute } from "astro"
import { and, desc, eq, ilike, inArray, or } from "drizzle-orm"
import { jsonError } from "../../../lib/api/jsonResponse"
import { activeMemoConditions, getLockedSpaceNames } from "../../../lib/models/memos"
import { isValidRelationshipUuid } from "../../../lib/models/relationships"
import { stripMarkdownForPreview } from "../../../lib/notes/attachments"
import { isTaskMemo, resolveMemoTaskSummary } from "../../../lib/notes/metadata"
import { normalizeSearchFold } from "../../../lib/relationships/peopleHelpers"

export type UniversalSearchScope =
  | "all"
  | "people"
  | "notes"
  | "tasks"
  | "assets"
  | "schedule"
  | "posts"

const VALID_SCOPES = new Set<UniversalSearchScope>([
  "all",
  "people",
  "notes",
  "tasks",
  "assets",
  "schedule",
  "posts",
])

function escapeIlike(raw: string): string {
  return raw.replace(/[\\%_]/g, "\\$&")
}

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 160)
  const rawScope = (url.searchParams.get("scope") ?? "all").trim() as UniversalSearchScope
  const scope: UniversalSearchScope = VALID_SCOPES.has(rawScope) ? rawScope : "all"
  const rawPersonId = (url.searchParams.get("personId") ?? "").trim()
  const personId = isValidRelationshipUuid(rawPersonId) ? rawPersonId : null

  if (!personId && q.length < 2) {
    return Response.json({
      ok: true,
      scope,
      personId: null,
      people: [],
      notes: [],
      tasks: [],
      assets: [],
      schedule: [],
      posts: [],
    })
  }

  const qFold = normalizeSearchFold(q)
  const pattern = q ? `%${escapeIlike(q)}%` : null

  const wantPeople = !personId && (scope === "all" || scope === "people")
  const wantNotes = scope === "all" || scope === "notes"
  const wantTasks = scope === "all" || scope === "tasks"
  const wantAssets = scope === "all" || scope === "assets"
  const wantSchedule = scope === "all" || scope === "schedule"
  const wantPosts = !personId && (scope === "all" || scope === "posts")

  // Resolve constrained memoIds & scheduleItemIds if scoped to a person
  let scopedMemoIds: string[] | null = null
  let scopedScheduleIds: string[] | null = null

  if (personId) {
    const [pmRows, spRows] = await Promise.all([
      db
        .select({ memoId: personMemos.memoId })
        .from(personMemos)
        .where(eq(personMemos.personId, personId)),
      db
        .select({ scheduleItemId: scheduleItemPeople.scheduleItemId })
        .from(scheduleItemPeople)
        .where(eq(scheduleItemPeople.personId, personId)),
    ])
    scopedMemoIds = pmRows.map((r) => r.memoId)
    scopedScheduleIds = spRows.map((r) => r.scheduleItemId)
  }

  const [
    lockedSpaces,
    allPeopleRows,
    memoRows,
    personAssetRows,
    mediaRows,
    scheduleRows,
    postRows,
  ] = await Promise.all([
    getLockedSpaceNames().catch(() => [] as string[]),
    wantPeople
      ? db.select().from(people).where(eq(people.isArchived, false)).limit(200)
      : Promise.resolve([]),
    wantNotes || wantTasks
      ? personId && scopedMemoIds && scopedMemoIds.length === 0
        ? Promise.resolve([])
        : db
            .select()
            .from(memos)
            .where(
              and(
                ...activeMemoConditions(),
                personId && scopedMemoIds ? inArray(memos.id, scopedMemoIds) : undefined,
                pattern ? ilike(memos.content, pattern) : undefined,
              ),
            )
            .orderBy(desc(memos.updatedAt))
            .limit(40)
      : Promise.resolve([]),
    wantAssets
      ? db
          .select({
            id: personAssets.id,
            personId: personAssets.personId,
            personName: people.name,
            category: personAssets.category,
            title: personAssets.title,
            note: personAssets.note,
            filename: mediaAssets.filename,
            mime: mediaAssets.mime,
            cdnUrl: mediaAssets.cdnUrl,
            thumbnailUrl: mediaAssets.thumbnailUrl,
            createdAt: personAssets.createdAt,
          })
          .from(personAssets)
          .innerJoin(mediaAssets, eq(personAssets.mediaAssetId, mediaAssets.id))
          .innerJoin(people, eq(personAssets.personId, people.id))
          .where(
            and(
              personId ? eq(personAssets.personId, personId) : undefined,
              pattern
                ? or(
                    ilike(personAssets.title, pattern),
                    ilike(personAssets.note, pattern),
                    ilike(mediaAssets.filename, pattern),
                  )
                : undefined,
            ),
          )
          .orderBy(desc(personAssets.createdAt))
          .limit(20)
      : Promise.resolve([]),
    wantAssets && !personId && pattern
      ? db
          .select()
          .from(mediaAssets)
          .where(ilike(mediaAssets.filename, pattern))
          .orderBy(desc(mediaAssets.createdAt))
          .limit(12)
      : Promise.resolve([]),
    wantSchedule
      ? personId && scopedScheduleIds && scopedScheduleIds.length === 0
        ? Promise.resolve([])
        : db
            .select()
            .from(scheduleItems)
            .where(
              and(
                personId && scopedScheduleIds
                  ? inArray(scheduleItems.id, scopedScheduleIds)
                  : undefined,
                pattern
                  ? or(
                      ilike(scheduleItems.title, pattern),
                      ilike(scheduleItems.location, pattern),
                      ilike(scheduleItems.agenda, pattern),
                      ilike(scheduleItems.outcome, pattern),
                    )
                  : undefined,
              ),
            )
            .orderBy(desc(scheduleItems.dateStr))
            .limit(20)
      : Promise.resolve([]),
    wantPosts && pattern
      ? db
          .select({
            id: contentItems.id,
            type: contentItems.type,
            slug: contentItems.slug,
            title: contentItems.title,
            summary: contentItems.summary,
          })
          .from(contentItems)
          .where(
            or(
              ilike(contentItems.title, pattern),
              ilike(contentItems.summary, pattern),
              ilike(contentItems.body, pattern),
            ),
          )
          .orderBy(desc(contentItems.updatedAt))
          .limit(12)
      : Promise.resolve([]),
  ])

  const peopleHits = allPeopleRows
    .filter((p) => {
      if (!qFold) return true
      const haystack = normalizeSearchFold(
        [
          p.name,
          p.nickname ?? "",
          p.role ?? "",
          p.organization ?? "",
          p.location ?? "",
          p.memoryCue,
          ...(Array.isArray(p.tags) ? p.tags : []),
          ...(Array.isArray(p.quickFacts) ? p.quickFacts.map((f) => `${f.label} ${f.value}`) : []),
        ].join(" "),
      )
      return haystack.includes(qFold)
    })
    .slice(0, 12)
    .map((p) => ({
      id: p.id,
      name: p.name,
      nickname: p.nickname,
      avatarUrl: p.avatarUrl,
      circle: p.circle,
      subtitle: [p.role, p.organization, p.location].filter(Boolean).join(" · "),
      url: `/notes?view=people&person=${encodeURIComponent(p.id)}`,
    }))

  const lockedSet = new Set(lockedSpaces)
  const visibleMemos = memoRows.filter((m) => !m.space || !lockedSet.has(m.space))

  const taskHits = wantTasks
    ? visibleMemos
        .filter((m) => isTaskMemo(m))
        .slice(0, 15)
        .map((m) => {
          const summary = resolveMemoTaskSummary(m)
          return {
            id: m.id,
            title: stripMarkdownForPreview(m.content, 100) || "Untitled task",
            status: summary.isCompleted ? "done" : summary.status,
            dueAt: summary.dueDateKey,
            streamScope: m.streamScope,
            url: `/notes?view=tasks`,
          }
        })
    : []

  const noteHits = wantNotes
    ? visibleMemos
        .filter((m) => scope === "notes" || !isTaskMemo(m))
        .slice(0, 15)
        .map((m) => ({
          id: m.id,
          title: stripMarkdownForPreview(m.content, 100) || "Untitled note",
          streamScope: m.streamScope,
          createdAt: m.createdAt.toISOString(),
          url: `/notes?dialog=edit&id=${encodeURIComponent(m.id)}`,
        }))
    : []

  const seenAssetUrls = new Set<string>()
  const assetHits = [
    ...personAssetRows.map((a) => {
      seenAssetUrls.add(a.cdnUrl)
      return {
        id: a.id,
        title: a.title || a.filename,
        category: a.category,
        personId: a.personId,
        personName: a.personName,
        mime: a.mime,
        url: a.cdnUrl,
        thumbnailUrl: a.thumbnailUrl,
      }
    }),
    ...mediaRows
      .filter((m) => !seenAssetUrls.has(m.cdnUrl))
      .map((m) => ({
        id: m.id,
        title: m.filename,
        category: "media",
        personId: null as string | null,
        personName: null as string | null,
        mime: m.mime,
        url: m.cdnUrl,
        thumbnailUrl: m.thumbnailUrl,
      })),
  ].slice(0, 15)

  const scheduleHits = scheduleRows.map((s) => ({
    id: s.id,
    kind: s.kind,
    title: s.title,
    dateStr: s.dateStr,
    location: s.location,
    url: `/notes?view=calendar&date=${encodeURIComponent(s.dateStr)}`,
  }))

  const postHits = postRows.map((p) => ({
    id: p.id,
    type: p.type,
    slug: p.slug,
    title: p.title,
    summary: p.summary,
    url: `/dash/posts`,
  }))

  return Response.json({
    ok: true,
    scope,
    personId,
    people: peopleHits,
    notes: noteHits,
    tasks: taskHits,
    assets: assetHits,
    schedule: scheduleHits,
    posts: postHits,
  })
}
