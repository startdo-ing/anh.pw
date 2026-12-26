<script lang="ts" module>
  export type GalleryItem = {
    id: string
    filename: string
    cdnUrl: string
    thumbnailUrl?: string | null
    previewUrl?: string
    width?: number | null
    height?: number | null
  }
</script>

<script lang="ts">
  import DashIcon from "./dash/DashIcon.svelte"
  import {
    armMediaPicker,
    disarmMediaPicker,
    hasMediaPickId,
    isMediaPickPayload,
    isMediaPickerArmed,
  } from "../lib/media/picker"

  interface Props {
    items?: GalleryItem[]
    name?: string
    /** Parent can force the empty-state validation hint (e.g. after submit). */
    forceEmptyHint?: boolean
  }

  let {
    items = $bindable<GalleryItem[]>([]),
    name = "media_ids",
    forceEmptyHint = false,
  }: Props = $props()

  const PICKER_ID = "gallery"

  let uploading = $state(false)
  let uploadDone = $state(0)
  let uploadTotal = $state(0)
  let uploadError = $state<string | null>(null)
  let showEmptyHint = $state(false)
  let dragOver = $state(false)
  let dragDepth = 0

  const isEmpty = $derived(items.length === 0)
  const hintEmpty = $derived(forceEmptyHint || showEmptyHint)
  const uploadButtonLabel = $derived(
    uploading && uploadTotal > 0 ? `Uploading ${uploadDone}/${uploadTotal}…` : "Upload image",
  )

  function thumbSrc(item: GalleryItem): string {
    return item.previewUrl || item.thumbnailUrl || item.cdnUrl
  }

  function openLibraryPicker() {
    armMediaPicker(PICKER_ID)
    const w = 880
    const h = 720
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) / 2))
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) / 2))
    window.open(
      "/dash/media?mode=pick",
      "anh-pw-media-picker",
      `popup=yes,width=${w},height=${h},left=${left},top=${top}`,
    )
  }

  function onMediaPickMessage(event: MessageEvent) {
    if (!isMediaPickerArmed(PICKER_ID)) return
    if (event.origin !== window.location.origin) return
    if (!isMediaPickPayload(event.data) || !hasMediaPickId(event.data)) return
    const pick = event.data
    if (!pick.mime.startsWith("image/")) return
    if (items.some((item) => item.id === pick.id)) {
      queueMicrotask(() => disarmMediaPicker(PICKER_ID))
      return
    }

    items = [
      ...items,
      {
        id: pick.id,
        filename: pick.filename,
        cdnUrl: pick.url,
        thumbnailUrl: pick.thumbnailUrl ?? null,
        previewUrl: pick.thumbnailUrl || pick.url,
      },
    ]
    showEmptyHint = false
    uploadError = null
    // Disarm after other window message listeners (e.g. MarkdownEditor) have run.
    queueMicrotask(() => disarmMediaPicker(PICKER_ID))
  }

  function removeAt(index: number) {
    items = items.filter((_, i) => i !== index)
  }

  function move(index: number, delta: number) {
    const next = index + delta
    if (next < 0 || next >= items.length) return
    const copy = [...items]
    const [row] = copy.splice(index, 1)
    if (!row) return
    copy.splice(next, 0, row)
    items = copy
  }

  function imageFilesFromList(list: FileList | File[] | null | undefined): File[] {
    if (!list) return []
    return [...list].filter((f) => f.size > 0 && (f.type.startsWith("image/") || !f.type))
  }

  async function uploadFiles(files: File[]) {
    if (files.length === 0 || uploading) return

    uploading = true
    uploadDone = 0
    uploadTotal = files.length
    uploadError = null
    let lastError: string | null = null

    for (const file of files) {
      try {
        const fd = new FormData()
        fd.append("file", file)
        const res = await fetch("/api/dash/media/upload.json", { method: "POST", body: fd })
        const data = await res.json()
        if (!data.ok || !data.id || !data.url) {
          lastError = typeof data.error === "string" ? data.error : "Upload failed."
        } else if (!items.some((item) => item.id === data.id)) {
          items = [
            ...items,
            {
              id: data.id as string,
              filename: (data.filename as string) || file.name,
              cdnUrl: data.url as string,
              thumbnailUrl: (data.thumbnailUrl as string | null) ?? null,
              previewUrl:
                (data.previewUrl as string) ||
                (data.thumbnailUrl as string) ||
                (data.url as string),
              width: (data.width as number | null) ?? null,
              height: (data.height as number | null) ?? null,
            },
          ]
          showEmptyHint = false
        }
      } catch {
        lastError = "Upload failed."
      }
      uploadDone++
    }

    uploading = false
    if (lastError) uploadError = lastError
  }

  function onFileSelected(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const files = imageFilesFromList(input.files)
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
    const files = imageFilesFromList(event.dataTransfer?.files)
    void uploadFiles(files)
  }

  /** Called by parent form submit guards. */
  export function validate(): boolean {
    if (items.length === 0) {
      showEmptyHint = true
      return false
    }
    showEmptyHint = false
    return true
  }
</script>

<svelte:window onmessage={onMediaPickMessage} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="gallery-field"
  class:gallery-field--empty={isEmpty}
  class:gallery-field--hint={hintEmpty}
  class:gallery-field--drag={dragOver}
  ondragenter={onDragEnter}
  ondragleave={onDragLeave}
  ondragover={onDragOver}
  ondrop={onDrop}
>
  <div class="gallery-field__header">
    <span class="gallery-field__label">Images</span>
    <div class="gallery-field__actions">
      <button type="button" data-variant="secondary" data-size="sm" onclick={openLibraryPicker}>
        Add from library
      </button>
      <button
        type="button"
        data-variant="secondary"
        data-size="sm"
        disabled={uploading}
        onclick={(e) => {
          const root = (e.currentTarget as HTMLElement).closest(".gallery-field__actions")
          root?.querySelector<HTMLInputElement>('input[type="file"]')?.click()
        }}
      >
        {uploadButtonLabel}
      </button>
      <input
        type="file"
        accept="image/*"
        multiple
        class="gallery-field__file"
        onchange={onFileSelected}
      />
    </div>
  </div>

  {#if isEmpty}
    <p class="gallery-field__empty meta" role={hintEmpty ? "alert" : undefined}>
      {#if hintEmpty}
        Add at least one image — this post is a photo set.
      {:else}
        Drop images here or upload above — this post is a photo set.
      {/if}
    </p>
  {:else}
    <ul class="gallery-field__strip">
      {#each items as item, index (item.id)}
        <li class="gallery-field__item">
          <img
            src={thumbSrc(item)}
            alt={item.filename}
            class="gallery-field__thumb"
            width={item.width ?? undefined}
            height={item.height ?? undefined}
            loading="lazy"
            decoding="async"
          />
          <span class="gallery-field__name" title={item.filename}>{item.filename}</span>
          <div class="gallery-field__item-actions">
            <button
              type="button"
              data-variant="ghost"
              data-size="sm"
              disabled={index === 0}
              aria-label="Move up"
              onclick={() => move(index, -1)}
            >
              <DashIcon name="arrow-up" size={14} />
            </button>
            <button
              type="button"
              data-variant="ghost"
              data-size="sm"
              disabled={index === items.length - 1}
              aria-label="Move down"
              onclick={() => move(index, 1)}
            >
              <DashIcon name="arrow-down" size={14} />
            </button>
            <button
              type="button"
              data-variant="danger"
              data-size="sm"
              aria-label={`Remove ${item.filename}`}
              onclick={() => removeAt(index)}
            >
              Remove
            </button>
          </div>
          <input type="hidden" {name} value={item.id} />
        </li>
      {/each}
    </ul>
  {/if}

  {#if uploadError}
    <p class="gallery-field__error" role="alert">{uploadError}</p>
  {/if}
</div>

<style>
  .gallery-field {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-sm, 8px);
    border-radius: var(--radius-md);
    border: 2px solid transparent;
    transition:
      border-color 0.15s ease,
      background-color 0.15s ease;
  }

  .gallery-field--drag {
    border-color: var(--color-tertiary, #c4a574);
    background: color-mix(in srgb, var(--color-tertiary, #c4a574) 8%, transparent);
  }

  .gallery-field__header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-sm, 8px);
  }

  .gallery-field__label {
    font-size: var(--font-size-label, 0.75rem);
    color: var(--color-secondary);
    text-transform: uppercase;
    letter-spacing: var(--letter-spacing-label, 0.04em);
    font-weight: 500;
  }

  .gallery-field__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .gallery-field__file {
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

  .gallery-field__empty {
    margin: 0;
    padding: var(--spacing-md);
    border: 1px dashed var(--color-border);
    border-radius: var(--radius-md);
    text-align: center;
  }

  .gallery-field--hint .gallery-field__empty {
    color: var(--color-danger, #c0392b);
    border-color: color-mix(in srgb, var(--color-danger, #c0392b) 40%, var(--color-border));
    background: color-mix(in srgb, var(--color-danger, #c0392b) 8%, transparent);
  }

  .gallery-field__strip {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--spacing-sm, 8px);
  }

  .gallery-field__item {
    display: grid;
    grid-template-columns: 72px 1fr auto;
    grid-template-rows: auto auto;
    gap: 6px 10px;
    align-items: center;
    padding: var(--spacing-sm, 8px);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
  }

  .gallery-field__thumb {
    grid-row: 1 / span 2;
    width: 72px;
    height: 72px;
    object-fit: cover;
    border-radius: var(--radius-sm);
    background: var(--color-neutral);
  }

  .gallery-field__name {
    font-size: 0.85rem;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .gallery-field__item-actions {
    grid-column: 2 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .gallery-field__error {
    margin: 0;
    font-size: 0.875rem;
    color: var(--color-danger, #c0392b);
  }
</style>
