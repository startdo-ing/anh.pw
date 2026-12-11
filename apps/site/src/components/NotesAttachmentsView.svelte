<script lang="ts">
  import { onDestroy } from "svelte"
  import type { AttachmentFilter, NoteAttachmentItem } from "../lib/notes/attachments"
  import { toast } from "../lib/toast"
  import { copyToClipboard } from "../lib/ui/overlay"
  import type { LightboxImage } from "./ImageLightbox.svelte"

  interface Props {
    items: NoteAttachmentItem[]
    filter: AttachmentFilter
    searchQuery: string
    isLoading: boolean
    copiedContentNoteId?: string | null
    onViewMemo: (memoId: string) => void
    onEditMemo: (memoId: string) => void
    onCopyMemo?: (memoId: string, content: string) => void | Promise<unknown>
    onDeleteUnused: (item: NoteAttachmentItem) => void
    onOpenImageLightbox?: (images: LightboxImage[], index: number) => void
    previewId?: string | null
    onPreviewChange?: (previewId: string | null) => void
  }

  const {
    items,
    filter,
    searchQuery,
    isLoading,
    copiedContentNoteId = null,
    onViewMemo,
    onEditMemo,
    onCopyMemo,
    onDeleteUnused,
    onOpenImageLightbox,
    previewId = undefined,
    onPreviewChange,
  }: Props = $props()

  let localCopiedId = $state<string | null>(null)
  let localCopyTimer: ReturnType<typeof setTimeout> | undefined

  async function handleCopyMemo(memoId: string, content: string) {
    if (onCopyMemo) {
      await onCopyMemo(memoId, content)
      return
    }
    const ok = await copyToClipboard(content)
    if (ok) {
      localCopiedId = memoId
      toast.success("Copied note content!")
      if (localCopyTimer) clearTimeout(localCopyTimer)
      localCopyTimer = setTimeout(() => {
        localCopiedId = null
        localCopyTimer = undefined
      }, 2000)
    } else {
      toast.error("Failed to copy note")
    }
  }

  onDestroy(() => {
    if (localCopyTimer) clearTimeout(localCopyTimer)
  })

  let internalPreviewId = $state<string | null>(null)
  const activePreviewId = $derived(previewId !== undefined ? previewId : internalPreviewId)
  const previewItem = $derived(
    activePreviewId ? (items.find((item) => item.id === activePreviewId) ?? null) : null,
  )

  function setPreviewId(id: string | null) {
    if (previewId === undefined) {
      internalPreviewId = id
    }
    onPreviewChange?.(id)
  }

  const filterTitle = $derived.by(() => {
    switch (filter) {
      case "media":
        return "Media"
      case "audio":
        return "Audio"
      case "documents":
        return "Documents"
      case "link-previews":
        return "Link Previews"
      case "unused":
        return "Unused"
      default:
        return "All Attachments"
    }
  })

  const filteredItems = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase()
    return items.filter((item) => {
      if (filter === "link-previews") {
        if (!item.isLinkPreview) return false
      } else if (filter === "unused") {
        if (!item.isUnused) return false
      } else if (filter === "media" || filter === "audio" || filter === "documents") {
        if (item.isLinkPreview || item.category !== filter) return false
      } else {
        if (item.isLinkPreview) return false
      }
      if (q) {
        const matchFilename = item.filename.toLowerCase().includes(q)
        const matchExt = item.extLabel.toLowerCase().includes(q)
        const matchSnippet = item.memoSnippet?.toLowerCase().includes(q) ?? false
        const matchLinkTitle = item.linkTitle?.toLowerCase().includes(q) ?? false
        const matchLinkUrl = item.linkSourceUrl?.toLowerCase().includes(q) ?? false
        if (!matchFilename && !matchExt && !matchSnippet && !matchLinkTitle && !matchLinkUrl) {
          return false
        }
      }
      return true
    })
  })

  interface MonthGroup {
    key: string
    label: string
    items: NoteAttachmentItem[]
  }

  const groupedByMonth = $derived.by(() => {
    const groups: MonthGroup[] = []
    const byKey = new Map<string, MonthGroup>()

    for (const item of filteredItems) {
      const d = new Date(item.createdAt)
      const isValid = !Number.isNaN(d.getTime())
      const key = isValid ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` : "unknown"
      const label = isValid
        ? d
            .toLocaleDateString("en-US", {
              month: "short",
              year: "numeric",
            })
            .toUpperCase()
        : "UNKNOWN"

      let group = byKey.get(key)
      if (!group) {
        group = { key, label, items: [] }
        byKey.set(key, group)
        groups.push(group)
      }
      group.items.push(item)
    }

    return groups
  })

  function isVideoAttachment(item: NoteAttachmentItem): boolean {
    if (item.mime.toLowerCase().startsWith("video/")) return true
    return ["MP4", "WEBM", "MOV", "M4V", "OGV"].includes(item.extLabel)
  }

  function openImageInLightbox(clickedItem: NoteAttachmentItem) {
    if (!onOpenImageLightbox) {
      setPreviewId(clickedItem.id)
      return
    }
    const imageItems = groupedByMonth
      .flatMap((group) => group.items)
      .filter((entry) => entry.category === "media" && !isVideoAttachment(entry))
    const index = Math.max(
      0,
      imageItems.findIndex((entry) => entry.id === clickedItem.id),
    )
    const images: LightboxImage[] = imageItems.map((entry) => ({
      src: entry.url,
      msrc: entry.thumbnailUrl || entry.url,
      alt: entry.filename,
      width: entry.width ?? undefined,
      height: entry.height ?? undefined,
    }))
    onOpenImageLightbox(images, index)
  }

  function formatShortDate(isoStr: string): string {
    const d = new Date(isoStr)
    if (Number.isNaN(d.getTime())) return ""
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === "Escape" && previewItem) {
      setPreviewId(null)
    }
  }}
/>

<section class="att-view-shell" aria-label="Attachments View">
  <div class="att-view-header">
    <h2 class="att-view-heading">{filterTitle}</h2>
    {#if !isLoading || filteredItems.length > 0}
      <span class="att-view-count">{filteredItems.length}</span>
    {/if}
  </div>

  {#if isLoading && filteredItems.length === 0}
    <div class="att-empty-state">Loading attachments…</div>
  {:else if filteredItems.length === 0}
    <div class="att-empty-state">
      {#if searchQuery.trim()}
        No attachments match "{searchQuery.trim()}".
      {:else if filter === "link-previews"}
        No link preview images yet. Hover a link in the note editor and click "Get link details" to save one!
      {:else if filter === "unused"}
        No unused attachments found.
      {:else}
        No attachments in this category yet. Paste or drop files into a note to attach them!
      {/if}
    </div>
  {:else}
    <div class="att-groups">
      {#each groupedByMonth as group (group.key)}
        <div class="att-month-group">
          <div class="att-month-label">{group.label}</div>
          <div class="att-cards-grid">
            {#each group.items as item (item.id)}
              <article class="att-card">
                <div class="att-preview-box">
                  {#if item.category === "media" && isVideoAttachment(item)}
                    <button
                      type="button"
                      class="att-preview-btn"
                      aria-label="Preview {item.filename}"
                      onclick={() => setPreviewId(item.id)}
                    >
                      <video src={item.url} preload="metadata" muted class="att-media-el"></video>
                      <span class="att-video-pill">▶ Video</span>
                    </button>
                  {:else if item.category === "media"}
                    <button
                      type="button"
                      class="att-preview-btn"
                      aria-label="Preview {item.filename}"
                      onclick={() => openImageInLightbox(item)}
                    >
                      <img
                        src={item.thumbnailUrl || item.url}
                        alt={item.filename}
                        loading="lazy"
                        class="att-media-el"
                      />
                    </button>
                  {:else if item.category === "audio"}
                    <div class="att-audio-box">
                      <span class="att-file-emoji" aria-hidden="true">🎵</span>
                      <audio controls preload="none" src={item.url} class="att-audio-player"></audio>
                    </div>
                  {:else}
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="att-doc-link"
                    >
                      <span class="att-file-emoji" aria-hidden="true">📄</span>
                      <span class="att-doc-ext">{item.extLabel}</span>
                    </a>
                  {/if}
                </div>

                <div class="att-card-body">
                  <div class="att-filename" title={item.linkTitle || item.filename}>
                    {item.linkTitle || item.filename}
                  </div>
                  <div class="att-meta">
                    {#if item.isLinkPreview}
                      <span class="att-preview-tag">🔗 link-preview</span> · {item.extLabel} · {formatShortDate(item.createdAt)}
                    {:else}
                      {item.extLabel} · {formatShortDate(item.createdAt)}
                    {/if}
                  </div>
                  {#if item.linkSourceUrl}
                    <a
                      href={item.linkSourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="att-snippet-link"
                      title={item.linkSourceUrl}
                    >
                      {item.linkSourceUrl}
                    </a>
                  {:else if item.memoSnippet && item.memoId}
                    <button
                      type="button"
                      class="att-snippet-link"
                      title="View note in drawer: {item.memoSnippet}"
                      onclick={() => {
                        if (item.memoId) onViewMemo(item.memoId)
                      }}
                    >
                      {item.memoSnippet}
                    </button>
                  {:else if item.memoSnippet}
                    <div class="att-snippet" title={item.memoSnippet}>{item.memoSnippet}</div>
                  {/if}

                  <div class="att-card-footer">
                    {#if item.memoId}
                      {@const isMemoCopied =
                        copiedContentNoteId === item.memoId || localCopiedId === item.memoId}
                      <button
                        type="button"
                        class="att-source-link"
                        title="Open original note in right drawer"
                        onclick={() => {
                          if (item.memoId) onViewMemo(item.memoId)
                        }}
                      >
                        <span>📝 {item.memoSpace ? item.memoSpace : "View note"}</span>
                        <span aria-hidden="true">↗</span>
                      </button>
                      <div class="att-memo-actions">
                        {#if item.memoContent}
                          <button
                            type="button"
                            class="att-icon-action"
                            class:copied={isMemoCopied}
                            title={isMemoCopied ? "Note copied to clipboard!" : "Copy linked note"}
                            aria-label={isMemoCopied ? "Note copied" : "Copy linked note"}
                            onclick={() => {
                              if (item.memoId && item.memoContent) {
                                void handleCopyMemo(item.memoId, item.memoContent)
                              }
                            }}
                          >
                            {#if isMemoCopied}
                              <span aria-hidden="true">✓</span>
                            {:else}
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                              </svg>
                            {/if}
                          </button>
                        {/if}
                        <button
                          type="button"
                          class="att-icon-action"
                          title="Edit linked note"
                          aria-label="Edit linked note"
                          onclick={() => {
                            if (item.memoId) onEditMemo(item.memoId)
                          }}
                        >
                          ✏️
                        </button>
                      </div>
                    {:else}
                      <span class="att-unused-pill">Unused</span>
                      <div class="att-unused-actions">
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="att-icon-action"
                          title="Open file"
                          aria-label="Open file"
                        >
                          ↗
                        </a>
                        {#if item.assetId}
                          <button
                            type="button"
                            class="att-icon-action danger"
                            title="Delete unused file"
                            aria-label="Delete unused file"
                            onclick={() => onDeleteUnused(item)}
                          >
                            🗑️
                          </button>
                        {/if}
                      </div>
                    {/if}
                  </div>
                </div>
              </article>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  {/if}
</section>

{#if previewItem}
  <div
    class="att-lightbox-backdrop"
    role="presentation"
    onclick={() => setPreviewId(null)}
  >
    <div
      class="att-lightbox-dialog"
      role="dialog"
      aria-modal="true"
      aria-label={previewItem.filename}
      tabindex="-1"
      onclick={(e) => e.stopPropagation()}
      onkeydown={(e) => e.stopPropagation()}
    >
      <div class="att-lightbox-header">
        <div class="att-lightbox-title" title={previewItem.filename}>{previewItem.filename}</div>
        <div class="att-lightbox-actions">
          {#if previewItem.memoId}
            {@const isPreviewCopied =
              copiedContentNoteId === previewItem.memoId || localCopiedId === previewItem.memoId}
            {#if previewItem.memoContent}
              <button
                type="button"
                class="att-lightbox-btn"
                class:copied={isPreviewCopied}
                onclick={() => {
                  if (previewItem?.memoId && previewItem?.memoContent) {
                    void handleCopyMemo(previewItem.memoId, previewItem.memoContent)
                  }
                }}
              >
                {isPreviewCopied ? "✓ Copied" : "Copy Note"}
              </button>
            {/if}
            <button
              type="button"
              class="att-lightbox-btn"
              onclick={() => {
                const targetMemoId = previewItem?.memoId
                setPreviewId(null)
                if (targetMemoId) onViewMemo(targetMemoId)
              }}
            >
              View Note
            </button>
            <button
              type="button"
              class="att-lightbox-btn"
              onclick={() => {
                const targetMemoId = previewItem?.memoId
                setPreviewId(null)
                if (targetMemoId) onEditMemo(targetMemoId)
              }}
            >
              Edit Note
            </button>
          {/if}
          <a
            href={previewItem.url}
            target="_blank"
            rel="noopener noreferrer"
            class="att-lightbox-btn"
          >
            Original ↗
          </a>
          <button
            type="button"
            class="att-lightbox-close"
            aria-label="Close preview"
            onclick={() => setPreviewId(null)}
          >
            ✕
          </button>
        </div>
      </div>
      <div class="att-lightbox-body">
        {#if isVideoAttachment(previewItem)}
          <video src={previewItem.url} controls autoplay class="att-lightbox-media"></video>
        {:else}
          <img src={previewItem.url} alt={previewItem.filename} class="att-lightbox-media" />
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .att-view-shell {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    flex: 1;
  }

  .att-view-header {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding-bottom: 0.6rem;
    border-bottom: 1px solid var(--color-border, #e2e8f0);
  }

  :global(html[data-theme="dark"]) .att-view-header,
  :global(html.dark) .att-view-header {
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }

  .att-view-heading {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 700;
    color: var(--color-primary, #0f172a);
  }

  :global(html[data-theme="dark"]) .att-view-heading,
  :global(html.dark) .att-view-heading {
    color: #f8fafc;
  }

  .att-view-count {
    font-size: 0.78rem;
    font-weight: 700;
    padding: 0.14rem 0.5rem;
    border-radius: 9999px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    color: var(--color-secondary, #64748b);
  }

  .att-empty-state {
    padding: 3rem 1.5rem;
    text-align: center;
    border-radius: 12px;
    border: 1px dashed var(--color-border, #cbd5e1);
    color: var(--color-secondary, #64748b);
    font-size: 0.92rem;
  }

  .att-groups {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
  }

  .att-month-group {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .att-month-label {
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: var(--color-secondary, #64748b);
    padding-bottom: 0.35rem;
    border-bottom: 1px solid color-mix(in srgb, var(--color-border, #e2e8f0) 65%, transparent);
  }

  .att-cards-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 1rem;
  }

  .att-card {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 12px;
    overflow: hidden;
    background: var(--color-surface, #ffffff);
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
    transition:
      border-color 150ms ease,
      box-shadow 150ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .att-card:hover {
      box-shadow: 0 6px 16px rgba(15, 23, 42, 0.08);
    }
  }

  :global(html[data-theme="dark"]) .att-card,
  :global(html.dark) .att-card {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.09);
  }

  .att-preview-box {
    height: 164px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 7%, transparent);
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    position: relative;
  }

  .att-preview-btn {
    width: 100%;
    height: 100%;
    padding: 0;
    border: none;
    background: transparent;
    cursor: zoom-in;
    position: relative;
    display: block;
  }

  .att-media-el {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .att-video-pill {
    position: absolute;
    bottom: 8px;
    right: 8px;
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.18rem 0.5rem;
    border-radius: 9999px;
    background: rgba(15, 23, 42, 0.78);
    color: #ffffff;
  }

  .att-audio-box {
    width: 100%;
    padding: 0.75rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.65rem;
  }

  .att-audio-player {
    width: 100%;
    height: 34px;
  }

  .att-doc-link {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    text-decoration: none;
    color: inherit;
  }

  .att-file-emoji {
    font-size: 2rem;
    line-height: 1;
  }

  .att-doc-ext {
    font-size: 0.75rem;
    font-weight: 700;
    padding: 0.15rem 0.5rem;
    border-radius: 6px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 15%, transparent);
    color: var(--color-secondary, #475569);
  }

  .att-card-body {
    padding: 0.75rem 0.85rem;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    flex: 1;
  }

  .att-filename {
    font-size: 0.88rem;
    font-weight: 700;
    color: var(--color-primary, #0f172a);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  :global(html[data-theme="dark"]) .att-filename,
  :global(html.dark) .att-filename {
    color: #f8fafc;
  }

  .att-meta {
    font-size: 0.74rem;
    color: var(--color-secondary, #64748b);
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .att-preview-tag {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    padding: 0.08rem 0.42rem;
    border-radius: 9999px;
    font-size: 0.68rem;
    font-weight: 600;
    background: var(--color-accent-teal-soft);
    color: var(--color-accent-teal);
  }

  :global(html[data-theme="dark"]) .att-preview-tag,
  :global(html.dark) .att-preview-tag {
    background: var(--color-accent-teal-soft);
    color: var(--color-accent-teal);
  }

  .att-snippet,
  .att-snippet-link {
    font-size: 0.76rem;
    color: var(--color-secondary, #64748b);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    text-decoration: none;
    display: block;
    border: none;
    background: transparent;
    padding: 0;
    text-align: left;
    cursor: pointer;
    width: 100%;
    font-family: inherit;
  }

  .att-snippet-link:hover {
    color: var(--color-tertiary);
    text-decoration: underline;
  }

  .att-card-footer {
    margin-top: auto;
    padding-top: 0.45rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .att-source-link,
  .att-unused-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.72rem;
    font-weight: 600;
    font-family: inherit;
    padding: 0.18rem 0.58rem;
    border-radius: 9999px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: transparent;
    color: var(--color-primary, #0f172a);
    text-decoration: none;
    cursor: pointer;
    max-width: 155px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition:
      border-color 150ms ease,
      color 150ms ease,
      background-color 150ms ease;
  }

  .att-source-link:hover {
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
  }

  :global(html[data-theme="dark"]) .att-source-link,
  :global(html.dark) .att-source-link {
    border-color: var(--color-border-strong);
    color: var(--color-primary);
  }

  :global(html[data-theme="dark"]) .att-source-link:hover,
  :global(html.dark) .att-source-link:hover {
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
  }

  .att-unused-pill {
    border-color: rgba(245, 158, 11, 0.4);
    background: rgba(245, 158, 11, 0.12);
    color: #b45309;
  }

  :global(html[data-theme="dark"]) .att-unused-pill,
  :global(html.dark) .att-unused-pill {
    color: #fbbf24;
  }

  .att-unused-actions,
  .att-memo-actions {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
  }

  .att-icon-action {
    width: 28px;
    height: 28px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 7px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--color-secondary, #64748b);
    font-size: 0.85rem;
    text-decoration: none;
    cursor: pointer;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      color 150ms ease,
      transform var(--duration-press) var(--ease-out);
  }

  .att-icon-action:hover {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    color: var(--color-primary, #0f172a);
  }

  .att-icon-action.copied,
  .att-lightbox-btn.copied {
    border-color: #10b981;
    background: rgba(16, 185, 129, 0.14);
    color: #059669;
  }

  :global(html[data-theme="dark"]) .att-icon-action.copied,
  :global(html[data-theme="dark"]) .att-lightbox-btn.copied,
  :global(html.dark) .att-icon-action.copied,
  :global(html.dark) .att-lightbox-btn.copied {
    border-color: rgba(52, 211, 153, 0.5);
    background: rgba(16, 185, 129, 0.2);
    color: #6ee7b7;
  }

  .att-icon-action.danger:hover {
    background: rgba(239, 68, 68, 0.12);
    color: #dc2626;
  }

  /* Lightbox */
  .att-lightbox-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(15, 23, 42, 0.72);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1.25rem;
    z-index: 90;
  }

  .att-lightbox-dialog {
    width: min(920px, 100%);
    max-height: 90vh;
    display: flex;
    flex-direction: column;
    background: var(--color-surface, #ffffff);
    border-radius: 14px;
    overflow: hidden;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
  }

  :global(html[data-theme="dark"]) .att-lightbox-dialog,
  :global(html.dark) .att-lightbox-dialog {
    background: #18181b;
    border: 1px solid rgba(255, 255, 255, 0.12);
  }

  .att-lightbox-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.85rem 1.15rem;
    border-bottom: 1px solid var(--color-border, #e2e8f0);
  }

  :global(html[data-theme="dark"]) .att-lightbox-header,
  :global(html.dark) .att-lightbox-header {
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }

  .att-lightbox-title {
    font-size: 0.92rem;
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .att-lightbox-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-shrink: 0;
  }

  .att-lightbox-btn {
    padding: 0.32rem 0.68rem;
    border-radius: 7px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: transparent;
    color: inherit;
    font-size: 0.78rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
  }

  .att-lightbox-close {
    width: 30px;
    height: 30px;
    border-radius: 7px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: transparent;
    color: inherit;
    cursor: pointer;
  }

  .att-lightbox-body {
    padding: 1rem;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: auto;
    background: rgba(15, 23, 42, 0.04);
  }

  .att-lightbox-media {
    max-width: 100%;
    max-height: 75vh;
    border-radius: 8px;
    object-fit: contain;
  }
</style>
