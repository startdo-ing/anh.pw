import type { KnowledgeEntityType } from "./refs"
import type { ResolvedKnowledgeRefLike } from "./renderRef"

interface RefRequest {
  targetType: KnowledgeEntityType
  targetId: string
}

const resolvedCache = new Map<string, ResolvedKnowledgeRefLike>()
const inflightRequests = new Map<string, Promise<ResolvedKnowledgeRefLike | null>>()

function normalizeLocale(locale?: string): string {
  const trimmed = locale?.trim().toLowerCase()
  return trimmed || "default"
}

function cacheKey(locale: string, targetType: KnowledgeEntityType, targetId: string): string {
  return `${locale}:${targetType}:${targetId.toLowerCase()}`
}

function fallbackRef(targetType: KnowledgeEntityType, targetId: string): ResolvedKnowledgeRefLike {
  return {
    targetType,
    targetId,
    status: "removed",
    title: targetType === "memo" ? "Removed note" : "Removed article",
    description: "",
    href: null,
    contentType: null,
    maturity: null,
  }
}

/** Pre-seed client cache with SSR-resolved references to avoid initial client fetches. */
export function seedKnowledgeRefCache(
  entries: Record<string, ResolvedKnowledgeRefLike> | undefined,
  locale?: string,
): void {
  if (!entries) return
  const normLocale = normalizeLocale(locale)
  for (const resolved of Object.values(entries)) {
    if (!resolved?.targetType || !resolved?.targetId) continue
    resolvedCache.set(cacheKey(normLocale, resolved.targetType, resolved.targetId), resolved)
  }
}

/** Synchronous cache lookup for client-side renderers like `NotesApp.renderMemoHtml`. */
export function getCachedKnowledgeRef(
  targetType: KnowledgeEntityType,
  targetId: string,
  locale?: string,
): ResolvedKnowledgeRefLike | undefined {
  return resolvedCache.get(cacheKey(normalizeLocale(locale), targetType, targetId))
}

/**
 * Force-fetch the latest metadata for a single knowledge reference from the server,
 * bypassing the client cache and updating the cache with the fresh result.
 */
export async function refreshKnowledgeRefClient(
  targetType: KnowledgeEntityType,
  targetId: string,
  locale?: string,
): Promise<ResolvedKnowledgeRefLike | null> {
  if (typeof fetch !== "function") return null
  const id = targetId.trim().toLowerCase()
  const normLocale = normalizeLocale(locale)
  const entityKey = `${targetType}:${id}`
  const fullKey = cacheKey(normLocale, targetType, id)

  try {
    const res = await fetch("/api/knowledge/resolve.json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        refs: [{ targetType, targetId: id }],
        locale: locale?.trim() || undefined,
      }),
    })
    if (!res.ok) return null
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean
      refs?: Record<string, ResolvedKnowledgeRefLike>
    } | null
    const found = data?.ok && data.refs ? data.refs[entityKey] : undefined
    if (found) {
      resolvedCache.set(fullKey, found)
      return found
    }
    return null
  } catch {
    return null
  }
}

/** Batch-resolve knowledge references via `/api/knowledge/resolve.json` with caching and deduplication. */
export async function resolveKnowledgeRefsClient(
  refs: RefRequest[],
  locale?: string,
): Promise<Map<string, ResolvedKnowledgeRefLike>> {
  const normLocale = normalizeLocale(locale)
  const out = new Map<string, ResolvedKnowledgeRefLike>()
  if (refs.length === 0) return out

  const uniqueMissing: RefRequest[] = []
  const waitPromises: Array<{
    key: string
    ref: RefRequest
    promise: Promise<ResolvedKnowledgeRefLike | null>
  }> = []
  const seen = new Set<string>()

  for (const ref of refs) {
    const id = ref.targetId.toLowerCase()
    const entityKey = `${ref.targetType}:${id}`
    if (seen.has(entityKey)) continue
    seen.add(entityKey)

    const fullKey = cacheKey(normLocale, ref.targetType, id)
    const cached = resolvedCache.get(fullKey)
    if (cached) {
      out.set(entityKey, cached)
      continue
    }

    const inflight = inflightRequests.get(fullKey)
    if (inflight) {
      waitPromises.push({
        key: entityKey,
        ref: { targetType: ref.targetType, targetId: id },
        promise: inflight,
      })
      continue
    }

    uniqueMissing.push({ targetType: ref.targetType, targetId: id })
  }

  if (uniqueMissing.length > 0 && typeof fetch === "function") {
    const batchPromise = fetch("/api/knowledge/resolve.json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        refs: uniqueMissing,
        locale: locale?.trim() || undefined,
      }),
    })
      .then(async (res) => {
        if (!res.ok) return {} as Record<string, ResolvedKnowledgeRefLike>
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean
          refs?: Record<string, ResolvedKnowledgeRefLike>
        } | null
        return data?.ok && data.refs ? data.refs : {}
      })
      .catch(() => ({}) as Record<string, ResolvedKnowledgeRefLike>)

    for (const ref of uniqueMissing) {
      const entityKey = `${ref.targetType}:${ref.targetId}`
      const fullKey = cacheKey(normLocale, ref.targetType, ref.targetId)
      const itemPromise = batchPromise
        .then((map) => {
          const found = map[entityKey]
          if (found) {
            resolvedCache.set(fullKey, found)
            return found
          }
          return null
        })
        .finally(() => {
          inflightRequests.delete(fullKey)
        })
      inflightRequests.set(fullKey, itemPromise)
      waitPromises.push({ key: entityKey, ref, promise: itemPromise })
    }
  }

  if (waitPromises.length > 0) {
    const results = await Promise.all(waitPromises.map((w) => w.promise))
    for (let i = 0; i < waitPromises.length; i++) {
      const item = waitPromises[i]
      if (!item) continue
      const resolved = results[i]
      out.set(item.key, resolved ?? fallbackRef(item.ref.targetType, item.ref.targetId))
    }
  }

  return out
}

// Microtask batching queue for synchronous renderers (e.g. NotesApp)
const pendingBatchByLocale = new Map<
  string,
  {
    rawLocale?: string
    refs: Map<string, RefRequest>
    callbacks: Set<() => void>
    scheduled: boolean
  }
>()

/**
 * Queue a missing knowledge reference to be batch-fetched on the next microtask,
 * then invoke `onResolved` so the component can re-render with resolved chips.
 */
export function scheduleKnowledgeRefResolve(
  targetType: KnowledgeEntityType,
  targetId: string,
  locale: string | undefined,
  onResolved: () => void,
): void {
  if (typeof window === "undefined") return
  const normLocale = normalizeLocale(locale)
  const id = targetId.toLowerCase()
  const fullKey = cacheKey(normLocale, targetType, id)
  if (resolvedCache.has(fullKey)) return

  let bucket = pendingBatchByLocale.get(normLocale)
  if (!bucket) {
    bucket = {
      rawLocale: locale,
      refs: new Map(),
      callbacks: new Set(),
      scheduled: false,
    }
    pendingBatchByLocale.set(normLocale, bucket)
  }

  bucket.refs.set(`${targetType}:${id}`, { targetType, targetId: id })
  bucket.callbacks.add(onResolved)

  if (!bucket.scheduled) {
    bucket.scheduled = true
    queueMicrotask(() => {
      const current = pendingBatchByLocale.get(normLocale)
      if (!current) return
      pendingBatchByLocale.delete(normLocale)
      const batchRefs = Array.from(current.refs.values())
      const callbacks = Array.from(current.callbacks)
      if (batchRefs.length === 0) return
      void resolveKnowledgeRefsClient(batchRefs, current.rawLocale).then(() => {
        for (const cb of callbacks) cb()
      })
    })
  }
}
