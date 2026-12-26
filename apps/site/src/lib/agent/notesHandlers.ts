import { AiConsentError, assertPrivateAiAllowed } from "../ai/guard"
import { hasTokenScope } from "../auth/apiTokenScopes"
import {
  authenticateManagementToken,
  jsonError,
  jsonOk,
  readJsonBody,
  requireConfirm,
  requireManagementToken,
} from "../auth/managementToken"
import { isContentType } from "../contentTypes"
import {
  type ContentStatus,
  createContent,
  getContentById,
  listTranslations,
  upsertTranslation,
} from "../models/content"
import { listMemoAttachments } from "../models/memoAttachments"
import {
  countMemos,
  createMemo,
  createSpace,
  deleteMemo,
  deleteSpace,
  getLockedSpaceNames,
  getMemoById,
  getMemosMonthStats,
  getMemosStats,
  getMemosTasksStats,
  listMemos,
  mergeSpaces,
  renameSpace,
  setSpaceLocked,
  toggleMemoTask,
  updateMemo,
} from "../models/memos"
import { checkSlugAvailability } from "../models/slug"
import {
  DEFAULT_UNSPACED_SPACE_ID,
  getUnspacedNoteCount,
  isReservedSpaceName,
  parseNotesQueryParams,
} from "../notes/listing"
import { isLockedSpace } from "../notes/privateScope"
import { crossPost, formatPosseResults } from "../posse/index"
import { slugify } from "../slug"
import { asStringArray, serializeContent, serializeMemo } from "./serialize"

function resolveOrigin(url: URL): string {
  return (process.env.APP_URL?.trim() || url.origin).replace(/\/$/, "")
}

function parseBoolParam(value: string | null): boolean {
  return value === "true"
}

export async function handleListNotes(request: Request, url: URL): Promise<Response> {
  const denied = await requireManagementToken(request, "notes:read")
  if (denied) return denied

  const params = new URLSearchParams(url.searchParams)
  if (!params.get("search") && params.get("q")) {
    params.set("search", params.get("q") ?? "")
  }

  const {
    tag,
    space,
    search,
    date,
    month,
    onlyPinned,
    onlyTasks,
    taskScope,
    priority,
    hasGeo,
    limit,
    offset,
  } = parseNotesQueryParams(params)
  const includeArchived = parseBoolParam(url.searchParams.get("includeArchived"))
  const includeLockedSpaces = parseBoolParam(url.searchParams.get("includeLockedSpaces"))
  const rawVis = url.searchParams.get("visibility")
  if (rawVis && !["all", "private", "protected", "public"].includes(rawVis)) {
    return jsonError(400, "Invalid visibility. Expected all, private, protected, or public")
  }
  const visibility: "private" | "protected" | "public" | undefined =
    rawVis === "private" || rawVis === "protected" || rawVis === "public" ? rawVis : undefined

  const lockedSpaces = space || includeLockedSpaces ? [] : await getLockedSpaceNames()
  const filterOptions = {
    tag,
    space,
    lockedSpaces,
    visibility,
    search,
    date,
    month,
    onlyPinned,
    onlyTasks,
    taskScope,
    priority,
    hasGeo,
    includeArchived,
  }

  const [items, filteredTotal, stats, viewStats] = await Promise.all([
    listMemos({ ...filterOptions, limit, offset }),
    countMemos(filterOptions),
    getMemosStats(),
    month ? getMemosMonthStats(month) : taskScope ? getMemosTasksStats() : Promise.resolve(null),
  ])

  const origin = resolveOrigin(url)
  return jsonOk({
    total: stats.total,
    filteredTotal,
    limit,
    offset,
    memos: items.map((memo) => serializeMemo(memo, origin)),
    stats,
    ...(viewStats ? { viewStats } : {}),
  })
}

export async function handleCreateNote(request: Request, url: URL): Promise<Response> {
  const denied = await requireManagementToken(request, "notes:write")
  if (denied) return denied

  const body = await readJsonBody<{
    content?: unknown
    visibility?: unknown
    password?: unknown
    isPinned?: unknown
    space?: unknown
    metadata?: unknown
  }>(request)
  if (!body.ok) return body.response

  const data = body.data
  const content = typeof data.content === "string" ? data.content.trim() : ""
  if (!content) {
    return jsonError(400, "content is required and cannot be empty")
  }

  let visibility: "private" | "protected" | "public" = "private"
  if (data.visibility !== undefined) {
    if (
      data.visibility !== "private" &&
      data.visibility !== "protected" &&
      data.visibility !== "public"
    ) {
      return jsonError(400, "visibility must be private, protected, or public")
    }
    visibility = data.visibility
  }

  const password = typeof data.password === "string" ? data.password.trim() : ""
  if (visibility === "protected" && !password) {
    return jsonError(400, "password is required when visibility is protected")
  }

  const isPinned = Boolean(data.isPinned)
  const space = typeof data.space === "string" && data.space.trim() ? data.space.trim() : null
  const metadata =
    typeof data.metadata === "object" && data.metadata !== null && !Array.isArray(data.metadata)
      ? (data.metadata as Record<string, unknown>)
      : undefined

  try {
    const memo = await createMemo({
      content,
      visibility,
      password: password || null,
      isPinned,
      space,
      metadata,
    })

    return jsonOk({ memo: serializeMemo(memo, resolveOrigin(url)) }, 201)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to create note."
    return jsonError(500, msg)
  }
}

export async function handleGetNote(
  id: string | undefined,
  request: Request,
  url: URL,
): Promise<Response> {
  const denied = await requireManagementToken(request, "notes:read")
  if (denied) return denied

  if (!id) return jsonError(400, "id is required")
  const memo = await getMemoById(id)
  if (!memo || memo.deletedAt) return jsonError(404, "Note not found")

  return jsonOk({ memo: serializeMemo(memo, resolveOrigin(url)) })
}

export async function handleUpdateNote(
  id: string | undefined,
  request: Request,
  url: URL,
): Promise<Response> {
  const denied = await requireManagementToken(request, "notes:write")
  if (denied) return denied

  if (!id) return jsonError(400, "id is required")
  const existing = await getMemoById(id)
  if (!existing || existing.deletedAt) return jsonError(404, "Note not found")

  const body = await readJsonBody<{
    content?: unknown
    appendContent?: unknown
    visibility?: unknown
    password?: unknown
    isPinned?: unknown
    isArchived?: unknown
    space?: unknown
    metadata?: unknown
    taskIndex?: unknown
    taskCompleted?: unknown
  }>(request)
  if (!body.ok) return body.response

  const data = body.data
  const origin = resolveOrigin(url)

  // Task checklist toggle (can run standalone or alongside other metadata updates)
  if (data.taskIndex !== undefined || data.taskCompleted !== undefined) {
    if (typeof data.taskIndex !== "number" || typeof data.taskCompleted !== "boolean") {
      return jsonError(
        400,
        "Both taskIndex (number) and taskCompleted (boolean) are required together",
      )
    }
    const toggled = await toggleMemoTask(id, data.taskIndex, data.taskCompleted)
    if (!toggled) return jsonError(404, "Note not found")

    const hasOtherUpdates =
      data.content !== undefined ||
      data.appendContent !== undefined ||
      data.visibility !== undefined ||
      data.password !== undefined ||
      data.isPinned !== undefined ||
      data.isArchived !== undefined ||
      data.space !== undefined ||
      data.metadata !== undefined

    if (!hasOtherUpdates) {
      return jsonOk({ memo: serializeMemo(toggled, origin) })
    }
  }

  const updates: Parameters<typeof updateMemo>[1] = {}

  if (data.content !== undefined) {
    if (typeof data.content !== "string" || !data.content.trim()) {
      return jsonError(400, "content must be a non-empty string")
    }
    updates.content = data.content
  } else if (typeof data.appendContent === "string" && data.appendContent.trim()) {
    const baseContent = (await getMemoById(id))?.content ?? existing.content
    updates.content = baseContent
      ? `${baseContent.trimEnd()}\n\n${data.appendContent.trim()}`
      : data.appendContent.trim()
  }

  if (data.visibility !== undefined) {
    if (
      data.visibility !== "private" &&
      data.visibility !== "protected" &&
      data.visibility !== "public"
    ) {
      return jsonError(400, "visibility must be private, protected, or public")
    }
    updates.visibility = data.visibility
  }

  const targetVisibility = updates.visibility ?? existing.visibility
  if (data.password !== undefined) {
    if (data.password === null) {
      updates.password = null
    } else if (typeof data.password === "string") {
      updates.password = data.password.trim() || null
    } else {
      return jsonError(400, "password must be a string or null")
    }
  }

  if (targetVisibility === "protected") {
    const nextPassword = updates.password !== undefined ? updates.password : existing.passwordHash
    if (!nextPassword) {
      return jsonError(400, "password is required when visibility is protected")
    }
  }

  if (typeof data.isPinned === "boolean") {
    updates.isPinned = data.isPinned
  }
  if (typeof data.isArchived === "boolean") {
    updates.isArchived = data.isArchived
  }
  if (data.space !== undefined) {
    updates.space = typeof data.space === "string" && data.space.trim() ? data.space.trim() : null
  }
  if (data.metadata !== undefined) {
    if (
      typeof data.metadata !== "object" ||
      data.metadata === null ||
      Array.isArray(data.metadata)
    ) {
      return jsonError(400, "metadata must be an object")
    }
    updates.metadata = data.metadata as Record<string, unknown>
  }

  const updated = await updateMemo(id, updates)
  if (!updated) return jsonError(404, "Note not found")

  return jsonOk({ memo: serializeMemo(updated, origin) })
}

export async function handleDeleteNote(
  id: string | undefined,
  request: Request,
  url: URL,
): Promise<Response> {
  const denied = await requireManagementToken(request, "notes:write")
  if (denied) return denied

  if (!id) return jsonError(400, "id is required")

  const body = await readJsonBody(request)
  if (!body.ok) return body.response

  const confirmError = requireConfirm(body.data, url)
  if (confirmError) return confirmError

  const deleted = await deleteMemo(id)
  if (!deleted) return jsonError(404, "Note not found")

  return jsonOk({ deleted: true, id })
}

export async function handlePromoteNote(
  id: string | undefined,
  request: Request,
): Promise<Response> {
  const authResult = await authenticateManagementToken(request, "content:write")
  if (!authResult.ok) return authResult.response
  if (!hasTokenScope(authResult.auth.scopes, "notes:read")) {
    return jsonError(403, 'Forbidden: API token lacks required scope "notes:read".', {
      requiredScope: "notes:read",
    })
  }

  if (!id) return jsonError(400, "id is required")
  const memo = await getMemoById(id)
  if (!memo || memo.deletedAt) return jsonError(404, "Note not found")

  const body = await readJsonBody<{
    type?: string
    title?: string
    slug?: string
    summary?: string
    body?: string
    seoTitle?: string | null
    seoDescription?: string | null
    tagNames?: unknown
    publish?: boolean
    status?: ContentStatus
    password?: string
    scheduledAt?: string | null
    primaryLanguage?: string
    allowedLanguages?: unknown
    languageFallbacks?: unknown
    translations?: unknown
    posseChannels?: { x?: boolean; facebook?: boolean; zalo?: boolean; linkedin?: boolean }
    useAi?: boolean
    language?: string
    tone?: string
    instructions?: string
    archiveNote?: boolean
  }>(request)
  if (!body.ok) return body.response

  const data = body.data
  const type = (data.type ?? "article").trim()
  if (!isContentType(type)) {
    return jsonError(
      400,
      "Invalid type. Expected one of: post, article, image, link, code, video, quote",
    )
  }

  const firstLine =
    memo.content
      .split("\n")
      .map((l) => l.trim().replace(/^[#\s*->]+/, ""))
      .find(Boolean) ?? "Untitled note"

  let title = data.title?.trim() || firstLine.slice(0, 100)
  let summary = data.summary?.trim() || undefined
  let contentBody = data.body !== undefined ? String(data.body) : memo.content
  let aiSeoTitle = data.seoTitle ?? null
  let aiSeoDescription = data.seoDescription ?? null
  let aiCoverMediaAssetId: string | null = null

  const memoTags = Array.isArray((memo.metadata as { tags?: unknown } | null)?.tags)
    ? ((memo.metadata as { tags: string[] }).tags ?? [])
    : []
  const explicitTags = asStringArray(data.tagNames) ?? []
  const mergedTags = Array.from(new Set([...memoTags, ...explicitTags]))

  if (data.useAi === true) {
    try {
      if (await isLockedSpace(memo.space)) {
        return jsonError(403, "This note is in a locked Space and is never sent to the AI.")
      }
      await assertPrivateAiAllowed()
      const { draftArticleFromMemo } = await import("../ai/smartContent")
      const draft = await draftArticleFromMemo(memo, {
        postType: type,
        title: data.title?.trim() || undefined,
        summary,
        body: data.body !== undefined ? String(data.body) : undefined,
        tags: explicitTags,
        language: data.language || "auto",
        fallbackLanguage:
          typeof data.primaryLanguage === "string" && data.primaryLanguage.trim()
            ? data.primaryLanguage.trim()
            : "vi",
        tone: data.tone,
        instructions: data.instructions,
      })
      if (!data.title?.trim() && draft.title?.trim()) title = draft.title.trim()
      if (!summary && draft.summary?.trim()) summary = draft.summary.trim()
      if (data.body === undefined && draft.body?.trim()) contentBody = draft.body
      if (!aiSeoTitle && draft.seoTitle?.trim()) aiSeoTitle = draft.seoTitle.trim()
      if (!aiSeoDescription && draft.seoDescription?.trim()) {
        aiSeoDescription = draft.seoDescription.trim()
      }
      if (draft.suggestedCover?.id) {
        aiCoverMediaAssetId = draft.suggestedCover.id
      }
      if (Array.isArray(draft.tags)) {
        for (const t of draft.tags) {
          if (typeof t === "string" && t.trim() && !mergedTags.includes(t.trim())) {
            mergedTags.push(t.trim())
          }
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "AI drafting failed"
      return jsonError(err instanceof AiConsentError ? 403 : 502, msg)
    }
  }

  const rawSlug = data.slug?.trim() || slugify(title)
  const slugCheck = await checkSlugAvailability(rawSlug)
  if (!slugCheck.ok) {
    return jsonError(409, "Slug is not available", { conflict: slugCheck.conflict, slug: rawSlug })
  }

  let status: ContentStatus = "draft"
  if (data.status) {
    if (
      !["draft", "scheduled", "public", "unlisted", "protected", "published"].includes(data.status)
    ) {
      return jsonError(400, "status must be draft, scheduled, public, unlisted, or protected")
    }
    status = data.status === "published" ? "public" : data.status
  } else if (data.publish === true) {
    status = "public"
  }

  let scheduledAt: Date | null = null
  if (status === "scheduled") {
    const raw = typeof data.scheduledAt === "string" ? data.scheduledAt.trim() : ""
    const parsed = raw ? new Date(raw) : null
    if (!parsed || Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
      return jsonError(400, "scheduledAt must be a valid future ISO date string")
    }
    scheduledAt = parsed
  }

  let passwordHash: string | null = null
  if (status === "protected") {
    if (!data.password?.trim()) {
      return jsonError(400, "password is required for protected content")
    }
    const { hashPostPassword } = await import("../auth/postPassword")
    passwordHash = await hashPostPassword(data.password.trim())
  }

  const primaryLanguage =
    typeof data.primaryLanguage === "string" && data.primaryLanguage.trim()
      ? data.primaryLanguage.trim()
      : "vi"
  const allowedLanguages = asStringArray(data.allowedLanguages) ?? ["vi", "en", "zh"]
  if (!allowedLanguages.includes(primaryLanguage)) allowedLanguages.unshift(primaryLanguage)

  const item = await createContent({
    type,
    slug: slugCheck.slug,
    title,
    summary,
    body: contentBody,
    seoTitle: aiSeoTitle,
    seoDescription: aiSeoDescription,
    coverMediaAssetId: aiCoverMediaAssetId,
    status,
    passwordHash,
    scheduledAt,
    posseChannels:
      data.posseChannels && typeof data.posseChannels === "object"
        ? {
            x: Boolean(data.posseChannels.x),
            facebook: Boolean(data.posseChannels.facebook),
            zalo: Boolean(data.posseChannels.zalo),
            linkedin: Boolean(data.posseChannels.linkedin),
          }
        : undefined,
    primaryLanguage,
    allowedLanguages,
    languageFallbacks:
      data.languageFallbacks &&
      typeof data.languageFallbacks === "object" &&
      !Array.isArray(data.languageFallbacks)
        ? (data.languageFallbacks as Record<string, string>)
        : {},
    tagNames: mergedTags,
  })

  if (Array.isArray(data.translations)) {
    for (const tr of data.translations) {
      if (tr && typeof tr === "object") {
        const rec = tr as Record<string, unknown>
        const locale = typeof rec.locale === "string" ? rec.locale.trim() : ""
        const trTitle = typeof rec.title === "string" ? rec.title.trim() : ""
        if (locale && locale !== primaryLanguage && trTitle) {
          await upsertTranslation({
            contentItemId: item.id,
            locale,
            title: trTitle,
            summary: typeof rec.summary === "string" ? rec.summary.trim() : null,
            body: typeof rec.body === "string" ? rec.body : "",
            seoTitle: typeof rec.seoTitle === "string" ? rec.seoTitle.trim() : null,
            seoDescription:
              typeof rec.seoDescription === "string" ? rec.seoDescription.trim() : null,
          })
        }
      }
    }
  }

  if (data.archiveNote === true) {
    await updateMemo(memo.id, { isArchived: true })
  }

  let posseMessage: string | undefined
  if (status === "public" && item.posseChannels) {
    const results = await crossPost(item, item.posseChannels)
    const formatted = formatPosseResults(results)
    if (formatted) posseMessage = formatted
  }

  const saved = (await getContentById(item.id)) ?? item
  const translations = await listTranslations(item.id)
  return jsonOk(
    {
      ...serializeContent(saved, translations),
      sourceMemoId: memo.id,
      ...(posseMessage ? { posse: posseMessage } : {}),
    },
    201,
  )
}

export async function handleListNoteSpaces(request: Request): Promise<Response> {
  const denied = await requireManagementToken(request, "notes:read")
  if (denied) return denied

  const stats = await getMemosStats()
  return jsonOk({
    spaces: stats.spaces,
    unspacedCount: getUnspacedNoteCount(stats.total, stats.spaces),
    total: stats.total,
    stats,
  })
}

export async function handleManageNoteSpaces(request: Request, url: URL): Promise<Response> {
  const denied = await requireManagementToken(request, "notes:write")
  if (denied) return denied

  const parsed = await readJsonBody<{
    action?: unknown
    name?: unknown
    oldName?: unknown
    newName?: unknown
    sourceName?: unknown
    targetName?: unknown
    spaceName?: unknown
    deleteNotes?: unknown
    locked?: unknown
    confirm?: unknown
  }>(request)
  if (!parsed.ok) return parsed.response

  const body = parsed.data
  const action = typeof body.action === "string" ? body.action.toLowerCase() : ""

  try {
    if (action === "create") {
      const name = typeof body.name === "string" ? body.name.trim() : ""
      if (!name) return jsonError(400, "Space name cannot be empty.")
      if (isReservedSpaceName(name)) {
        return jsonError(400, `"${name}" is reserved for the default unspaced notes space.`)
      }
      await createSpace(name, Boolean(body.locked))
    } else if (action === "set_locked") {
      const spaceName = typeof body.spaceName === "string" ? body.spaceName.trim() : ""
      if (!spaceName) return jsonError(400, "spaceName is required.")
      if (spaceName === DEFAULT_UNSPACED_SPACE_ID || isReservedSpaceName(spaceName)) {
        return jsonError(400, "Default space cannot be locked.")
      }
      if (typeof body.locked !== "boolean") {
        return jsonError(400, "locked must be a boolean.")
      }
      await setSpaceLocked(spaceName, body.locked)
    } else if (action === "rename") {
      const oldName = typeof body.oldName === "string" ? body.oldName.trim() : ""
      const newName = typeof body.newName === "string" ? body.newName.trim() : ""
      if (!oldName || !newName) return jsonError(400, "oldName and newName are required.")
      if (oldName === DEFAULT_UNSPACED_SPACE_ID) {
        return jsonError(400, "Default space cannot be renamed.")
      }
      if (isReservedSpaceName(newName)) {
        return jsonError(400, `"${newName}" is reserved for the default unspaced notes space.`)
      }
      await renameSpace(oldName, newName)
    } else if (action === "merge") {
      const confirmError = requireConfirm(body, url)
      if (confirmError) return confirmError
      const sourceName = typeof body.sourceName === "string" ? body.sourceName.trim() : ""
      const targetName = typeof body.targetName === "string" ? body.targetName.trim() : ""
      if (!sourceName || !targetName) {
        return jsonError(400, "sourceName and targetName are required.")
      }
      await mergeSpaces(sourceName, targetName)
    } else if (action === "delete") {
      const confirmError = requireConfirm(body, url)
      if (confirmError) return confirmError
      const spaceName = typeof body.spaceName === "string" ? body.spaceName.trim() : ""
      if (!spaceName) return jsonError(400, "spaceName is required.")
      if (spaceName === DEFAULT_UNSPACED_SPACE_ID) {
        return jsonError(400, "Default space cannot be removed.")
      }
      await deleteSpace(spaceName, Boolean(body.deleteNotes))
    } else {
      return jsonError(
        400,
        "Invalid action. Expected create, set_locked, rename, merge, or delete.",
      )
    }

    const stats = await getMemosStats()
    return jsonOk({
      ok: true,
      spaces: stats.spaces,
      unspacedCount: getUnspacedNoteCount(stats.total, stats.spaces),
      stats,
    })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to process space action."
    return jsonError(400, msg)
  }
}

export async function handleListNoteAttachments(request: Request, url: URL): Promise<Response> {
  const denied = await requireManagementToken(request, "notes:read")
  if (denied) return denied

  const { tag, space, date, onlyPinned, onlyTasks } = parseNotesQueryParams(url.searchParams)
  const category = url.searchParams.get("category")
  const unusedOnly = parseBoolParam(url.searchParams.get("unused"))

  const result = await listMemoAttachments({ tag, space, date, onlyPinned, onlyTasks })
  let items = result.items
  if (category && ["media", "audio", "documents"].includes(category)) {
    items = items.filter((item) => item.category === category)
  }
  if (unusedOnly) {
    items = items.filter((item) => item.isUnused)
  }

  return jsonOk({
    items,
    counts: result.counts,
    viewStats: result.viewStats,
  })
}
