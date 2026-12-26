<script lang="ts" module>
  import type { GalleryItem } from "./ImageGalleryField.svelte"

  /** Same shape as gallery items; single-slot cover. */
  export type CoverItem = GalleryItem
</script>

<script lang="ts">
  import {
    armMediaPicker,
    disarmMediaPicker,
    hasMediaPickId,
    isMediaPickPayload,
    isMediaPickerArmed,
  } from "../lib/media/picker"

  interface Props {
    item?: CoverItem | null
    name?: string
  }

  let { item = $bindable<CoverItem | null>(null), name = "cover_media_id" }: Props = $props()

  const PICKER_ID = "cover"

  let uploading = $state(false)
  let uploadError = $state<string | null>(null)

  const uploadButtonLabel = $derived(uploading ? "Uploading…" : "Upload")

  function thumbSrc(cover: CoverItem): string {
    return cover.previewUrl || cover.thumbnailUrl || cover.cdnUrl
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

    item = {
      id: pick.id,
      filename: pick.filename,
      cdnUrl: pick.url,
      thumbnailUrl: pick.thumbnailUrl ?? null,
      previewUrl: pick.thumbnailUrl || pick.url,
    }
    uploadError = null
    // Disarm after other window message listeners (e.g. MarkdownEditor) have run.
    queueMicrotask(() => disarmMediaPicker(PICKER_ID))
  }

  function clear() {
    item = null
    uploadError = null
  }

  async function uploadFile(file: File) {
    if (uploading) return

    uploading = true
    uploadError = null

    try {
      const fd = new FormData()
      fd.append("file", file)
      const res = await fetch("/api/dash/media/upload.json", { method: "POST", body: fd })
      const data = await res.json()
      if (!data.ok || !data.id || !data.url) {
        uploadError = typeof data.error === "string" ? data.error : "Upload failed."
      } else {
        item = {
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
        }
      }
    } catch {
      uploadError = "Upload failed."
    }

    uploading = false
  }

  function onFileSelected(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ""
    if (!file || file.size <= 0) return
    if (file.type && !file.type.startsWith("image/")) {
      uploadError = "Cover must be an image."
      return
    }
    void uploadFile(file)
  }
</script>

<svelte:window onmessage={onMediaPickMessage} />

<div class="cover-field">
  <div class="cover-field__header">
    <span class="cover-field__label">Cover image</span>
    <div class="cover-field__actions">
      <button
        type="button"
        class="dash-btn"
        data-variant="secondary"
        data-size="sm"
        disabled={uploading}
        onclick={(e) => {
          const root = (e.currentTarget as HTMLElement).closest(".cover-field__actions")
          root?.querySelector<HTMLInputElement>('input[type="file"]')?.click()
        }}
      >
        {uploadButtonLabel}
      </button>
      <button type="button" class="dash-btn" data-variant="secondary" data-size="sm" onclick={openLibraryPicker}>
        Library
      </button>
      {#if item}
        <button type="button" class="dash-btn" data-variant="ghost" data-size="sm" onclick={clear}>Remove</button>
      {/if}
      <input
        type="file"
        accept="image/*"
        class="cover-field__file"
        onchange={onFileSelected}
      />
    </div>
  </div>

  {#if item}
    <div class="cover-field__preview">
      <img
        src={thumbSrc(item)}
        alt={item.filename}
        class="cover-field__thumb"
        width={item.width ?? undefined}
        height={item.height ?? undefined}
        loading="lazy"
        decoding="async"
      />
      <span class="cover-field__name" title={item.filename}>{item.filename}</span>
      <input type="hidden" {name} value={item.id} />
    </div>
  {:else}
    <p class="cover-field__empty meta">None yet. The cover shows on cards and when the post is shared.</p>
  {/if}

  {#if uploadError}
    <p class="cover-field__error" role="alert">{uploadError}</p>
  {/if}
</div>

<style>
  .cover-field {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-sm, 8px);
  }

  .cover-field__header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-sm, 8px);
  }

  .cover-field__label {
    font-size: var(--font-size-label, 0.75rem);
    color: var(--color-secondary);
    text-transform: uppercase;
    letter-spacing: var(--letter-spacing-label, 0.04em);
    font-weight: 500;
  }

  .cover-field__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    position: relative;
  }

  .cover-field__file {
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

  .cover-field__preview {
    display: grid;
    grid-template-columns: 72px 1fr;
    gap: 10px;
    align-items: center;
  }

  .cover-field__thumb {
    width: 72px;
    height: 48px;
    object-fit: cover;
    border-radius: var(--radius-md);
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
  }

  .cover-field__name {
    font-size: 0.8rem;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .cover-field__empty {
    margin: 0;
    line-height: 1.5;
  }

  .cover-field__error {
    margin: 0;
    font-size: 0.875rem;
    color: var(--color-danger, #c0392b);
  }
</style>
