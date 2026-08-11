<script lang="ts" module>
  export type MediaLibraryAsset = {
    id: string
    filename: string
    mime: string
    size: number
    cdnUrl: string
    thumbnailUrl?: string | null
  }
</script>

<script lang="ts">
  import { untrack } from "svelte"
  import { MEDIA_PICK_MESSAGE } from "../lib/media/picker"
  import { toast } from "../lib/toast"

  interface Props {
    assets?: MediaLibraryAsset[]
    pickMode?: boolean
  }

  let { assets: initialAssets = [], pickMode = false }: Props = $props()

  // Seed once from Astro props; uploads mutate this local list without a full reload.
  let assets = $state<MediaLibraryAsset[]>(untrack(() => [...initialAssets]))
  let uploading = $state(false)
  let uploadDone = $state(0)
  let uploadTotal = $state(0)
  let dragOver = $state(false)
  let dragDepth = 0

  const accept = "image/*,video/*,application/pdf"
  const isEmpty = $derived(assets.length === 0)
  const uploadLabel = $derived(
    uploading && uploadTotal > 0 ? `Uploading ${uploadDone}/${uploadTotal}…` : null,
  )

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

  function isAcceptedFile(file: File): boolean {
    const mime = file.type
    if (!mime) return true
    return mime.startsWith("image/") || mime.startsWith("video/") || mime === "application/pdf"
  }

  function filesFromList(list: FileList | File[] | null | undefined): File[] {
    if (!list) return []
    return [...list].filter((f) => f.size > 0 && isAcceptedFile(f))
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
          }
          assets = [next, ...assets.filter((a) => a.id !== next.id)]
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
    if (!confirm("Delete this file?")) return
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
      assets = assets.filter((a) => a.id !== asset.id)
      toast.success("Deleted.")
    } catch {
      toast.error("Delete failed.")
    }
  }

  function selectUrl(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    input.select()
  }

  function thumbIcon(mime: string): string {
    return mime.startsWith("video/") ? "🎥" : "📄"
  }
</script>

<div class="media-library">
  <div class="card row-actions media-library__upload" class:media-library__upload--busy={uploading}>
    <input type="file" {accept} multiple disabled={uploading} onchange={onFileSelected} />
    {#if uploadLabel}
      <span class="meta" aria-live="polite">{uploadLabel}</span>
    {/if}
    <span class="meta">Max 10 MB per file. Drop files onto the gallery below.</span>
  </div>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="media-library__dropzone"
    class:media-library__dropzone--active={dragOver}
    class:media-library__dropzone--empty={isEmpty}
    ondragenter={onDragEnter}
    ondragleave={onDragLeave}
    ondragover={onDragOver}
    ondrop={onDrop}
  >
    {#if isEmpty}
      <div class="media-placeholder">
        <div class="media-placeholder__icon">🖼️</div>
        <h2>No media yet</h2>
        <p class="meta">Drop files here or upload above.</p>
      </div>
    {:else}
      <div class="media-grid">
        {#each assets as asset (asset.id)}
          <div class="media-card">
            {#if asset.mime.startsWith("image/")}
              <img
                src={asset.thumbnailUrl || asset.cdnUrl}
                alt={asset.filename}
                class="media-card__thumb"
                loading="lazy"
              />
            {:else}
              <div class="media-card__thumb media-card__thumb--icon">{thumbIcon(asset.mime)}</div>
            {/if}
            <div class="media-card__body">
              <span class="media-card__name" title={asset.filename}>{asset.filename}</span>
              <span class="meta">{formatBytes(asset.size)}</span>
              {#if !pickMode}
                <input
                  type="text"
                  readonly
                  value={asset.cdnUrl}
                  class="media-card__url"
                  onclick={selectUrl}
                />
              {/if}
              <div class="row-actions">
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
        {/each}
      </div>
    {/if}
  </div>
</div>

<style>
  .media-library {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-lg);
  }

  .media-library__upload {
    margin-bottom: 0;
    align-items: center;
  }

  .media-library__upload--busy {
    opacity: 0.85;
  }

  .media-library__dropzone {
    border-radius: var(--radius-lg);
    border: 2px solid transparent;
    transition:
      border-color 0.15s ease,
      background-color 0.15s ease;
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
    font-size: 3rem;
    margin-bottom: var(--spacing-md);
  }

  .media-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: var(--spacing-md);
    padding: 2px;
  }

  .media-card {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    overflow: hidden;
    display: flex;
    flex-direction: column;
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
    gap: 4px;
  }

  .media-card__name {
    font-weight: 600;
    font-size: 0.85rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .media-card__url {
    font-size: 0.7rem;
    color: var(--color-secondary);
    margin: 4px 0;
  }
</style>
