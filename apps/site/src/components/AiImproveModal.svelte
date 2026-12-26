<script lang="ts">
  import DashIcon from "./dash/DashIcon.svelte"
  import {
    Dialog,
    DialogBackdrop,
    DialogClose,
    DialogContent,
    DialogTitle,
  } from "@ui-sdk/svelte/dialog"
  import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/svelte/tabs"
  import { fetchAiAction, type AiStreamStage } from "../lib/ai/streamClient"
  import type { ImprovedArticleResult, SmartImproveFocus } from "../lib/ai/types"
  import type { ContentType } from "../lib/models/content"
  import { findMarkdownLinksInText, parseAndStripLinkDetails } from "../lib/notes/linkDetails"
  import { toast } from "../lib/toast"

  interface Props {
    open: boolean
    postType?: ContentType
    currentTitle: string
    currentSummary: string
    currentBody: string
    currentExternalUrl?: string
    currentSeoTitle: string
    currentSeoDescription: string
    currentTags: string
    hasCover?: boolean
    primaryLanguage?: string
    onclose: () => void
    onapply: (improved: ImprovedArticleResult, options?: { applyCover: boolean }) => void
  }

  const {
    open,
    postType = "article",
    currentTitle,
    currentSummary,
    currentBody,
    currentExternalUrl = "",
    currentSeoTitle,
    currentSeoDescription,
    currentTags,
    hasCover = false,
    primaryLanguage = "vi",
    onclose,
    onapply,
  }: Props = $props()

  let focusPreset = $state<SmartImproveFocus>("smart")
  let targetLanguage = $state("auto")
  let fetchLinks = $state(true)
  let captureScreenshot = $state<"auto" | "always" | "never">("auto")
  let applySuggestedCover = $state(true)
  let customInstructions = $state("")
  let loading = $state(false)
  let loadingStage = $state<AiStreamStage>("starting")
  let result = $state<ImprovedArticleResult | null>(null)
  let activePreviewTab = $state<"metadata" | "body">("metadata")

  const DIRECT_MEDIA_EXT_RE =
    /\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp|mp4|webm|mov|mp3|wav|ogg|pdf|zip|tar|gz)$/i

  const detectedUrls = $derived.by(() => {
    const out: string[] = []
    const seen = new Set<string>()
    const pushUrl = (raw: string) => {
      const trimmed = raw.trim()
      if (!trimmed) return
      try {
        const u = new URL(trimmed)
        if (u.protocol !== "http:" && u.protocol !== "https:") return
        const host = u.hostname.toLowerCase()
        if (host === "assets.anh.pw" || u.pathname.startsWith("/media/")) return
        if (DIRECT_MEDIA_EXT_RE.test(u.pathname)) return
        if (!seen.has(u.href)) {
          seen.add(u.href)
          out.push(u.href)
        }
      } catch {
        // Ignore invalid URLs
      }
    }

    pushUrl(currentExternalUrl)
    if (/^https?:\/\/\S+$/i.test(currentTitle.trim())) {
      pushUrl(currentTitle.trim())
    }
    const { cleanedMarkdown } = parseAndStripLinkDetails(currentBody)
    for (const match of findMarkdownLinksInText(cleanedMarkdown)) {
      pushUrl(match.url)
    }
    return out
  })

  const proseWordCount = $derived.by(() => {
    const { cleanedMarkdown } = parseAndStripLinkDetails(currentBody)
    const stripped = cleanedMarkdown
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
      .replace(/https?:\/\/\S+/gi, " ")
      .trim()
    return stripped ? stripped.split(/\s+/).filter(Boolean).length : 0
  })

  const wordCount = $derived(
    currentBody
      .trim()
      .split(/\s+/)
      .filter(Boolean).length,
  )

  const smartStrategyLabel = $derived.by(() => {
    if (focusPreset === "seo_only") return "Metadata and SEO only"
    if (focusPreset === "polish") return "Prose polish"
    if (detectedUrls.length > 0 && proseWordCount < 35) {
      return "Link to complete article"
    }
    if (proseWordCount < 100 || focusPreset === "expand") {
      return "Notes to complete article"
    }
    return "Polish and optimise"
  })

  const hasContent = $derived(
    Boolean(currentTitle.trim() || currentBody.trim() || currentExternalUrl.trim()),
  )
  const hasSummary = $derived(Boolean(currentSummary.trim()))
  const hasSeoTitle = $derived(Boolean(currentSeoTitle.trim()))
  const hasSeoDesc = $derived(Boolean(currentSeoDescription.trim()))

  const primaryLanguageLabel = $derived(
    primaryLanguage === "vi"
      ? "Vietnamese"
      : primaryLanguage === "en"
        ? "English"
        : primaryLanguage === "zh"
          ? "Chinese"
          : primaryLanguage.toUpperCase(),
  )

  async function onImprove() {
    if (!hasContent) {
      toast.error("Please enter a title, link URL, or content before running AI Improve.")
      return
    }

    loading = true
    loadingStage = "starting"
    try {
      const parsedTags = currentTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)

      const data = await fetchAiAction<{ improved: ImprovedArticleResult }>(
        "/api/dash/ai/improve",
        {
          type: postType,
          title: currentTitle,
          summary: currentSummary,
          body: currentBody,
          externalUrl: currentExternalUrl,
          seoTitle: currentSeoTitle,
          seoDescription: currentSeoDescription,
          tags: parsedTags,
          language: targetLanguage,
          fallbackLanguage: primaryLanguage,
          focus: focusPreset,
          instructions: focusPreset === "custom" ? customInstructions.trim() || undefined : undefined,
          fetchLinks,
          captureScreenshot,
          hasCover,
        },
        {
          onStage: (stage) => {
            loadingStage = stage
          },
          fallbackErrorMessage: "Failed to improve article with AI.",
        },
      )

      result = data.improved
      applySuggestedCover = Boolean(result.suggestedCover) && !hasCover
      activePreviewTab = result.detectedIntent === "link_showcase" || result.detectedIntent === "sparse_expand"
        ? "body"
        : "metadata"
      toast.success("AI draft & improvements ready!")
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : String(err))
    } finally {
      loading = false
    }
  }

  function handleApply() {
    if (!result) return
    onapply(result, { applyCover: applySuggestedCover })
    result = null
    onclose()
  }
</script>

<Dialog
  {open}
  dismissible={!loading}
  closeOnOutsidePress={false}
  onOpenChange={(next, details) => {
    if (!next) {
      if (loading) {
        details.cancel()
        return
      }
      result = null
      onclose()
    }
  }}
>
  <DialogBackdrop class="ai-modal-backdrop" />
  <DialogContent class="ai-modal-card ai-modal-card--lg">
    <div class="ai-modal-header">
      <DialogTitle class="ai-modal-title"><DashIcon name="wand" size={17} /> Improve with AI</DialogTitle>
      <DialogClose class="btn-close" disabled={loading} aria-label="Close"><DashIcon name="close" size={16} /></DialogClose>
    </div>

    <div class="ai-modal-body">
      {#if !result}
        <!-- Pre-run inspection and smart mode configuration -->
        <div class="status-summary-bar">
          <div class="status-pill">
            <span>Strategy:</span>
            <span class="badge badge--public">{smartStrategyLabel}</span>
          </div>
          <div class="status-pill">
            <span>Words:</span>
            <strong>{wordCount}</strong>
          </div>
          <div class="status-pill">
            <span>Links:</span>
            <strong>{detectedUrls.length}</strong>
          </div>
          <div class="status-pill">
            <span>Summary:</span>
            <span class={["badge", hasSummary ? "badge--public" : "badge--draft"]}>
              {hasSummary ? "Present" : "Missing"}
            </span>
          </div>
          <div class="status-pill">
            <span>SEO:</span>
            <span class={["badge", hasSeoTitle && hasSeoDesc ? "badge--public" : "badge--draft"]}>
              {hasSeoTitle && hasSeoDesc ? "Ready" : "Incomplete"}
            </span>
          </div>
        </div>

        <div class="form-row-grid">
          <div class="form-row">
            <label for="ai-focus">Improvement Mode</label>
            <select id="ai-focus" bind:value={focusPreset} disabled={loading}>
              <option value="smart">Smart: turn links or notes into a full article, or polish</option>
              <option value="expand">Expand notes or links into a full article</option>
              <option value="polish">Prose polish: flow, grammar and metadata</option>
              <option value="seo_only">Metadata and SEO only: the body stays as it is</option>
              <option value="custom">Custom instructions…</option>
            </select>
          </div>

          <div class="form-row">
            <label for="ai-lang">Output Language</label>
            <select id="ai-lang" bind:value={targetLanguage} disabled={loading}>
              <option value="auto">Auto (Match prose, else {primaryLanguageLabel})</option>
              <option value="Vietnamese">Vietnamese</option>
              <option value="English">English</option>
              <option value="Chinese">Chinese</option>
            </select>
          </div>
        </div>

        {#if detectedUrls.length > 0}
          <div class="links-detected-card">
            <div class="links-detected-header">
              <strong>Detected {detectedUrls.length === 1 ? "link" : `${detectedUrls.length} links`}</strong>
              <label class="inline-check">
                <input type="checkbox" bind:checked={fetchLinks} disabled={loading} />
                <span>Fetch page content & images</span>
              </label>
            </div>
            <ul class="links-detected-list">
              {#each detectedUrls as detectedUrl (detectedUrl)}
                <li>{detectedUrl}</li>
              {/each}
            </ul>
            {#if fetchLinks}
              <div class="screenshot-row">
                <label for="ai-screenshot-mode">Webpage screenshot:</label>
                <select id="ai-screenshot-mode" bind:value={captureScreenshot} disabled={loading}>
                  <option value="auto">Auto (capture if page has no usable image)</option>
                  <option value="always">Always capture desktop screenshot</option>
                  <option value="never">Never (use page images only)</option>
                </select>
              </div>
            {/if}
          </div>
        {/if}

        {#if focusPreset === "custom"}
          <div class="form-row">
            <label for="ai-custom-prompt">Custom Editorial Instructions</label>
            <textarea
              id="ai-custom-prompt"
              bind:value={customInstructions}
              rows="3"
              placeholder="e.g. Introduce this tool for Vietnamese developers, highlight pricing and pros/cons..."
              disabled={loading}
            ></textarea>
          </div>
        {/if}

        <div class="preview-callout">
          <p class="preview-callout-text">
            {#if detectedUrls.length > 0 && fetchLinks}
              AI will fetch the linked page(s), extract readable context, images (or capture a screenshot if needed),
              and build a complete {postType} with title, summary, structured body, SEO metadata, tags, and cover image.
            {:else}
              AI will transform your current draft/notes into a complete, well-structured {postType} with title,
              summary, SEO metadata, and tags.
            {/if}
          </p>
        </div>
      {:else}
        <!-- Post-run Review & Diff/Metadata view -->
        {#if result.sources?.length}
          <div class="sources-box">
            <div class="sources-title">Researched sources</div>
            <div class="sources-list">
              {#each result.sources as src (src.url)}
                <div class="source-chip">
                  <span class={["badge", src.fetched ? "badge--public" : "badge--draft"]}>
                    {src.fetched ? "Fetched" : "Fallback"}
                  </span>
                  <span class="source-name" title={src.url}>{src.title || src.siteName || src.url}</span>
                  {#if src.imageCount > 0}
                    <span class="source-meta"><DashIcon name="media" size={12} /> {src.imageCount}</span>
                  {/if}
                  {#if src.screenshotUsed}
                    <span class="source-meta">Screenshot</span>
                  {/if}
                </div>
              {/each}
            </div>
          </div>
        {/if}

        {#if result.notes?.length}
          <div class="ai-notes-box">
            <h4 class="ai-notes-title">Editorial notes</h4>
            <ul class="ai-notes-list">
              {#each result.notes as note, index (index)}
                <li>{note}</li>
              {/each}
            </ul>
          </div>
        {/if}

        <Tabs bind:value={activePreviewTab}>
          <TabsList class="review-tabs" aria-label="Improved article preview">
            <TabsTab value="metadata" class="review-tab-btn">
              Metadata, cover and SEO
            </TabsTab>
            <TabsTab value="body" class="review-tab-btn">
              Content ({result.body.split(/\s+/).filter(Boolean).length} words)
            </TabsTab>
          </TabsList>

          <TabsPanel value="metadata">
            <div class="review-fields-grid">
              {#if result.suggestedCover}
                <div class="suggested-cover-card">
                  <img
                    src={result.suggestedCover.previewUrl || result.suggestedCover.url}
                    alt="Suggested cover preview"
                    class="suggested-cover-thumb"
                  />
                  <div class="suggested-cover-info">
                    <div class="suggested-cover-name">{result.suggestedCover.filename}</div>
                    {#if result.suggestedCover.width && result.suggestedCover.height}
                      <div class="suggested-cover-dims">
                        {result.suggestedCover.width}×{result.suggestedCover.height}px
                      </div>
                    {/if}
                    <label class="inline-check">
                      <input type="checkbox" bind:checked={applySuggestedCover} />
                      <span>
                        {hasCover ? "Replace current cover image with this" : "Set as Post Cover Image"}
                      </span>
                    </label>
                  </div>
                </div>
              {/if}

              <div class="form-row">
                <label for="result-title">Title</label>
                <input id="result-title" type="text" bind:value={result.title} />
              </div>

              <div class="form-row">
                <label for="result-summary">Summary</label>
                <textarea id="result-summary" bind:value={result.summary} rows="2"></textarea>
              </div>

              <div class="form-row">
                <label for="result-seo-title">SEO Title ({result.seoTitle?.length ?? 0}/60 chars)</label>
                <input id="result-seo-title" type="text" bind:value={result.seoTitle} />
              </div>

              <div class="form-row">
                <label for="result-seo-desc">SEO Description ({result.seoDescription?.length ?? 0}/160 chars)</label>
                <textarea id="result-seo-desc" bind:value={result.seoDescription} rows="2"></textarea>
              </div>

              {#if result.tags?.length}
                <div class="form-row">
                  <span class="field-label-text">Tags:</span>
                  <div class="tags-badge-row">
                    {#each result.tags as tag (tag)}
                      <span class="tag-badge">#{tag}</span>
                    {/each}
                  </div>
                </div>
              {/if}
            </div>
          </TabsPanel>

          <TabsPanel value="body">
            <div class="form-row">
              <label for="result-body">Improved Body (Markdown)</label>
              <textarea
                id="result-body"
                class="review-body-textarea"
                bind:value={result.body}
                rows="14"
              ></textarea>
            </div>
            {#if result.importedMedia?.length}
              <div class="imported-media-strip">
                <span class="field-label-text">Extracted Media ({result.importedMedia.length}):</span>
                <div class="imported-media-thumbs">
                  {#each result.importedMedia as media (media.id)}
                    <a
                      href={media.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="imported-media-item"
                      title={media.alt || media.filename}
                    >
                      <img src={media.previewUrl || media.url} alt={media.alt || media.filename} />
                    </a>
                  {/each}
                </div>
              </div>
            {/if}
          </TabsPanel>
        </Tabs>
      {/if}
    </div>

    <div class="ai-modal-footer">
      {#if !result}
        <DialogClose class="btn" data-variant="ghost" disabled={loading}>
          Cancel
        </DialogClose>
        <button
          type="button"
          class="btn"
          data-variant="primary"
          onclick={onImprove}
          disabled={loading || !hasContent}
        >
          {loading
            ? loadingStage === "researching"
              ? "Fetching Linked Pages & Media…"
              : loadingStage === "generating"
                ? "Generating AI Draft…"
                : detectedUrls.length > 0 && fetchLinks
                  ? "Researching Links & Drafting…"
                  : "Improving with AI…"
            : "Run"}
        </button>
      {:else}
        <button
          type="button"
          class="btn"
          data-variant="ghost"
          onclick={() => (result = null)}
        >
          <DashIcon name="refresh" size={14} /> Run again
        </button>
        <button
          type="button"
          class="btn"
          data-variant="primary"
          onclick={handleApply}
        >
          <DashIcon name="check" size={14} /> Apply to post
        </button>
      {/if}
    </div>
  </DialogContent>
</Dialog>

<style>
  :global(.ai-modal-backdrop) {
    z-index: 999;
    background: rgba(0, 0, 0, 0.6);
    backdrop-filter: blur(4px);
    transition: opacity 200ms var(--ease-out);
  }

  :global(.ai-modal-backdrop[data-starting-style]),
  :global(.ai-modal-backdrop[data-ending-style]) {
    opacity: 0;
  }

  :global(.ai-modal-card) {
    z-index: 1000;
    background: var(--color-surface, #fff);
    border: 1px solid var(--color-border, #e5e7eb);
    border-radius: var(--radius-lg, 12px);
    box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.2);
    width: min(580px, calc(100% - 2rem));
    max-height: 90vh;
    padding: 0;
    gap: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    transition:
      opacity 220ms var(--ease-out),
      transform 220ms var(--ease-out);
  }

  :global(.ai-modal-card[data-starting-style]),
  :global(.ai-modal-card[data-ending-style]) {
    opacity: 0;
    transform: scale(0.96);
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.ai-modal-backdrop),
    :global(.ai-modal-card) {
      transition: opacity 120ms ease;
    }
    :global(.ai-modal-card[data-starting-style]),
    :global(.ai-modal-card[data-ending-style]) {
      transform: none;
    }
  }

  :global(.ai-modal-card--lg) {
    width: min(740px, calc(100% - 2rem));
  }

  .ai-modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--spacing-md) var(--spacing-lg);
    border-bottom: 1px solid var(--color-border, #e5e7eb);
  }

  :global(.ai-modal-title) {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font-size: 1.05rem;
    font-weight: 650;
    letter-spacing: -0.01em;
  }

  :global(.ai-modal-card .btn-close) {
    height: auto;
    background: transparent;
    border: none;
    font-size: 1.1rem;
    cursor: pointer;
    color: var(--color-text-muted, #6b7280);
    padding: 4px 8px;
    border-radius: var(--radius-sm, 4px);
  }

  :global(.ai-modal-card .btn-close:hover) {
    color: var(--color-text, #111827);
    background: var(--color-surface-hover, #f3f4f6);
  }

  .ai-modal-body {
    padding: var(--spacing-lg);
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: var(--spacing-md);
  }

  .ai-modal-footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--spacing-sm);
    padding: var(--spacing-md) var(--spacing-lg);
    border-top: 1px solid var(--color-border, #e5e7eb);
    background: var(--color-surface-alt, #fafafa);
  }

  .status-summary-bar {
    display: flex;
    flex-wrap: wrap;
    gap: var(--spacing-sm);
    padding: var(--spacing-sm) var(--spacing-md);
    background: var(--color-surface-alt, #f9fafb);
    border: 1px solid var(--color-border, #e5e7eb);
    border-radius: var(--radius-md, 8px);
    font-size: 0.82rem;
  }

  .status-pill {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .form-row-grid {
    display: grid;
    grid-template-columns: 1.3fr 1fr;
    gap: var(--spacing-md);
  }

  .links-detected-card {
    background: var(--color-surface-alt, #f9fafb);
    border: 1px solid var(--color-border, #e5e7eb);
    border-radius: var(--radius-md, 8px);
    padding: var(--spacing-sm) var(--spacing-md);
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 0.84rem;
  }

  .links-detected-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-sm);
    flex-wrap: wrap;
  }

  .links-detected-list {
    margin: 0;
    padding-left: 1.1rem;
    font-size: 0.8rem;
    color: var(--color-text-muted, #4b5563);
    word-break: break-all;
  }

  .screenshot-row {
    display: flex;
    align-items: center;
    gap: var(--spacing-sm);
    flex-wrap: wrap;
    font-size: 0.8rem;
  }

  .screenshot-row select {
    flex: 1;
    min-width: 220px;
  }

  .inline-check {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.82rem;
    cursor: pointer;
    user-select: none;
  }

  .preview-callout {
    background: var(--color-primary-subtle, #eff6ff);
    border: 1px solid var(--color-primary-border, #bfdbfe);
    border-radius: var(--radius-md, 8px);
    padding: var(--spacing-sm) var(--spacing-md);
  }

  .preview-callout-text {
    margin: 0;
    font-size: 0.85rem;
    color: var(--color-primary-text, #1e40af);
    line-height: 1.45;
  }

  .sources-box {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: var(--spacing-sm) var(--spacing-md);
    background: var(--color-surface-alt, #f9fafb);
    border: 1px solid var(--color-border, #e5e7eb);
    border-radius: var(--radius-md, 8px);
  }

  .sources-title {
    font-size: 0.82rem;
    font-weight: 600;
  }

  .sources-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .source-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.78rem;
    padding: 3px 8px;
    border-radius: var(--radius-sm, 6px);
    border: 1px solid var(--color-border, #e5e7eb);
    background: var(--color-surface, #fff);
    max-width: 100%;
  }

  .source-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 280px;
  }

  .source-meta {
    color: var(--color-text-muted, #6b7280);
    font-size: 0.74rem;
  }

  .ai-notes-box {
    background: #fefce8;
    border: 1px solid #fef08a;
    border-radius: var(--radius-md, 8px);
    padding: var(--spacing-sm) var(--spacing-md);
  }

  .ai-notes-title {
    margin: 0 0 6px 0;
    font-size: 0.88rem;
    font-weight: 600;
    color: #854d0e;
  }

  .ai-notes-list {
    margin: 0;
    padding-left: 1.2rem;
    font-size: 0.83rem;
    color: #713f12;
    line-height: 1.4;
  }

  :global(.review-tabs) {
    display: flex;
    gap: var(--spacing-xs);
    border-bottom: 1px solid var(--color-border, #e5e7eb);
    margin-bottom: var(--spacing-xs);
  }

  :global(.review-tab-btn) {
    height: auto;
    background: transparent;
    border: none;
    border-bottom: 2px solid transparent;
    padding: 8px 14px;
    font-size: 0.88rem;
    font-weight: 500;
    color: var(--color-text-muted, #6b7280);
    cursor: pointer;
  }

  :global(.review-tab-btn[data-selected]) {
    color: var(--color-primary, #2563eb);
    border-bottom-color: var(--color-primary, #2563eb);
    font-weight: 600;
  }

  .review-fields-grid {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-sm);
  }

  .suggested-cover-card {
    display: flex;
    align-items: center;
    gap: var(--spacing-md);
    padding: var(--spacing-sm) var(--spacing-md);
    border: 1px solid var(--color-border, #e5e7eb);
    border-radius: var(--radius-md, 8px);
    background: var(--color-surface-alt, #f9fafb);
  }

  .suggested-cover-thumb {
    width: 96px;
    height: 60px;
    object-fit: cover;
    border-radius: var(--radius-sm, 4px);
    border: 1px solid var(--color-border, #e5e7eb);
    flex-shrink: 0;
  }

  .suggested-cover-info {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .suggested-cover-name {
    font-size: 0.82rem;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .suggested-cover-dims {
    font-size: 0.74rem;
    color: var(--color-text-muted, #6b7280);
  }

  .field-label-text {
    font-size: 0.82rem;
    font-weight: 500;
    color: var(--color-text-muted, #6b7280);
    margin-bottom: 4px;
    display: block;
  }

  .tags-badge-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .tag-badge {
    display: inline-block;
    background: var(--color-surface-alt, #f3f4f6);
    border: 1px solid var(--color-border, #e5e7eb);
    border-radius: var(--radius-sm, 4px);
    padding: 2px 8px;
    font-size: 0.8rem;
    font-weight: 500;
    color: var(--color-text, #111827);
  }

  .review-body-textarea {
    font-family: var(--font-mono, monospace);
    font-size: 0.85rem;
    line-height: 1.5;
  }

  .imported-media-strip {
    margin-top: var(--spacing-sm);
  }

  .imported-media-thumbs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .imported-media-item {
    display: block;
    width: 72px;
    height: 48px;
    border-radius: var(--radius-sm, 4px);
    overflow: hidden;
    border: 1px solid var(--color-border, #e5e7eb);
  }

  .imported-media-item img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  @media (max-width: 640px) {
    :global(.ai-modal-card),
    :global(.ai-modal-card--lg) {
      width: 100%;
      max-width: 100%;
      height: 100%;
      max-height: 100dvh;
      border: none;
      border-radius: 0;
    }

    .ai-modal-header {
      padding: max(var(--spacing-md), env(safe-area-inset-top, 0px)) var(--spacing-md) var(--spacing-md);
    }

    .ai-modal-body {
      flex: 1 1 auto;
      min-height: 0;
      padding: var(--spacing-md);
      overscroll-behavior: contain;
    }

    .form-row-grid {
      grid-template-columns: 1fr;
    }

    :global(.review-tab-btn) {
      flex: 1;
      padding: 8px 6px;
      font-size: 0.8rem;
    }

    .ai-modal-footer {
      padding: var(--spacing-md) var(--spacing-md) max(var(--spacing-md), env(safe-area-inset-bottom, 0px));
      flex-wrap: wrap;
    }
  }
</style>
