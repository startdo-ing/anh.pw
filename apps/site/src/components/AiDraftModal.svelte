<script lang="ts">
  import { toast } from "../lib/toast"

  interface Props {
    open: boolean
    onclose: () => void
    onapply: (draft: { title: string; summary: string; body: string; tags: string[] }) => void
  }

  const { open, onclose, onapply }: Props = $props()

  let topic = $state("")
  let language = $state("Vietnamese")
  let tone = $state("Personal, authentic and clear")
  let outline = $state("")
  let loading = $state(false)

  async function onGenerate() {
    if (!topic.trim()) {
      toast.error("Please enter a topic or premise.")
      return
    }

    loading = true
    try {
      const res = await fetch("/api/dash/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: topic.trim(),
          language,
          tone,
          outline: outline.trim() || undefined,
        }),
      })

      const data = await res.json()
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to generate draft with AI.")
      }

      toast.success("AI draft generated successfully!")
      onapply(data.draft)
      onclose()
    } catch (err: any) {
      toast.error(err?.message || String(err))
    } finally {
      loading = false
    }
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === "Escape" && !loading) {
      onclose()
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <div class="ai-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="ai-modal-title">
    <div class="ai-modal-card">
      <div class="ai-modal-header">
        <h3 id="ai-modal-title" class="ai-modal-title">✨ AI Article Draft Generator</h3>
        <button
          type="button"
          class="btn-close"
          onclick={onclose}
          disabled={loading}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <div class="ai-modal-body">
        <div class="form-row">
          <label for="ai-topic">Topic or Premise *</label>
          <input
            id="ai-topic"
            type="text"
            bind:value={topic}
            placeholder="e.g. Why I rebuilt my website with Astro and Svelte 5..."
            disabled={loading}
          />
        </div>

        <div class="form-row-group">
          <div class="form-row">
            <label for="ai-language">Output Language</label>
            <select id="ai-language" bind:value={language} disabled={loading}>
              <option value="Vietnamese">🇻🇳 Vietnamese</option>
              <option value="English">🇺🇸 English</option>
              <option value="Chinese">🇨🇳 Chinese</option>
            </select>
          </div>

          <div class="form-row">
            <label for="ai-tone">Tone & Style</label>
            <select id="ai-tone" bind:value={tone} disabled={loading}>
              <option value="Personal, authentic and clear">Personal & Authentic</option>
              <option value="Technical, detailed and educational">Technical & In-depth</option>
              <option value="Tutorial, step-by-step and practical">Tutorial / Practical</option>
              <option value="Thoughtful, introspective and reflective">Reflective / Essay</option>
            </select>
          </div>
        </div>

        <div class="form-row">
          <label for="ai-outline">Outline / Rough Notes (optional)</label>
          <textarea
            id="ai-outline"
            bind:value={outline}
            rows="4"
            placeholder="Points you want to touch on, code libraries used, personal takeaways..."
            disabled={loading}
          ></textarea>
        </div>
      </div>

      <div class="ai-modal-footer">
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
          onclick={onGenerate}
          disabled={loading || !topic.trim()}
        >
          {loading ? "Generating Draft…" : "✨ Generate Draft"}
        </button>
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
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-modal);
    width: 100%;
    max-width: 600px;
    max-height: 90vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .ai-modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--spacing-md) var(--spacing-lg);
    border-bottom: 1px solid var(--color-border);
  }

  .ai-modal-title {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 600;
  }

  .btn-close {
    background: transparent;
    border: none;
    cursor: pointer;
    font-size: 1rem;
    color: var(--color-secondary);
    padding: 4px 8px;
    border-radius: var(--radius-sm);
  }
  .btn-close:hover {
    color: var(--color-primary);
  }

  .ai-modal-body {
    padding: var(--spacing-lg);
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: var(--spacing-md);
  }

  .form-row-group {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--spacing-md);
  }

  .ai-modal-footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--spacing-sm);
    padding: var(--spacing-md) var(--spacing-lg);
    border-top: 1px solid var(--color-border);
    background: var(--color-bg-subtle, transparent);
  }

  @media (max-width: 640px) {
    .ai-modal-backdrop {
      padding: 0;
    }

    .ai-modal-card {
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

    .form-row-group {
      grid-template-columns: 1fr;
    }

    .ai-modal-footer {
      padding: var(--spacing-md) var(--spacing-md) max(var(--spacing-md), env(safe-area-inset-bottom, 0px));
    }
  }
</style>
