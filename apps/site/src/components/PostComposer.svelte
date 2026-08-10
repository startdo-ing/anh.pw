<script lang="ts">
  import { onMount, untrack } from "svelte"
  import type { ContentType } from "../lib/models/content"
  import { CONTENT_TYPE_META, getContentTypeMeta } from "../lib/contentTypes"
  import ImageGalleryField, { type GalleryItem } from "./ImageGalleryField.svelte"
  import MarkdownEditor from "./MarkdownEditor.svelte"
  import SlugField from "./SlugField.svelte"

  interface SlugConflict {
    slug: string
    reason: "invalid" | "reserved" | "duplicate"
    conflictId?: string
    conflictTitle?: string
    conflictSlug?: string
  }

  interface SlugAlias {
    id: string
    slug: string
  }

  interface Props {
    mode: "create" | "edit"
    action: string
    initialType?: ContentType
    initialTitle?: string
    initialSlug?: string
    originalSlug?: string
    excludeId?: string
    initialBody?: string
    initialSummary?: string
    initialExternalUrl?: string
    initialTags?: string
    tagSuggestions?: string[]
    initialPosse?: { x?: boolean; facebook?: boolean; zalo?: boolean; linkedin?: boolean }
    initialMedia?: GalleryItem[]
    slugConflict?: SlugConflict | null
    aliases?: SlugAlias[]
    /** Edit mode: show Publish when the post is still a draft. */
    showPublish?: boolean
  }

  const {
    mode,
    action,
    initialType = "post",
    initialTitle = "",
    initialSlug = "",
    originalSlug = "",
    excludeId = "",
    initialBody = "",
    initialSummary = "",
    initialExternalUrl = "",
    initialTags = "",
    tagSuggestions = [],
    initialPosse = {},
    initialMedia = [],
    slugConflict = null,
    aliases = [],
    showPublish = true,
  }: Props = $props()

  // Seed editable fields once from SSR props (not reactive mirrors).
  let type = $state<ContentType>(untrack(() => initialType))
  let title = $state(untrack(() => initialTitle))
  let body = $state(untrack(() => initialBody))
  let summary = $state(untrack(() => initialSummary))
  let externalUrl = $state(untrack(() => initialExternalUrl))
  let tags = $state(untrack(() => initialTags))
  let mediaItems = $state<GalleryItem[]>(untrack(() => [...initialMedia]))
  let clientError = $state<string | null>(null)
  let galleryEmptyHint = $state(false)

  const meta = $derived(getContentTypeMeta(type))
  const usesExternalUrl = $derived(meta.usesExternalUrl)
  const usesGallery = $derived(meta.usesGallery)
  const showSummary = $derived(type !== "quote")
  const titleLabel = $derived(type === "quote" ? "Attribution" : "Title")
  const urlLabel = $derived(type === "video" ? "Video URL" : "Link URL")

  onMount(() => {
    if (mode !== "create") return
    const focusId = usesExternalUrl ? "external_url" : "title"
    document.getElementById(focusId)?.focus()
  })

  function setType(next: ContentType) {
    if (next === type) return
    const prevMeta = getContentTypeMeta(type)
    const nextMeta = getContentTypeMeta(next)
    type = next
    if (prevMeta.usesExternalUrl && !nextMeta.usesExternalUrl) {
      externalUrl = ""
    }
    clientError = null
  }

  function hostnameTitle(url: string): string {
    try {
      return new URL(url).hostname.replace(/^www\./, "")
    } catch {
      return ""
    }
  }

  function looksLikeHttpUrl(value: string): boolean {
    try {
      const u = new URL(value)
      return u.protocol === "http:" || u.protocol === "https:"
    } catch {
      return false
    }
  }

  function onTitleInput() {
    if (mode !== "create") return
    document.dispatchEvent(new CustomEvent("slug-title-change", { detail: title }))
  }

  function onUrlBlur() {
    if (type !== "link") return
    if (title.trim()) return
    const host = hostnameTitle(externalUrl.trim())
    if (host) {
      title = host
      onTitleInput()
    }
  }

  function validateBeforeSubmit(): string | null {
    if (usesExternalUrl) {
      const url = externalUrl.trim()
      if (!url) {
        return type === "video" ? "Video URL is required." : "URL is required for links."
      }
      if (!looksLikeHttpUrl(url)) {
        return "Enter a valid http(s) URL."
      }
    }

    if (usesGallery && mediaItems.length === 0) {
      galleryEmptyHint = true
      return "Add at least one image to the gallery."
    }

    if (meta.requiresBody && !body.trim()) {
      if (type === "quote") return "Quote text is required."
      if (type === "code") return "Code / notes are required."
      return "Article body is required."
    }

    if (!title.trim()) {
      if (type === "link" && externalUrl.trim()) {
        // Server will autofill from hostname; allow submit.
      } else if (type === "quote") {
        // Server defaults attribution.
      } else {
        return "Title is required."
      }
    }

    return null
  }

  function onSubmit(event: SubmitEvent) {
    const error = validateBeforeSubmit()
    if (error) {
      event.preventDefault()
      clientError = error
      return
    }
    clientError = null
  }
</script>

<form method="post" {action} class="composer" onsubmit={onSubmit}>
  <input type="hidden" name="type" value={type} />

  <div class="composer__type">
    <div class="composer__type-chips" role="group" aria-label="Content type">
      {#each CONTENT_TYPE_META as ct (ct.value)}
        <button
          type="button"
          class={["composer__type-chip", type === ct.value && "composer__type-chip--active"]}
          aria-pressed={type === ct.value}
          title={ct.blurb}
          onclick={() => setType(ct.value)}
        >
          <span aria-hidden="true">{ct.icon}</span>
          <span>{ct.label}</span>
        </button>
      {/each}
    </div>
    <p class="composer__type-hint meta">{meta.outcome}</p>
  </div>

  {#if clientError}
    <div class="banner banner--error" role="alert">{clientError}</div>
  {/if}

  <div class="composer__grid">
    <div class="composer__main">
      {#if usesExternalUrl}
        <div class="form-row">
          <label for="external_url">{urlLabel} *</label>
          <input
            type="url"
            id="external_url"
            name="external_url"
            bind:value={externalUrl}
            placeholder="https://..."
            required
            onblur={onUrlBlur}
          />
        </div>
      {/if}

      <div class="form-row">
        <label for="title">{titleLabel}{type === "quote" || type === "link" ? "" : " *"}</label>
        <input
          type="text"
          id="title"
          name="title"
          bind:value={title}
          oninput={onTitleInput}
          placeholder={type === "quote" ? "Who said it…" : "Post title…"}
          required={type !== "quote" && type !== "link"}
        />
      </div>

      {#if usesGallery}
        <div class="form-row">
          <ImageGalleryField
            bind:items={mediaItems}
            forceEmptyHint={galleryEmptyHint && mediaItems.length === 0}
          />
        </div>
        <div class="form-row">
          <MarkdownEditor
            bind:value={body}
            name="body"
            label={meta.bodyLabel}
            placeholder={meta.bodyPlaceholder}
            minHeight="160px"
            listenForMediaPick={false}
          />
        </div>
      {:else if type === "quote"}
        <div class="form-row">
          <MarkdownEditor
            bind:value={body}
            name="body"
            label={meta.bodyLabel}
            placeholder={meta.bodyPlaceholder}
            minHeight="200px"
            required
          />
        </div>
      {:else if usesExternalUrl}
        <div class="form-row">
          <MarkdownEditor
            bind:value={body}
            name="body"
            label={meta.bodyLabel}
            placeholder={meta.bodyPlaceholder}
            minHeight="180px"
          />
        </div>
      {:else}
        <div class="form-row">
          <MarkdownEditor
            bind:value={body}
            name="body"
            label={meta.bodyLabel}
            placeholder={meta.bodyPlaceholder}
            minHeight={type === "article" || type === "code" ? "360px" : "280px"}
            required={meta.requiresBody}
          />
        </div>
      {/if}

      {#if showSummary}
        <div class="form-row">
          <label for="summary">Summary (optional)</label>
          <input
            type="text"
            id="summary"
            name="summary"
            bind:value={summary}
            placeholder="Short description…"
          />
        </div>
      {/if}
    </div>

    <aside class="composer__meta">
      <div class="form-row">
        <SlugField
          initialSlug={initialSlug}
          {originalSlug}
          {excludeId}
          title={mode === "create" ? title : undefined}
          initialConflict={slugConflict}
          {aliases}
          autoFromTitle={mode === "create"}
        />
      </div>

      <div class="form-row">
        <label for="tags">Tags (comma-separated)</label>
        <input
          type="text"
          id="tags"
          name="tags"
          bind:value={tags}
          placeholder="astro, vietnam, life…"
          list="tag-suggestions"
        />
        <datalist id="tag-suggestions">
          {#each tagSuggestions as suggestion (suggestion)}
            <option value={suggestion}></option>
          {/each}
        </datalist>
      </div>

      <div class="form-row">
        <div class="composer__sidebar-label" id="posse-heading">POSSE — Cross-post to</div>
        <div class="posse-checks" role="group" aria-labelledby="posse-heading">
          <label class="check-label">
            <input type="checkbox" name="posse_x" value="1" checked={!!initialPosse.x} />
            𝕏 (Twitter)
          </label>
          <label class="check-label">
            <input type="checkbox" name="posse_facebook" value="1" checked={!!initialPosse.facebook} />
            Facebook
          </label>
          <label class="check-label">
            <input type="checkbox" name="posse_zalo" value="1" checked={!!initialPosse.zalo} />
            Zalo OA
          </label>
          <label class="check-label">
            <input type="checkbox" name="posse_linkedin" value="1" checked={!!initialPosse.linkedin} />
            LinkedIn
          </label>
        </div>
      </div>

      <div class="composer__submit row-actions">
        {#if mode === "create"}
          <button type="submit" name="action" value="draft">Save Draft</button>
          <button type="submit" name="action" value="publish" data-variant="secondary">
            Save & Publish
          </button>
        {:else}
          <button type="submit" name="action" value="save">💾 Save Changes</button>
          {#if showPublish}
            <button type="submit" name="action" value="publish" data-variant="secondary">
              🚀 Publish
            </button>
          {/if}
        {/if}
      </div>
    </aside>
  </div>
</form>

<style>
  .composer {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-md);
  }

  .composer__type {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .composer__type-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .composer__type-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    font-size: 0.85rem;
    font-weight: 500;
    color: var(--color-primary);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .composer__type-chip:hover {
    border-color: color-mix(in srgb, var(--color-tertiary) 50%, var(--color-border));
  }

  .composer__type-chip--active {
    border-color: var(--color-tertiary);
    background: color-mix(in srgb, var(--color-tertiary) 14%, var(--color-surface));
  }

  .composer__type-hint {
    margin: 0;
  }

  .composer__grid {
    display: grid;
    grid-template-columns: 1fr 280px;
    gap: var(--spacing-lg);
    align-items: start;
  }

  .composer__main {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .composer__meta {
    background: var(--color-surface);
    border-radius: var(--radius-lg);
    padding: var(--spacing-md);
    border: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    gap: 4px;
    position: sticky;
    top: calc(56px + var(--spacing-md));
  }

  .composer__sidebar-label {
    font-size: var(--font-size-label, 0.75rem);
    color: var(--color-secondary);
    text-transform: uppercase;
    letter-spacing: var(--letter-spacing-label, 0.04em);
    font-weight: 500;
    margin-bottom: 4px;
  }

  .posse-checks {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .check-label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.875rem;
    color: var(--color-primary);
    text-transform: none;
    letter-spacing: 0;
    font-weight: 400;
    cursor: pointer;
  }

  .check-label input[type="checkbox"] {
    width: auto;
    padding: 0;
    border: none;
    accent-color: var(--color-tertiary);
  }

  .composer__submit {
    margin-top: auto;
    padding-top: var(--spacing-md);
    flex-direction: column;
    align-items: stretch;
  }

  @media (max-width: 768px) {
    .composer__grid {
      grid-template-columns: 1fr;
    }

    .composer__meta {
      position: static;
    }
  }
</style>
