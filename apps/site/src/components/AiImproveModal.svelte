<script lang="ts">
  import type { ImprovedArticleResult } from "../lib/ai"
  import { toast } from "../lib/toast"

  interface Props {
    open: boolean
    currentTitle: string
    currentSummary: string
    currentBody: string
    currentSeoTitle: string
    currentSeoDescription: string
    currentTags: string
    language?: string
    onclose: () => void
    onapply: (improved: ImprovedArticleResult) => void
  }

  const {
    open,
    currentTitle,
    currentSummary,
    currentBody,
    currentSeoTitle,
    currentSeoDescription,
    currentTags,
    language = "Vietnamese",
    onclose,
    onapply,
  }: Props = $props()

  let focusPreset = $state("all")
  let customInstructions = $state("")
  let loading = $state(false)
  let result = $state<ImprovedArticleResult | null>(null)
  let activePreviewTab = $state<"metadata" | "body">("metadata")

  const PRESETS: Record<string, string> = {
    all: "Complete review: polish flow and grammar, create/refine concise summary, and optimize SEO title and description.",
    seo_only: "Focus primarily on generating high-converting summary, search-optimized SEO title (<60 chars), and meta description (<160 chars). Keep body mostly as is.",
    polish: "Focus on voice, readability, punchy prose, and fixing any awkward phrasing or typos while generating missing summary/SEO.",
    custom: "",
  }

  const wordCount = $derived(
    currentBody
      .trim()
      .split(/\s+/)
      .filter(Boolean).length,
  )

  const hasSummary = $derived(Boolean(currentSummary.trim()))
  const hasSeoTitle = $derived(Boolean(currentSeoTitle.trim()))
  const hasSeoDesc = $derived(Boolean(currentSeoDescription.trim()))

  async function onImprove() {
    if (!currentTitle.trim() && !currentBody.trim()) {
      toast.error("Please enter a title or content body before reviewing.")
      return
    }

    loading = true
    try {
      const instructions =
        focusPreset === "custom" ? customInstructions.trim() : PRESETS[focusPreset] || undefined

      const parsedTags = currentTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)

      const res = await fetch("/api/dash/ai/improve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: currentTitle,
          summary: currentSummary,
          body: currentBody,
          seoTitle: currentSeoTitle,
          seoDescription: currentSeoDescription,
          tags: parsedTags,
          language,
          instructions,
        }),
      })

      const data = await res.json()
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to review and improve article with AI.")
      }

      result = data.improved
      toast.success("Article reviewed and improved successfully!")
    } catch (err: any) {
      toast.error(err?.message || String(err))
    } finally {
      loading = false
    }
  }

  function handleApply() {
    if (!result) return
    onapply(result)
    result = null
    onclose()
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === "Escape" && !loading) {
      onclose()
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <div class="ai-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="ai-improve-title">
    <div class="ai-modal-card ai-modal-card--lg">
      <div class="ai-modal-header">
        <h3 id="ai-improve-title" class="ai-modal-title">🪄 AI Review & Improve Article</h3>
        <button
          type="button"
          class="btn-close"
          onclick={() => {
            result = null
            onclose()
          }}
          disabled={loading}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <div class="ai-modal-body">
        {#if !result}
          <!-- Pre-run inspection and focus selection -->
          <div class="status-summary-bar">
            <div class="status-pill">
              <span>Word Count:</span>
              <strong>{wordCount} words</strong>
            </div>
            <div class="status-pill">
              <span>Summary:</span>
              <span class={["badge", hasSummary ? "badge--public" : "badge--draft"]}>
                {hasSummary ? "Present 🟢" : "Missing ⚠️"}
              </span>
            </div>
            <div class="status-pill">
              <span>SEO Title:</span>
              <span class={["badge", hasSeoTitle ? "badge--public" : "badge--draft"]}>
                {hasSeoTitle ? "Present 🟢" : "Missing ⚠️"}
              </span>
            </div>
            <div class="status-pill">
              <span>SEO Description:</span>
              <span class={["badge", hasSeoDesc ? "badge--public" : "badge--draft"]}>
                {hasSeoDesc ? "Present 🟢" : "Missing ⚠️"}
              </span>
            </div>
          </div>

          <div class="form-row">
            <label for="ai-focus">Improvement Focus</label>
            <select id="ai-focus" bind:value={focusPreset} disabled={loading}>
              <option value="all">🌟 All-in-One: Polish Prose, Generate Summary & SEO Metadata</option>
              <option value="seo_only">🔍 Focus on SEO: Generate Hooky Summary & Search Metadata</option>
              <option value="polish">✍️ Prose Polish: Elevate Voice, Flow, Grammar & Clarity</option>
              <option value="custom">🎯 Custom Instructions…</option>
            </select>
          </div>

          {#if focusPreset === "custom"}
            <div class="form-row">
              <label for="ai-custom-prompt">Custom Editorial Instructions</label>
              <textarea
                id="ai-custom-prompt"
                bind:value={customInstructions}
                rows="3"
                placeholder="e.g. Make it more conversational, emphasize privacy features, check technical terms..."
                disabled={loading}
              ></textarea>
            </div>
          {/if}

          <div class="preview-callout">
            <p class="preview-callout-text">
              AI will review your current article content, fix any grammatical issues, polish flow, and
              auto-generate any missing metadata (Summary, SEO Title, SEO Description, and Tags).
            </p>
          </div>
        {:else}
          <!-- Post-run Review & Diff/Metadata view -->
          {#if result.notes?.length}
            <div class="ai-notes-box">
              <h4 class="ai-notes-title">💡 AI Editorial Suggestions:</h4>
              <ul class="ai-notes-list">
                {#each result.notes as note}
                  <li>{note}</li>
                {/each}
              </ul>
            </div>
          {/if}

          <div class="review-tabs">
            <button
              type="button"
              class={["review-tab-btn", activePreviewTab === "metadata" && "review-tab-btn--active"]}
              onclick={() => (activePreviewTab = "metadata")}
            >
              📋 Metadata & SEO
            </button>
            <button
              type="button"
              class={["review-tab-btn", activePreviewTab === "body" && "review-tab-btn--active"]}
              onclick={() => (activePreviewTab = "body")}
            >
              📄 Article Content ({result.body.split(/\s+/).filter(Boolean).length} words)
            </button>
          </div>

          {#if activePreviewTab === "metadata"}
            <div class="review-fields-grid">
              <div class="form-row">
                <label for="result-title">Improved Title</label>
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
                  <span class="field-label-text">Recommended Tags:</span>
                  <div class="tags-badge-row">
                    {#each result.tags as tag}
                      <span class="tag-badge">#{tag}</span>
                    {/each}
                  </div>
                </div>
              {/if}
            </div>
          {:else}
            <div class="form-row">
              <label for="result-body">Improved Body (Markdown)</label>
              <textarea
                id="result-body"
                class="review-body-textarea"
                bind:value={result.body}
                rows="14"
              ></textarea>
            </div>
          {/if}
        {/if}
      </div>

      <div class="ai-modal-footer">
        {#if !result}
          <button
            type="button"
            class="btn"
            data-variant="ghost"
            onclick={onclose}
            disabled={loading}
          >
            Cancel
          </button>
          <button
            type="button"
            class="btn"
            data-variant="primary"
            onclick={onImprove}
            disabled={loading || (!currentTitle.trim() && !currentBody.trim())}
          >
            {loading ? "Reviewing & Improving…" : "🪄 Review & Improve"}
          </button>
        {:else}
          <button
            type="button"
            class="btn"
            data-variant="ghost"
            onclick={() => (result = null)}
          >
            ↺ Re-run
          </button>
          <button
            type="button"
            class="btn"
            data-variant="primary"
            onclick={handleApply}
          >
            ✅ Apply to Post
          </button>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .ai-modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 999;
    background: rgba(0, 0, 0, 0.6);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--spacing-md);
  }

  .ai-modal-card {
    background: var(--color-surface, #fff);
    border: 1px solid var(--color-border, #e5e7eb);
    border-radius: var(--radius-lg, 12px);
    box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.2);
    width: 100%;
    max-width: 580px;
    max-height: 90vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .ai-modal-card--lg {
    max-width: 720px;
  }

  .ai-modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--spacing-md) var(--spacing-lg);
    border-bottom: 1px solid var(--color-border, #e5e7eb);
  }

  .ai-modal-title {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 600;
  }

  .btn-close {
    background: transparent;
    border: none;
    font-size: 1.1rem;
    cursor: pointer;
    color: var(--color-text-muted, #6b7280);
    padding: 4px 8px;
    border-radius: var(--radius-sm, 4px);
  }

  .btn-close:hover {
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

  .review-tabs {
    display: flex;
    gap: var(--spacing-xs);
    border-bottom: 1px solid var(--color-border, #e5e7eb);
    margin-bottom: var(--spacing-xs);
  }

  .review-tab-btn {
    background: transparent;
    border: none;
    border-bottom: 2px solid transparent;
    padding: 8px 14px;
    font-size: 0.88rem;
    font-weight: 500;
    color: var(--color-text-muted, #6b7280);
    cursor: pointer;
  }

  .review-tab-btn--active {
    color: var(--color-primary, #2563eb);
    border-bottom-color: var(--color-primary, #2563eb);
    font-weight: 600;
  }

  .review-fields-grid {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-sm);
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

  @media (max-width: 640px) {
    .ai-modal-backdrop {
      padding: 0;
    }

    .ai-modal-card,
    .ai-modal-card--lg {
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

    .review-tab-btn {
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
