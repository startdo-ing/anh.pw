<script lang="ts">
  import DashIcon from "./dash/DashIcon.svelte"
  import {
    Dialog,
    DialogBackdrop,
    DialogClose,
    DialogContent,
    DialogTitle,
  } from "@ui-sdk/svelte/dialog"
  import { fetchAiAction } from "../lib/ai/streamClient"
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
      const data = await fetchAiAction<{
        draft: { title: string; summary: string; body: string; tags: string[] }
      }>(
        "/api/dash/ai/generate",
        {
          topic: topic.trim(),
          language,
          tone,
          outline: outline.trim() || undefined,
        },
        { fallbackErrorMessage: "Failed to generate draft with AI." },
      )

      toast.success("AI draft generated successfully!")
      onapply(data.draft)
      onclose()
    } catch (err: any) {
      toast.error(err?.message || String(err))
    } finally {
      loading = false
    }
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
      onclose()
    }
  }}
>
  <DialogBackdrop class="ai-modal-backdrop" />
  <DialogContent class="ai-modal-card">
    <div class="ai-modal-header">
      <DialogTitle class="ai-modal-title"><DashIcon name="ai" size={17} /> Draft with AI</DialogTitle>
      <DialogClose class="btn-close" disabled={loading} aria-label="Close"><DashIcon name="close" size={16} /></DialogClose>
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
            <option value="Vietnamese">Vietnamese</option>
            <option value="English">English</option>
            <option value="Chinese">Chinese</option>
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
      <DialogClose
        class="btn"
        data-variant="ghost"
        disabled={loading}
      >
        Cancel
      </DialogClose>
      <button
        type="button"
        class="btn"
        data-variant="primary"
        onclick={onGenerate}
        disabled={loading || !topic.trim()}
      >
        {loading ? "Generating…" : "Generate draft"}
      </button>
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
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-modal);
    width: min(600px, calc(100% - 2rem));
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

  .ai-modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--spacing-md) var(--spacing-lg);
    border-bottom: 1px solid var(--color-border);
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
    cursor: pointer;
    font-size: 1rem;
    color: var(--color-secondary);
    padding: 4px 8px;
    border-radius: var(--radius-sm);
  }
  :global(.ai-modal-card .btn-close:hover) {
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
    :global(.ai-modal-card) {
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
