<script lang="ts">
  import { onMount, untrack } from "svelte"
  import type { ContentType } from "../lib/models/content"
  import { CONTENT_TYPE_META, getContentTypeMeta } from "../lib/contentTypes"
  import { toast, toastAction } from "../lib/toast"
  import CoverImageField from "./CoverImageField.svelte"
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

  type PosseChannelKey = "x" | "facebook" | "zalo" | "linkedin"

  interface PosseChannelStatus {
    channel: PosseChannelKey
    label: string
    configured: boolean
  }

  interface PosseVerifyResult {
    channel: PosseChannelKey | string
    ok: boolean
    skipped?: boolean
    message: string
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
    initialCover?: GalleryItem | null
    slugConflict?: SlugConflict | null
    aliases?: SlugAlias[]
    /** Edit mode: show Publish when the post is still a draft. */
    showPublish?: boolean
    initialStatus?: "draft" | "public" | "unlisted" | "protected" | "published"
    hasPassword?: boolean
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
    initialCover = null,
    slugConflict = null,
    aliases = [],
    showPublish = true,
    initialStatus = "draft",
    hasPassword = false,
  }: Props = $props()

  // Seed editable fields once from SSR props (not reactive mirrors).
  let type = $state<ContentType>(untrack(() => initialType))
  let status = $state<"draft" | "public" | "unlisted" | "protected">(
    untrack(() => (initialStatus === "published" ? "public" : initialStatus) ?? "draft"),
  )
  let password = $state("")
  let title = $state(untrack(() => initialTitle))
  let body = $state(untrack(() => initialBody))
  let summary = $state(untrack(() => initialSummary))
  let externalUrl = $state(untrack(() => initialExternalUrl))
  let tags = $state(untrack(() => initialTags))
  let mediaItems = $state<GalleryItem[]>(untrack(() => [...initialMedia]))
  let cover = $state<GalleryItem | null>(untrack(() => initialCover ?? null))
  let liveSlugConflict = $state<SlugConflict | null>(untrack(() => slugConflict))
  let galleryEmptyHint = $state(false)
  let saving = $state(false)
  let loadingUrl = $state(false)
  let posseDryRun = $state(false)
  let posseChannels = $state.raw<PosseChannelStatus[] | null>(null)
  let posseVerifying = $state(false)

  const canLoadUrl = $derived(looksLikeHttpUrl(externalUrl.trim()))
  const posseConfigured = $derived.by(() => {
    const map: Partial<Record<PosseChannelKey, boolean>> = {}
    for (const channel of posseChannels ?? []) {
      map[channel.channel] = channel.configured
    }
    return map
  })

  const meta = $derived(getContentTypeMeta(type))
  const usesExternalUrl = $derived(meta.usesExternalUrl)
  const usesGallery = $derived(meta.usesGallery)
  const showSummary = $derived(type !== "quote")
  const summaryRequired = $derived(meta.requiresSummary)
  const titleLabel = $derived(type === "quote" ? "Attribution" : "Title")
  const urlLabel = $derived(type === "video" ? "Video URL" : "Link URL")
  const bodyMinHeight = $derived(
    usesGallery
      ? "160px"
      : type === "quote"
        ? "200px"
        : usesExternalUrl
          ? "180px"
          : type === "article" || type === "code"
            ? "360px"
            : "280px",
  )
  const bodyRequired = $derived(type === "quote" || (!usesGallery && !usesExternalUrl && meta.requiresBody))
  const bodyListenForMediaPick = $derived(!usesGallery)

  onMount(() => {
    void loadPosseStatus()
    if (mode !== "create") return
    const focusId = usesExternalUrl ? "external_url" : "title"
    document.getElementById(focusId)?.focus()
  })

  function setType(next: ContentType) {
    if (next === type) return
    type = next
  }

  async function loadPosseStatus() {
    try {
      const res = await fetch("/api/dash/posse/status.json", {
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      })
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        dryRun?: boolean
        channels?: PosseChannelStatus[]
      }
      if (!res.ok || data.ok === false || !Array.isArray(data.channels)) return
      posseDryRun = !!data.dryRun
      posseChannels = data.channels
    } catch {
      // Status badges stay hidden if the check fails.
    }
  }

  function summarizePosseVerify(results: PosseVerifyResult[]): string {
    const shortLabel: Record<string, string> = {
      x: "X",
      facebook: "Facebook",
      zalo: "Zalo",
      linkedin: "LinkedIn",
    }
    return results
      .map((result) => {
        const label = shortLabel[result.channel] ?? result.channel
        if (result.skipped || /not configured/i.test(result.message)) {
          return `${label} not configured`
        }
        return result.ok ? `${label} ok` : `${label} failed`
      })
      .join(" · ")
  }

  async function onTestPosseCredentials() {
    if (saving || posseVerifying) return
    posseVerifying = true
    try {
      await toastAction(
        (async () => {
          const res = await fetch("/api/dash/posse/verify.json", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ channel: "all", mode: "check" }),
          })
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean
            error?: string
            results?: PosseVerifyResult[]
          }
          if (!res.ok || data.ok === false) {
            throw new Error(
              typeof data.error === "string" ? data.error : "Credential check failed.",
            )
          }
          const summary = summarizePosseVerify(data.results ?? [])
          return { message: summary || "Credential check complete." }
        })(),
        { loading: "Testing credentials…" },
      )
    } catch {
      // toast.promise already surfaced the error
    } finally {
      posseVerifying = false
    }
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

  async function onLoadUrl() {
    const url = externalUrl.trim()
    if (!looksLikeHttpUrl(url) || saving || loadingUrl) return

    loadingUrl = true
    try {
      const res = await fetch("/api/dash/unfurl", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ url }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        error?: string
        message?: string
        title?: string
        description?: string
        imageAsset?: {
          id: string
          url: string
          thumbnailUrl?: string | null
          previewUrl?: string
          filename?: string
          width?: number | null
          height?: number | null
        }
      }

      if (!res.ok || data.ok === false) {
        toast.error(
          typeof data.error === "string"
            ? data.error
            : typeof data.message === "string"
              ? data.message
              : "Could not load URL metadata.",
        )
        return
      }

      let filled = false

      if (!title.trim() && data.title?.trim()) {
        title = data.title.trim()
        onTitleInput()
        filled = true
      }

      if (!summary.trim() && data.description?.trim()) {
        summary = data.description.trim()
        filled = true
      }

      if (!cover && data.imageAsset?.id && data.imageAsset.url) {
        const asset = data.imageAsset
        cover = {
          id: asset.id,
          filename: asset.filename || "cover",
          cdnUrl: asset.url,
          thumbnailUrl: asset.thumbnailUrl ?? null,
          previewUrl: asset.previewUrl || asset.thumbnailUrl || asset.url,
          width: asset.width ?? null,
          height: asset.height ?? null,
        }
        filled = true
      }

      toast.success(filled ? "Loaded metadata from URL." : "Nothing new to fill from URL.")
    } catch {
      toast.error("Could not load URL metadata.")
    } finally {
      loadingUrl = false
    }
  }

  function validateBeforeSubmit(): string | null {
    if (status === "protected" && !hasPassword && !password.trim()) {
      return "Password is required for protected posts."
    }

    if (usesExternalUrl) {
      const url = externalUrl.trim()
      if (!url) {
        return type === "video" ? "Video URL is required." : "URL is required for links."
      }
      if (!looksLikeHttpUrl(url)) {
        return "Enter a valid http(s) URL."
      }
    }

    if (summaryRequired && !summary.trim()) {
      return "Summary is required."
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

  function loadingMessage(actionValue: string): string {
    if (status === "public") return "Publishing…"
    if (status === "draft") return "Saving draft…"
    return "Saving…"
  }

  async function onSubmit(event: SubmitEvent) {
    event.preventDefault()

    const error = validateBeforeSubmit()
    if (error) {
      toast.error(error)
      return
    }

    const form = event.currentTarget
    if (!(form instanceof HTMLFormElement)) return

    const formData = new FormData(form)
    const submitter = event.submitter
    if (submitter instanceof HTMLButtonElement && submitter.name) {
      formData.set(submitter.name, submitter.value)
    }

    const actionValue =
      submitter instanceof HTMLButtonElement && submitter.name === "action"
        ? submitter.value
        : "save"

    saving = true
    try {
      const data = await toastAction(
        (async () => {
          const res = await fetch(action, {
            method: "POST",
            body: formData,
            headers: { Accept: "application/json" },
            credentials: "same-origin",
          })
          const payload = (await res.json().catch(() => ({}))) as {
            ok?: boolean
            message?: string
            redirectTo?: string
            id?: string
            slugConflict?: SlugConflict
          }
          if (payload.slugConflict) {
            liveSlugConflict = payload.slugConflict
          }
          if (!res.ok || payload.ok === false) {
            throw new Error(payload.message || "Something went wrong.")
          }
          return payload as { ok: true; message: string; redirectTo?: string; id?: string }
        })(),
        { loading: loadingMessage(actionValue) },
      )

      if (data.redirectTo) {
        // Let the success toast paint before full navigation.
        await new Promise((resolve) => setTimeout(resolve, 500))
        window.location.assign(data.redirectTo)
      }
    } catch {
      // toast.promise already surfaced the error
    } finally {
      saving = false
    }
  }
</script>

<form method="post" {action} class="composer" onsubmit={onSubmit}>
  <input type="hidden" name="type" value={type} />

  {#snippet summaryField()}
    <div class="form-row">
      <label for="summary">{summaryRequired ? "Summary *" : "Summary (optional)"}</label>
      <input
        type="text"
        id="summary"
        name="summary"
        bind:value={summary}
        placeholder="Short description…"
        required={summaryRequired}
      />
    </div>
  {/snippet}

  <div class="composer__type">
    <div class="composer__type-chips" role="group" aria-label="Content type">
      {#each CONTENT_TYPE_META as ct (ct.value)}
        <button
          type="button"
          class={["composer__type-chip", type === ct.value && "composer__type-chip--active"]}
          aria-pressed={type === ct.value}
          title={ct.blurb}
          disabled={saving}
          onclick={() => setType(ct.value)}
        >
          <span aria-hidden="true">{ct.icon}</span>
          <span>{ct.label}</span>
        </button>
      {/each}
    </div>
    <p class="composer__type-hint meta">{meta.outcome}</p>
  </div>

  <div class="composer__grid">
    <div class="composer__main">
      {#if usesExternalUrl}
        <div class="form-row">
          <label for="external_url">{urlLabel} *</label>
          <div class="composer__url-row">
            <input
              type="url"
              id="external_url"
              name="external_url"
              bind:value={externalUrl}
              placeholder="https://..."
              required
              onblur={onUrlBlur}
            />
            <button
              type="button"
              data-variant="secondary"
              disabled={saving || loadingUrl || !canLoadUrl}
              onclick={onLoadUrl}
            >
              {loadingUrl ? "Loading…" : "Load"}
            </button>
          </div>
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

      {#if showSummary && summaryRequired}
        {@render summaryField()}
      {/if}

      {#if usesGallery}
        <div class="form-row">
          <ImageGalleryField
            bind:items={mediaItems}
            forceEmptyHint={galleryEmptyHint && mediaItems.length === 0}
          />
        </div>
      {/if}

      <div class="form-row">
        <MarkdownEditor
          bind:value={body}
          name="body"
          label={meta.bodyLabel}
          placeholder={meta.bodyPlaceholder}
          minHeight={bodyMinHeight}
          required={bodyRequired}
          listenForMediaPick={bodyListenForMediaPick}
        />
      </div>

      {#if showSummary && !summaryRequired}
        {@render summaryField()}
      {/if}
    </div>

    <aside class="composer__meta">
      <div class="form-row">
        <CoverImageField bind:item={cover} />
      </div>

      <div class="form-row">
        <div class="composer__sidebar-label" id="visibility-heading">Visibility</div>
        <input type="hidden" name="status" value={status} />
        <div class="composer__status-group" role="radiogroup" aria-labelledby="visibility-heading">
          <button
            type="button"
            class="composer__status-option"
            data-active={status === "public" ? "true" : undefined}
            onclick={() => (status = "public")}
          >
            <span class="status-option__radio" data-checked={status === "public" ? "true" : undefined}></span>
            <span class="status-option__content">
              <span class="status-option__title">🌐 Public</span>
              <span class="status-option__desc">Visible in feeds & search</span>
            </span>
          </button>

          <button
            type="button"
            class="composer__status-option"
            data-active={status === "unlisted" ? "true" : undefined}
            onclick={() => (status = "unlisted")}
          >
            <span class="status-option__radio" data-checked={status === "unlisted" ? "true" : undefined}></span>
            <span class="status-option__content">
              <span class="status-option__title">🔗 Unlisted</span>
              <span class="status-option__desc">Only via direct link</span>
            </span>
          </button>

          <div
            class="composer__status-option composer__status-option--protected"
            data-active={status === "protected" ? "true" : undefined}
          >
            <button
              type="button"
              class="composer__status-option-btn"
              onclick={() => (status = "protected")}
            >
              <span class="status-option__radio" data-checked={status === "protected" ? "true" : undefined}></span>
              <span class="status-option__content">
                <span class="status-option__title">🔒 Protected</span>
                <span class="status-option__desc">Password required to view</span>
              </span>
            </button>

            {#if status === "protected"}
              <div class="status-option__password-box">
                <label for="post-password" class="status-option__password-label">
                  {hasPassword ? "Password (already set)" : "Password *"}
                </label>
                <input
                  type="password"
                  id="post-password"
                  name="password"
                  bind:value={password}
                  placeholder={hasPassword ? "Leave blank to keep password" : "Enter password for post…"}
                  autocomplete="new-password"
                  required={!hasPassword}
                  class="status-option__password-input"
                />
                {#if hasPassword}
                  <span class="meta" style="font-size:0.7rem;">Password set. Enter new one only to change.</span>
                {/if}
              </div>
            {/if}
          </div>

          <button
            type="button"
            class="composer__status-option"
            data-active={status === "draft" ? "true" : undefined}
            onclick={() => (status = "draft")}
          >
            <span class="status-option__radio" data-checked={status === "draft" ? "true" : undefined}></span>
            <span class="status-option__content">
              <span class="status-option__title">📝 Draft</span>
              <span class="status-option__desc">Only you (previewable)</span>
            </span>
          </button>
        </div>
      </div>

      <div class="form-row">
        <SlugField
          initialSlug={initialSlug}
          {originalSlug}
          {excludeId}
          title={mode === "create" ? title : undefined}
          initialConflict={liveSlugConflict}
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
            <span>𝕏 (Twitter)</span>
            {#if posseConfigured.x != null}
              <span class="posse-status">{posseConfigured.x ? "ready" : "not configured"}</span>
            {/if}
          </label>
          <label class="check-label">
            <input type="checkbox" name="posse_facebook" value="1" checked={!!initialPosse.facebook} />
            <span>Facebook</span>
            {#if posseConfigured.facebook != null}
              <span class="posse-status">{posseConfigured.facebook ? "ready" : "not configured"}</span>
            {/if}
          </label>
          <label class="check-label">
            <input type="checkbox" name="posse_zalo" value="1" checked={!!initialPosse.zalo} />
            <span>Zalo OA</span>
            {#if posseConfigured.zalo != null}
              <span class="posse-status">{posseConfigured.zalo ? "ready" : "not configured"}</span>
            {/if}
          </label>
          <label class="check-label">
            <input type="checkbox" name="posse_linkedin" value="1" checked={!!initialPosse.linkedin} />
            <span>LinkedIn</span>
            {#if posseConfigured.linkedin != null}
              <span class="posse-status">{posseConfigured.linkedin ? "ready" : "not configured"}</span>
            {/if}
          </label>
        </div>
        {#if posseDryRun}
          <p class="posse-dry-run meta">
            POSSE dry-run is on — posts will not leave this server.
          </p>
        {/if}
        <div class="posse-test">
          <button
            type="button"
            data-variant="secondary"
            data-size="sm"
            disabled={saving || posseVerifying}
            onclick={onTestPosseCredentials}
          >
            {posseVerifying ? "Testing…" : "Test credentials"}
          </button>
        </div>
      </div>

      <div class="composer__submit row-actions" style="flex-direction:column; gap:8px;">
        {#if mode === "create"}
          <button type="submit" name="action" value="save" disabled={saving} style="width:100%;">
            {status === "draft" ? "📝 Save Draft" : status === "public" ? "🚀 Save & Publish" : "💾 Save Post"}
          </button>
        {:else}
          <button type="submit" name="action" value="save" disabled={saving} style="width:100%;">
            💾 Save Changes
          </button>
          {#if initialSlug}
            <a
              href={`/${initialSlug}`}
              target="_blank"
              rel="noopener noreferrer"
              class="btn"
              data-variant="ghost"
              data-size="sm"
              style="width:100%; text-align:center;"
            >
              👁️ Preview Post
            </a>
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

  .composer__url-row {
    display: flex;
    gap: 8px;
    align-items: stretch;
  }

  .composer__url-row input {
    flex: 1;
    min-width: 0;
  }

  .composer__url-row button {
    flex-shrink: 0;
    white-space: nowrap;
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

  .composer__status-group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .composer__status-option {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 8px 10px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    cursor: pointer;
    background: var(--color-surface);
    transition: all var(--press-dur) var(--press-ease);
    text-align: left;
    width: 100%;
    color: inherit;
    font-family: inherit;
  }

  .composer__status-option--protected {
    display: flex;
    flex-direction: column;
    padding: 0;
    overflow: hidden;
  }

  .composer__status-option-btn {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 8px 10px;
    border: none;
    background: transparent;
    cursor: pointer;
    text-align: left;
    width: 100%;
    color: inherit;
    font-family: inherit;
  }

  .status-option__radio {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: 2px solid var(--color-border);
    margin-top: 2px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: all 0.15s ease;
  }

  .status-option__radio[data-checked="true"] {
    border-color: var(--color-tertiary);
    background: var(--color-tertiary);
    box-shadow: inset 0 0 0 3px var(--color-surface);
  }

  .composer__status-option:hover,
  .composer__status-option-btn:hover {
    border-color: color-mix(in srgb, var(--color-tertiary) 40%, var(--color-border));
  }

  .composer__status-option[data-active="true"],
  .composer__status-option--protected[data-active="true"] {
    border-color: var(--color-tertiary);
    background: color-mix(in srgb, var(--color-tertiary) 8%, var(--color-surface));
  }

  .status-option__content {
    display: flex;
    flex-direction: column;
    gap: 1px;
    flex: 1;
  }

  .status-option__title {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--color-primary);
  }

  .status-option__desc {
    font-size: 0.72rem;
    color: var(--color-secondary);
    line-height: 1.25;
  }

  .status-option__password-box {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 10px 10px 10px;
    border-top: 1px dashed color-mix(in srgb, var(--color-tertiary) 40%, var(--color-border));
    background: color-mix(in srgb, var(--color-tertiary) 5%, var(--color-surface));
  }

  .status-option__password-label {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--color-primary);
  }

  .status-option__password-input {
    width: 100%;
    font-size: 0.82rem;
    padding: 6px 8px;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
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

  .posse-status {
    margin-left: auto;
    font-size: 0.75rem;
    color: var(--color-secondary);
    text-transform: none;
    letter-spacing: 0;
    font-weight: 400;
  }

  .posse-dry-run {
    margin: 8px 0 0;
    line-height: 1.35;
  }

  .posse-test {
    margin-top: 8px;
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
