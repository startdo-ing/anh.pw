<script lang="ts" module>
  export type MediaLibraryAsset = {
    id: string
    filename: string
    mime: string
    size: number
    cdnUrl: string
    thumbnailUrl?: string | null
    tagNames?: string[]
  }
</script>

<script lang="ts">
  import { onDestroy, untrack } from "svelte"
  import { SvelteSet } from "svelte/reactivity"
  import { MEDIA_PICK_MESSAGE } from "../lib/media/picker"
  import type { MediaTag } from "../lib/models/mediaTags"
  import type { MediaUsageMap, MediaUsageRef, MediaUsageRole } from "../lib/models/mediaUsage"
  import { toast } from "../lib/toast"
  import CopyButton from "./CopyButton.svelte"
  import DashIcon from "./dash/DashIcon.svelte"
  import VirtualWindow from "./VirtualWindow.svelte"

  type KindOption = "image" | "video" | "pdf"
  type UsageOption = "used" | "unused"

  const KIND_OPTIONS: KindOption[] = ["image", "video", "pdf"]
  const USAGE_OPTIONS: UsageOption[] = ["used", "unused"]

  interface Props {
    assets?: MediaLibraryAsset[]
    usage?: MediaUsageMap
    tags?: MediaTag[]
    nextCursor?: string | null
    pickMode?: boolean
  }

  let {
    assets: initialAssets = [],
    usage: initialUsage = {},
    tags: initialTags = [],
    nextCursor: initialNextCursor = null,
    pickMode = false,
  }: Props = $props()

  // Seed once from Astro props; uploads / filters mutate local state without a full reload.
  let assets = $state.raw<MediaLibraryAsset[]>(untrack(() => [...initialAssets]))
  let usageById = $state<MediaUsageMap>(untrack(() => ({ ...initialUsage })))
  let allTags = $state<MediaTag[]>(untrack(() => [...initialTags]))
  let nextCursorState = $state<string | null>(untrack(() => initialNextCursor))
  let q = $state("")
  let selectedKinds = new SvelteSet<KindOption>(KIND_OPTIONS)
  let selectedUsages = new SvelteSet<UsageOption>(USAGE_OPTIONS)
  let selectedTags = new SvelteSet<string>(untrack(() => initialTags.map((t) => t.slug)))
  let loading = $state(false)
  let loadingMore = $state(false)
  let uploading = $state(false)
  let uploadDone = $state(0)
  let uploadTotal = $state(0)
  let dragOver = $state(false)
  let dragDepth = 0
  let selectMode = $state(false)
  let selectedIds = new SvelteSet<string>()
  let bulkDeleting = $state(false)

  let searchTimer: ReturnType<typeof setTimeout> | null = null
  let fetchSeq = 0

  const accept = "image/*,video/*,application/pdf"
  const kindAll = $derived(KIND_OPTIONS.every((k) => selectedKinds.has(k)))
  const usageAll = $derived(USAGE_OPTIONS.every((u) => selectedUsages.has(u)))
  const tagAll = $derived(
    allTags.length === 0 || allTags.every((t) => selectedTags.has(t.slug)),
  )
  const filtersActive = $derived(q.trim() !== "" || !kindAll || !usageAll || !tagAll)
  const isEmpty = $derived(assets.length === 0)
  const hasMore = $derived(nextCursorState != null)
  const selectedCount = $derived(selectedIds.size)
  const showBulkBar = $derived(!pickMode && selectMode && selectedCount > 0)
  const uploadLabel = $derived(
    uploading && uploadTotal > 0 ? `Uploading ${uploadDone}/${uploadTotal}…` : null,
  )
  const uploadButtonLabel = $derived(uploading ? "Uploading…" : "Upload")

  onDestroy(() => {
    if (searchTimer) clearTimeout(searchTimer)
  })

  function openFilePicker(event: Event) {
    const root = (event.currentTarget as HTMLElement).closest(".media-library")
    root?.querySelector<HTMLInputElement>(".media-library__file-input")?.click()
  }

  function setAssets(next: MediaLibraryAsset[]) {
    assets = next
    if (next.length === 0) {
      selectMode = false
      selectedIds.clear()
    }
  }

  function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`
    const units = ["KB", "MB", "GB"]
    let value = bytes
    let i = -1
    do {
      value /= 1024
      i++
    } while (value >= 1024 && i < units.length - 1)
    return `${value.toFixed(1)} ${units[i]}`
  }

  function slugifyTag(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-]/g, "")
  }

  function roleLabel(role: MediaUsageRole): string {
    if (role === "cover") return "Cover"
    if (role === "gallery") return "Gallery"
    if (role === "person_avatar") return "Avatar"
    if (role === "person_asset") return "Contact asset"
    return "In body"
  }

  function usageLabel(ref: MediaUsageRef): string {
    return `${roleLabel(ref.role)} · ${ref.title}`
  }

  function refsFor(assetId: string): MediaUsageRef[] {
    return usageById[assetId] ?? []
  }

  function isAcceptedFile(file: File): boolean {
    const mime = file.type
    if (!mime) return true
    return mime.startsWith("image/") || mime.startsWith("video/") || mime === "application/pdf"
  }

  function filesFromList(list: FileList | File[] | null | undefined): File[] {
    if (!list) return []
    return [...list].filter((f) => f.size > 0 && isAcceptedFile(f))
  }

  function matchesCurrentFilters(asset: MediaLibraryAsset): boolean {
    if (!kindAll) {
      const ok =
        (selectedKinds.has("image") && asset.mime.startsWith("image/")) ||
        (selectedKinds.has("video") && asset.mime.startsWith("video/")) ||
        (selectedKinds.has("pdf") && asset.mime === "application/pdf")
      if (!ok) return false
    }
    // New uploads are unused; exclude when the unused option is off.
    if (!usageAll && !selectedUsages.has("unused")) return false
    const needle = q.trim().toLowerCase()
    if (needle && !asset.filename.toLowerCase().includes(needle)) return false
    if (!tagAll && selectedTags.size > 0) {
      const names = asset.tagNames ?? []
      if (!names.some((name) => selectedTags.has(slugifyTag(name)))) return false
    }
    return true
  }

  function mergeUsage(incoming: MediaUsageMap | undefined) {
    if (!incoming) return
    usageById = { ...usageById, ...incoming }
  }

  function applyTagsFromResponse(data: { tags?: unknown }) {
    if (!Array.isArray(data.tags)) return
    const wasAll = allTags.length === 0 || allTags.every((t) => selectedTags.has(t.slug))
    const nextTags = data.tags.filter(
      (t): t is MediaTag =>
        !!t &&
        typeof t === "object" &&
        typeof (t as MediaTag).id === "string" &&
        typeof (t as MediaTag).name === "string" &&
        typeof (t as MediaTag).slug === "string",
    )
    allTags = nextTags
    if (wasAll) {
      selectedTags.clear()
      for (const t of nextTags) selectedTags.add(t.slug)
    } else {
      const valid = new Set(nextTags.map((t) => t.slug))
      for (const slug of [...selectedTags]) {
        if (!valid.has(slug)) selectedTags.delete(slug)
      }
      if (selectedTags.size === 0) {
        for (const t of nextTags) selectedTags.add(t.slug)
      }
    }
  }

  function listParams(opts: { cursor?: string } = {}): URLSearchParams {
    const params = new URLSearchParams()
    const query = q.trim()
    if (query) params.set("q", query)
    params.set("kind", kindAll ? "all" : [...selectedKinds].join(","))
    params.set(
      "usage",
      usageAll ? "all" : selectedUsages.has("used") ? "used" : "unused",
    )
    if (!tagAll && selectedTags.size > 0) {
      params.set("tag", [...selectedTags].join(","))
    }
    if (opts.cursor) params.set("cursor", opts.cursor)
    return params
  }

  async function fetchList(opts: { append?: boolean } = {}) {
    const append = opts.append === true
    if (append) {
      if (loadingMore || !nextCursorState) return
      loadingMore = true
    } else {
      const seq = ++fetchSeq
      loading = true
      try {
        const res = await fetch(`/api/dash/media/list.json?${listParams()}`)
        const data = await res.json()
        if (seq !== fetchSeq) return
        if (!data.ok) {
          toast.error(typeof data.error === "string" ? data.error : "Failed to load media.")
          return
        }
        setAssets((data.assets as MediaLibraryAsset[]) ?? [])
        usageById = (data.usage as MediaUsageMap) ?? {}
        nextCursorState = (data.nextCursor as string | null) ?? null
        applyTagsFromResponse(data)
        pruneSelectionToLoaded()
      } catch {
        if (seq === fetchSeq) toast.error("Failed to load media.")
      } finally {
        if (seq === fetchSeq) loading = false
      }
      return
    }

    try {
      const res = await fetch(`/api/dash/media/list.json?${listParams({ cursor: nextCursorState! })}`)
      const data = await res.json()
      if (!data.ok) {
        toast.error(typeof data.error === "string" ? data.error : "Failed to load media.")
        return
      }
      const page = (data.assets as MediaLibraryAsset[]) ?? []
      const seen = new Set(assets.map((a) => a.id))
      assets = [...assets, ...page.filter((a) => !seen.has(a.id))]
      mergeUsage(data.usage as MediaUsageMap | undefined)
      nextCursorState = (data.nextCursor as string | null) ?? null
      applyTagsFromResponse(data)
    } catch {
      toast.error("Failed to load media.")
    } finally {
      loadingMore = false
    }
  }

  function selectAllKinds() {
    if (KIND_OPTIONS.every((k) => selectedKinds.has(k))) return
    for (const k of KIND_OPTIONS) selectedKinds.add(k)
    void fetchList()
  }

  function toggleKind(next: KindOption) {
    if (selectedKinds.has(next)) {
      selectedKinds.delete(next)
      if (selectedKinds.size === 0) {
        for (const k of KIND_OPTIONS) selectedKinds.add(k)
      }
    } else {
      selectedKinds.add(next)
    }
    void fetchList()
  }

  function selectAllUsages() {
    if (USAGE_OPTIONS.every((u) => selectedUsages.has(u))) return
    for (const u of USAGE_OPTIONS) selectedUsages.add(u)
    void fetchList()
  }

  function toggleUsageFilter(next: UsageOption) {
    if (selectedUsages.has(next)) {
      selectedUsages.delete(next)
      if (selectedUsages.size === 0) {
        for (const u of USAGE_OPTIONS) selectedUsages.add(u)
      }
    } else {
      selectedUsages.add(next)
    }
    void fetchList()
  }

  function selectAllTags() {
    if (allTags.length === 0 || allTags.every((t) => selectedTags.has(t.slug))) return
    selectedTags.clear()
    for (const t of allTags) selectedTags.add(t.slug)
    void fetchList()
  }

  function toggleTagFilter(slug: string) {
    if (selectedTags.has(slug)) {
      selectedTags.delete(slug)
      if (selectedTags.size === 0) {
        for (const t of allTags) selectedTags.add(t.slug)
      }
    } else {
      selectedTags.add(slug)
    }
    void fetchList()
  }

  function filterByTagName(name: string) {
    const slug = slugifyTag(name)
    if (!slug) return
    selectedTags.clear()
    selectedTags.add(slug)
    void fetchList()
  }

  function ensureTagInList(name: string) {
    const slug = slugifyTag(name)
    if (!slug) return
    if (allTags.some((t) => t.slug === slug)) return
    const wasAll = allTags.length === 0 || allTags.every((t) => selectedTags.has(t.slug))
    const trimmed = name.trim()
    allTags = [...allTags, { id: `local-${slug}`, name: trimmed, slug }].sort((a, b) =>
      a.name.localeCompare(b.name),
    )
    if (wasAll) selectedTags.add(slug)
  }

  function patchAssetTagNames(assetId: string, tagNames: string[]) {
    assets = assets.map((a) => (a.id === assetId ? { ...a, tagNames } : a))
  }

  async function addTagToAsset(asset: MediaLibraryAsset) {
    const raw = prompt("Add tag")
    if (raw == null) return
    const tag = raw.trim()
    if (!tag) return
    try {
      const res = await fetch(`/api/dash/media/${asset.id}/tags.json`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", tag }),
      })
      const data = await res.json()
      if (!data.ok || !Array.isArray(data.tagNames)) {
        toast.error(typeof data.error === "string" ? data.error : "Failed to add tag.")
        return
      }
      patchAssetTagNames(asset.id, data.tagNames as string[])
      ensureTagInList(tag)
      for (const name of data.tagNames as string[]) ensureTagInList(name)
    } catch {
      toast.error("Failed to add tag.")
    }
  }

  async function removeTagFromAsset(asset: MediaLibraryAsset, tagName: string, event: Event) {
    event.stopPropagation()
    event.preventDefault()
    try {
      const res = await fetch(`/api/dash/media/${asset.id}/tags.json`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "remove", tag: tagName }),
      })
      const data = await res.json()
      if (!data.ok || !Array.isArray(data.tagNames)) {
        toast.error(typeof data.error === "string" ? data.error : "Failed to remove tag.")
        return
      }
      patchAssetTagNames(asset.id, data.tagNames as string[])
      if (
        !tagAll &&
        selectedTags.has(slugifyTag(tagName)) &&
        !(data.tagNames as string[]).some((n) => selectedTags.has(slugifyTag(n)))
      ) {
        // Asset no longer matches active tag filter — drop it from the visible list.
        setAssets(assets.filter((a) => a.id !== asset.id))
        selectedIds.delete(asset.id)
      }
    } catch {
      toast.error("Failed to remove tag.")
    }
  }

  function onSearchInput(event: Event) {
    const value = (event.currentTarget as HTMLInputElement).value
    q = value
    if (searchTimer) clearTimeout(searchTimer)
    searchTimer = setTimeout(() => {
      searchTimer = null
      void fetchList()
    }, 200)
  }

  async function uploadFiles(files: File[]) {
    if (files.length === 0 || uploading) return

    uploading = true
    uploadDone = 0
    uploadTotal = files.length
    let successCount = 0
    let lastName = ""

    for (const file of files) {
      try {
        const fd = new FormData()
        fd.append("file", file)
        const res = await fetch("/api/dash/media/upload.json", { method: "POST", body: fd })
        const data = await res.json()
        if (!data.ok || !data.id || !data.url) {
          toast.error(typeof data.error === "string" ? data.error : `Failed: ${file.name}`)
        } else {
          const next: MediaLibraryAsset = {
            id: data.id as string,
            filename: (data.filename as string) || file.name,
            mime: (data.mime as string) || file.type || "application/octet-stream",
            size: typeof data.size === "number" ? data.size : file.size,
            cdnUrl: data.url as string,
            thumbnailUrl: (data.thumbnailUrl as string | null) ?? null,
            tagNames: [],
          }
          if (matchesCurrentFilters(next)) {
            assets = [next, ...assets.filter((a) => a.id !== next.id)]
          }
          successCount++
          lastName = next.filename
        }
      } catch {
        toast.error(`Failed: ${file.name}`)
      }
      uploadDone++
    }

    uploading = false
    if (successCount === 1) toast.success(`Uploaded "${lastName}".`)
    else if (successCount > 1) toast.success(`Uploaded ${successCount} files.`)
  }

  function onFileSelected(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const files = filesFromList(input.files)
    input.value = ""
    void uploadFiles(files)
  }

  function onDragEnter(event: DragEvent) {
    event.preventDefault()
    dragDepth++
    dragOver = true
  }

  function onDragLeave(event: DragEvent) {
    event.preventDefault()
    dragDepth = Math.max(0, dragDepth - 1)
    if (dragDepth === 0) dragOver = false
  }

  function onDragOver(event: DragEvent) {
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy"
  }

  function onDrop(event: DragEvent) {
    event.preventDefault()
    dragDepth = 0
    dragOver = false
    const files = filesFromList(event.dataTransfer?.files)
    void uploadFiles(files)
  }

  async function insertAsset(asset: MediaLibraryAsset) {
    const payload = {
      type: MEDIA_PICK_MESSAGE,
      id: asset.id,
      url: asset.cdnUrl,
      filename: asset.filename,
      mime: asset.mime,
      thumbnailUrl: asset.thumbnailUrl ?? null,
    }
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(payload, window.location.origin)
      window.close()
      return
    }
    const md = asset.mime.startsWith("image/")
      ? `![${asset.filename}](${asset.cdnUrl})`
      : `[${asset.filename}](${asset.cdnUrl})`
    try {
      await navigator.clipboard.writeText(md)
      toast.success("Copied markdown to clipboard.")
    } catch {
      toast.error("Copy failed.")
    }
  }

  async function deleteAsset(asset: MediaLibraryAsset) {
    const refs = refsFor(asset.id)
    let message = `Delete "${asset.filename}"?`
    if (refs.length > 0) {
      message += `\n\nUsed in:\n${refs.map((r) => `- ${usageLabel(r)}`).join("\n")}`
    }
    if (!confirm(message)) return
    try {
      const res = await fetch(`/api/dash/media/${asset.id}/delete`, {
        method: "POST",
        redirect: "manual",
      })
      // API responds with 302 to /dash/media; opaques (0) also count as success.
      if (res.status !== 302 && res.status !== 0 && !res.ok) {
        toast.error("Delete failed.")
        return
      }
      setAssets(assets.filter((a) => a.id !== asset.id))
      const nextUsage = { ...usageById }
      delete nextUsage[asset.id]
      usageById = nextUsage
      if (selectedIds.has(asset.id)) {
        selectedIds.delete(asset.id)
      }
      toast.success("Deleted.")
    } catch {
      toast.error("Delete failed.")
    }
  }

  function thumbIcon(mime: string): "video" | "pages" {
    return mime.startsWith("video/") ? "video" : "pages"
  }

  function pruneSelectionToLoaded() {
    if (selectedIds.size === 0) return
    const loaded = new Set(assets.map((a) => a.id))
    for (const id of [...selectedIds]) {
      if (!loaded.has(id)) selectedIds.delete(id)
    }
  }

  function setSelectMode(next: boolean) {
    selectMode = next
    if (!next) selectedIds.clear()
  }

  function toggleSelected(id: string) {
    if (selectedIds.has(id)) selectedIds.delete(id)
    else selectedIds.add(id)
  }

  function selectAllLoaded() {
    selectedIds.clear()
    for (const asset of assets) selectedIds.add(asset.id)
  }

  function selectUnused() {
    selectedIds.clear()
    for (const asset of assets) {
      if (refsFor(asset.id).length === 0) selectedIds.add(asset.id)
    }
  }

  function clearSelection() {
    selectedIds.clear()
  }

  async function bulkDeleteSelected() {
    const ids = [...selectedIds]
    if (ids.length === 0 || bulkDeleting) return

    const inUseCount = ids.filter((id) => refsFor(id).length > 0).length
    let message = `Delete ${ids.length} file${ids.length === 1 ? "" : "s"}?`
    if (inUseCount > 0) {
      message += `\n\n${inUseCount} of them ${inUseCount === 1 ? "is" : "are"} currently in use.`
    }
    if (!confirm(message)) return

    bulkDeleting = true
    try {
      const res = await fetch("/api/dash/media/bulk-delete.json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      })
      const data = await res.json()
      const failed = new Set<string>(Array.isArray(data.failed) ? data.failed : [])
      const removed = ids.filter((id) => !failed.has(id))
      const removedSet = new Set(removed)

      if (removed.length > 0) {
        setAssets(assets.filter((a) => !removedSet.has(a.id)))
        const nextUsage = { ...usageById }
        for (const id of removed) delete nextUsage[id]
        usageById = nextUsage
        for (const id of removed) selectedIds.delete(id)
      }

      const deletedCount = typeof data.deleted === "number" ? data.deleted : removed.length
      if (deletedCount > 0 && failed.size === 0) {
        toast.success(`Deleted ${deletedCount}.`)
      } else if (deletedCount > 0) {
        toast.success(`Deleted ${deletedCount}. ${failed.size} failed.`)
      } else {
        toast.error(typeof data.error === "string" ? data.error : "Delete failed.")
      }
    } catch {
      toast.error("Delete failed.")
    } finally {
      bulkDeleting = false
    }
  }
</script>

<div class="media-library">
  <input
    type="file"
    class="media-library__file-input"
    {accept}
    multiple
    disabled={uploading}
    onchange={onFileSelected}
    tabindex="-1"
    aria-hidden="true"
  />

  <div class="media-library__toolbar">
    <input
      type="search"
      class="media-library__search"
      placeholder="Search by filename…"
      value={q}
      oninput={onSearchInput}
      aria-label="Search media by filename"
    />
    <div class="media-library__filters">
      <div class="button-group" role="group" aria-label="Media type">
        <button
          type="button"
          aria-pressed={kindAll ? "true" : "false"}
          data-active={kindAll ? "true" : undefined}
          onclick={selectAllKinds}
        >
          All
        </button>
        <button
          type="button"
          aria-pressed={selectedKinds.has("image") ? "true" : "false"}
          data-active={selectedKinds.has("image") ? "true" : undefined}
          onclick={() => toggleKind("image")}
        >
          <DashIcon name="media" size={14} />
          Images
        </button>
        <button
          type="button"
          aria-pressed={selectedKinds.has("video") ? "true" : "false"}
          data-active={selectedKinds.has("video") ? "true" : undefined}
          onclick={() => toggleKind("video")}
        >
          <DashIcon name="video" size={14} />
          Videos
        </button>
        <button
          type="button"
          aria-pressed={selectedKinds.has("pdf") ? "true" : "false"}
          data-active={selectedKinds.has("pdf") ? "true" : undefined}
          onclick={() => toggleKind("pdf")}
        >
          <DashIcon name="pages" size={14} />
          PDFs
        </button>
      </div>
      <div class="button-group" role="group" aria-label="Usage">
        <button
          type="button"
          aria-pressed={usageAll ? "true" : "false"}
          data-active={usageAll ? "true" : undefined}
          onclick={selectAllUsages}
        >
          All
        </button>
        <button
          type="button"
          aria-pressed={selectedUsages.has("used") ? "true" : "false"}
          data-active={selectedUsages.has("used") ? "true" : undefined}
          onclick={() => toggleUsageFilter("used")}
        >
          In use
        </button>
        <button
          type="button"
          aria-pressed={selectedUsages.has("unused") ? "true" : "false"}
          data-active={selectedUsages.has("unused") ? "true" : undefined}
          onclick={() => toggleUsageFilter("unused")}
        >
          Unused
        </button>
      </div>
      <div class="button-group media-library__tag-group" role="group" aria-label="Tags">
        <button
          type="button"
          aria-pressed={tagAll ? "true" : "false"}
          data-active={tagAll ? "true" : undefined}
          onclick={selectAllTags}
        >
          All tags
        </button>
        {#each allTags as tag (tag.id)}
          <button
            type="button"
            aria-pressed={selectedTags.has(tag.slug) ? "true" : "false"}
            data-active={selectedTags.has(tag.slug) ? "true" : undefined}
            onclick={() => toggleTagFilter(tag.slug)}
          >
            {tag.name}
          </button>
        {/each}
      </div>
      {#if loading}
        <span class="meta" aria-live="polite">Loading…</span>
      {/if}
      {#if !isEmpty}
        <div class="row-actions media-library__toolbar-actions">
          {#if !pickMode}
            <button
              type="button"
              data-variant="secondary"
              data-size="sm"
              data-active={selectMode ? "true" : undefined}
              onclick={() => setSelectMode(!selectMode)}
            >
              {selectMode ? "Cancel" : "Select"}
            </button>
          {/if}
          <button type="button" data-size="sm" disabled={uploading} onclick={openFilePicker}>
            {uploadButtonLabel}
          </button>
          {#if uploadLabel}
            <span class="meta" aria-live="polite">{uploadLabel}</span>
          {/if}
        </div>
      {/if}
    </div>
  </div>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="media-library__dropzone"
    class:media-library__dropzone--active={dragOver}
    class:media-library__dropzone--empty={isEmpty}
    class:media-library__dropzone--loading={loading}
    ondragenter={onDragEnter}
    ondragleave={onDragLeave}
    ondragover={onDragOver}
    ondrop={onDrop}
  >
    {#if loading && isEmpty}
      <div class="media-placeholder">
        <p class="meta" aria-live="polite">Loading…</p>
      </div>
    {:else if isEmpty}
      <div class="media-placeholder">
        {#if filtersActive}
          <h2>No matches.</h2>
          <p class="meta">Try clearing search or filters.</p>
        {:else}
          <div class="media-placeholder__icon"><DashIcon name="media" size={28} stroke={1.5} /></div>
          <h2>No media yet</h2>
          <p class="meta">Drop files here or upload below.</p>
        {/if}
        <div class="media-placeholder__upload" class:media-placeholder__upload--busy={uploading}>
          <button type="button" disabled={uploading} onclick={openFilePicker}>
            {uploadButtonLabel}
          </button>
          {#if uploadLabel}
            <span class="meta" aria-live="polite">{uploadLabel}</span>
          {/if}
          <span class="meta">Max 10 MB per file</span>
        </div>
      </div>
    {:else}
      <VirtualWindow
        items={assets}
        getKey={(asset) => asset.id}
        layout="grid"
        minColumnWidth={200}
        estimateSize={260}
        gap={16}
        class="media-grid"
      >
        {#snippet item(asset)}
          {@const refs = refsFor(asset.id)}
          <div class="media-card" class:media-card--select={selectMode}>
            <!-- Thumb click is mouse-only; checkbox handles keyboard selection. -->
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
            <div
              class="media-card__thumb-wrap"
              class:media-card__thumb-wrap--selectable={selectMode}
              onclick={selectMode ? () => toggleSelected(asset.id) : undefined}
            >
              {#if selectMode}
                <!-- stopPropagation so checkbox click doesn't double-toggle via the wrap -->
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
                <label class="media-card__check" onclick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={selectedIds.has(asset.id)}
                    onchange={() => toggleSelected(asset.id)}
                    aria-label={`Select ${asset.filename}`}
                  />
                </label>
              {/if}
              {#if asset.mime.startsWith("image/")}
                <img
                  src={asset.thumbnailUrl || asset.cdnUrl}
                  alt={asset.filename}
                  class="media-card__thumb"
                  loading="lazy"
                />
              {:else}
                <div class="media-card__thumb media-card__thumb--icon"><DashIcon name={thumbIcon(asset.mime)} size={32} stroke={1.5} /></div>
              {/if}
            </div>
            <div class="media-card__body">
              <div class="media-card__title-row">
                <span class="media-card__name" title={asset.filename}>{asset.filename}</span>
                <span class="meta media-card__size">{formatBytes(asset.size)}</span>
              </div>
              {#if !pickMode}
                <div class="media-card__url-row">
                  <span class="media-card__url" title={asset.cdnUrl}>{asset.cdnUrl}</span>
                  <CopyButton value={asset.cdnUrl} />
                </div>
              {/if}
              {#if refs.length === 0}
                <span class="meta media-card__usage">Unused</span>
              {:else}
                <div class="media-card__usage-row">
                  <a
                    class="meta media-card__usage"
                    href={`/dash/posts/${refs[0].contentId}/edit`}
                    title={usageLabel(refs[0])}
                  >
                    {usageLabel(refs[0])}
                  </a>
                  {#if refs.length > 1}
                    <span class="meta media-card__usage-more" title={refs.map(usageLabel).join("\n")}>
                      +{refs.length - 1}
                    </span>
                  {/if}
                </div>
              {/if}
              <div class="media-card__tags">
                {#each asset.tagNames ?? [] as tagName (tagName)}
                  <span class="media-card__tag">
                    <button
                      type="button"
                      class="tag media-card__tag-name"
                      data-active={!tagAll && selectedTags.has(slugifyTag(tagName)) ? "true" : undefined}
                      onclick={() => filterByTagName(tagName)}
                    >
                      {tagName}
                    </button>
                    {#if !pickMode}
                      <button
                        type="button"
                        class="media-card__tag-remove"
                        aria-label={`Remove tag ${tagName}`}
                        onclick={(event) => removeTagFromAsset(asset, tagName, event)}
                      >
                        ×
                      </button>
                    {/if}
                  </span>
                {/each}
                {#if !pickMode}
                  <button
                    type="button"
                    class="tag media-card__tag-add"
                    onclick={() => addTagToAsset(asset)}
                    title="Add tag"
                  >
                    +
                  </button>
                {/if}
              </div>
              <div class="row-actions media-card__actions">
                {#if pickMode}
                  <button
                    type="button"
                    data-variant="secondary"
                    data-size="sm"
                    onclick={() => insertAsset(asset)}
                  >
                    Insert
                  </button>
                {:else}
                  <a
                    href={asset.cdnUrl}
                    target="_blank"
                    rel="noopener"
                    class="btn"
                    data-variant="ghost"
                    data-size="sm"
                  >
                    View
                  </a>
                  <button
                    type="button"
                    data-variant="danger"
                    data-size="sm"
                    onclick={() => deleteAsset(asset)}
                  >
                    Delete
                  </button>
                {/if}
              </div>
            </div>
          </div>
        {/snippet}
      </VirtualWindow>
      {#if hasMore}
        <div class="media-library__more">
          <button
            type="button"
            data-variant="secondary"
            disabled={loadingMore}
            onclick={() => fetchList({ append: true })}
          >
            {loadingMore ? "Loading…" : "Load more"}
          </button>
        </div>
      {/if}
    {/if}
  </div>

  {#if showBulkBar}
    <div class="media-library__bulk" role="toolbar" aria-label="Bulk selection actions">
      <span class="meta">{selectedCount} selected</span>
      <div class="row-actions media-library__bulk-actions">
        <button type="button" data-variant="ghost" data-size="sm" onclick={selectAllLoaded}>
          Select all loaded
        </button>
        <button type="button" data-variant="ghost" data-size="sm" onclick={selectUnused}>
          Select unused
        </button>
        <button type="button" data-variant="ghost" data-size="sm" onclick={clearSelection}>Clear</button>
        <button
          type="button"
          data-variant="danger"
          data-size="sm"
          disabled={bulkDeleting}
          onclick={bulkDeleteSelected}
        >
          {bulkDeleting ? "Deleting…" : "Delete"}
        </button>
      </div>
    </div>
  {/if}
</div>

<style>
  .media-library {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--spacing-lg);
  }

  .media-library__file-input {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .media-library__toolbar {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-md);
  }

  .media-library__filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--spacing-sm);
  }

  .media-library__tag-group {
    flex: 0 1 auto;
    min-width: 0;
    max-width: min(100%, 28rem);
    flex-wrap: nowrap;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: thin;
  }

  .media-library__search {
    width: 100%;
    max-width: 320px;
  }

  .media-library__toolbar-actions {
    margin-left: auto;
  }

  .media-library__bulk {
    position: sticky;
    bottom: var(--spacing-md);
    z-index: 5;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-sm);
    padding: var(--spacing-sm) var(--spacing-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
  }

  .media-library__bulk-actions {
    flex-wrap: wrap;
  }

  .media-library__dropzone {
    border-radius: var(--radius-lg);
    border: 2px solid transparent;
    transition:
      border-color 0.15s ease,
      background-color 0.15s ease,
      opacity 0.15s ease;
  }

  .media-library__dropzone--loading {
    opacity: 0.65;
  }

  .media-library__dropzone--active {
    border-color: var(--color-tertiary, #c4a574);
    background: color-mix(in srgb, var(--color-tertiary, #c4a574) 8%, transparent);
  }

  .media-library__dropzone--empty {
    border-style: dashed;
    border-color: var(--color-border);
  }

  .media-library__dropzone--empty.media-library__dropzone--active {
    border-color: var(--color-tertiary, #c4a574);
  }

  .media-placeholder {
    text-align: center;
    padding: var(--spacing-xl);
  }

  .media-placeholder__icon {
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    margin: 0 auto var(--spacing-md);
    border-radius: 50%;
    background: color-mix(in oklab, var(--color-secondary) 8%, transparent);
    color: var(--color-secondary);
  }

  .media-placeholder__upload {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--spacing-sm);
    margin-top: var(--spacing-md);
  }

  .media-placeholder__upload--busy {
    opacity: 0.85;
  }

  :global(.media-grid) {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: var(--spacing-md);
    padding: 2px;
  }

  .media-library__more {
    display: flex;
    justify-content: center;
    padding: var(--spacing-md) 0;
  }

  .media-card {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .media-card--select {
    position: relative;
  }

  .media-card__thumb-wrap {
    position: relative;
  }

  .media-card__thumb-wrap--selectable {
    cursor: pointer;
  }

  .media-card__check {
    position: absolute;
    top: var(--spacing-sm);
    left: var(--spacing-sm);
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 4px;
    border-radius: var(--radius-sm, 4px);
    background: color-mix(in srgb, var(--color-surface) 88%, transparent);
    cursor: pointer;
  }

  .media-card__check input {
    width: 1rem;
    height: 1rem;
    margin: 0;
    cursor: pointer;
  }

  .media-card__thumb {
    width: 100%;
    height: 140px;
    object-fit: cover;
    background: var(--color-neutral);
  }

  .media-card__thumb--icon {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 2.5rem;
  }

  .media-card__body {
    padding: var(--spacing-sm) var(--spacing-md);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .media-card__title-row {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
  }

  .media-card__name {
    flex: 1;
    min-width: 0;
    font-weight: 600;
    font-size: 0.85rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .media-card__size {
    flex-shrink: 0;
  }

  .media-card__actions {
    justify-content: space-between;
    margin-top: var(--spacing-sm);
  }

  .media-card__url-row {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .media-card__url {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.7rem;
    color: var(--color-secondary);
  }

  .media-card__usage-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .media-card__usage {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-decoration: none;
    color: var(--color-secondary);
  }

  .media-card__usage-row .media-card__usage {
    flex: 1;
  }

  a.media-card__usage:hover {
    color: var(--color-primary);
  }

  .media-card__usage-more {
    flex-shrink: 0;
  }

  .media-card__tags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    min-width: 0;
    margin-top: var(--spacing-sm);
  }

  .media-card__tag {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    min-width: 0;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--color-secondary) 8%, var(--color-surface));
  }

  .media-card__tag-name {
    max-width: 9rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    background: transparent;
  }

  .media-card__tag-remove {
    flex-shrink: 0;
    border: none;
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
    padding: 0 5px 0 0;
    font-size: 0.85rem;
    line-height: 1;
    opacity: 1;
    transform: none;
  }

  .media-card__tag-remove:hover {
    color: var(--color-primary);
    opacity: 1;
    transform: none;
  }

  .media-card__tag-add {
    min-width: 1.5rem;
    padding-inline: 6px;
    text-align: center;
  }
</style>
