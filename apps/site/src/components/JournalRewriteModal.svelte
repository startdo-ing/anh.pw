<script lang="ts">
  import {
    Dialog,
    DialogBackdrop,
    DialogClose,
    DialogContent,
    DialogTitle,
  } from "@ui-sdk/svelte/dialog"
  import { onMount } from "svelte"
  import { createResizableDialog } from "../lib/ui/resizableDialog.svelte"
  import DialogMaximizeButton from "./DialogMaximizeButton.svelte"
  import DialogResizeHandles from "./DialogResizeHandles.svelte"

  interface RewriteResult {
    headline: string
    body: string
    rewriteHeadline: boolean
  }

  interface Props {
    horizon: string
    periodKey: string
    currentHeadline: string
    currentBody: string
    isEditing: boolean
    onclose: () => void
    onapply: (
      result: { headline?: string; body: string },
      options: { saveImmediately: boolean },
    ) => void | Promise<void>
  }

  const {
    horizon,
    periodKey,
    currentHeadline,
    currentBody,
    isEditing,
    onclose,
    onapply,
  }: Props = $props()

  const dialog = createResizableDialog({
    storageKey: "anh.journalRewrite.dialogSize",
    defaultW: 920,
    defaultH: 700,
    minW: 520,
    minH: 420,
  })

  let rewriteHeadline = $state(true)
  let extraInstruction = $state("")
  let loading = $state(false)
  let applying = $state(false)
  let error = $state<string | null>(null)
  let needsConsent = $state(false)
  let result = $state<RewriteResult | null>(null)

  const canRun = $derived(
    Boolean(currentBody.trim() || (rewriteHeadline && currentHeadline.trim())),
  )

  const hasResult = $derived(result !== null)

  onMount(() => {
    if (canRun) {
      void runRewrite()
    }
  })

  async function runRewrite() {
    if (loading || !canRun) return
    loading = true
    error = null
    needsConsent = false
    try {
      const res = await fetch("/api/notes/journal/rewrite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          horizon,
          periodKey,
          headline: currentHeadline,
          body: currentBody,
          rewriteHeadline,
          extraInstruction: extraInstruction.trim() || undefined,
        }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        headline?: string
        body?: string
        rewriteHeadline?: boolean
        error?: string
        message?: string
      }
      if (!res.ok || !data.ok) {
        if (res.status === 403 && data.error === "ai_private_disabled") {
          needsConsent = true
          error =
            "AI Rewrite sends your journal entry to the AI provider. Switch on “Allow AI to read my private notes” first."
        } else {
          error = data.message ?? data.error ?? "AI Rewrite is unavailable right now."
        }
        return
      }
      result = {
        headline: typeof data.headline === "string" ? data.headline : currentHeadline,
        body: typeof data.body === "string" ? data.body : currentBody,
        rewriteHeadline: Boolean(data.rewriteHeadline),
      }
    } catch {
      error = "Failed to reach AI Rewrite service."
    } finally {
      loading = false
    }
  }

  async function handleApply(saveImmediately: boolean) {
    if (!result || applying) return
    applying = true
    try {
      await onapply(
        {
          headline: result.rewriteHeadline ? result.headline : undefined,
          body: result.body,
        },
        { saveImmediately },
      )
      onclose()
    } finally {
      applying = false
    }
  }
</script>

<Dialog
  open={true}
  dismissible={!loading && !applying}
  closeOnOutsidePress={false}
  onOpenChange={(next, details) => {
    if (!next) {
      if (loading || applying) {
        details.cancel()
        return
      }
      onclose()
    }
  }}
>
  <DialogBackdrop class="jr-backdrop" />
  <DialogContent
    class="jr-modal"
    data-full={dialog.full}
    data-resizing={dialog.resizing}
    style={`--dialog-w: ${dialog.w}px; --dialog-h: ${dialog.hCss};`}
  >
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <header class="jr-header" ondblclick={dialog.handleHeaderDblClick}>
      <div class="jr-title-wrap">
        <DialogTitle class="jr-title">✨ AI Rewrite</DialogTitle>
        <a class="jr-settings-link" href="/notes/settings?section=ai">Edit prompt</a>
      </div>
      <div class="jr-header-actions">
        <DialogMaximizeButton full={dialog.full} onclick={dialog.toggleFull} />
        <DialogClose class="jr-close-btn" disabled={loading || applying} aria-label="Close">
          ✕
        </DialogClose>
      </div>
    </header>

    <div class="jr-controls">
      <label class="jr-check">
        <input type="checkbox" bind:checked={rewriteHeadline} disabled={loading || applying} />
        <span>Also rewrite headline</span>
      </label>

      <div class="jr-tweak-row">
        <input
          type="text"
          class="jr-tweak-input"
          bind:value={extraInstruction}
          disabled={loading || applying}
          maxlength="600"
          placeholder="Optional tweak for this run (e.g. shorter, keep casual tone)…"
          onkeydown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault()
              void runRewrite()
            }
          }}
        />
        <button
          type="button"
          class="jr-run-btn"
          disabled={loading || applying || !canRun}
          onclick={() => void runRewrite()}
        >
          {loading ? "Rewriting…" : hasResult ? "Regenerate" : "Rewrite"}
        </button>
      </div>
    </div>

    <div class="jr-body">
      {#if error}
        <div class="jr-error-box" role="status">
          <p>{error}</p>
          {#if needsConsent}
            <a class="jr-consent-link" href="/notes/settings?section=ai">Open AI settings</a>
          {/if}
        </div>
      {:else if loading && !result}
        <div class="jr-loading">
          <span class="jr-spinner" aria-hidden="true"></span>
          <span>Rewriting your journal entry…</span>
        </div>
      {:else if result}
        {#if result.rewriteHeadline}
          <div class="jr-headline-compare">
            <div class="jr-compare-col">
              <span class="jr-col-label">Original headline</span>
              <p class="jr-headline-text jr-headline-text--orig">
                {currentHeadline.trim() || "(No headline)"}
              </p>
            </div>
            <div class="jr-compare-col jr-compare-col--after">
              <span class="jr-col-label">Rewritten headline</span>
              <input
                type="text"
                class="jr-headline-edit"
                bind:value={result.headline}
                disabled={loading || applying}
                aria-label="Rewritten headline"
              />
            </div>
          </div>
        {/if}

        <div class="jr-body-compare">
          <div class="jr-compare-col">
            <span class="jr-col-label">Original</span>
            <pre class="jr-preview-pre">{currentBody.trim() || "(Empty)"}</pre>
          </div>
          <div class="jr-compare-col jr-compare-col--after">
            <span class="jr-col-label">Rewritten (editable)</span>
            <textarea
              class="jr-preview-textarea"
              bind:value={result.body}
              disabled={loading || applying}
              aria-label="Rewritten journal body"
            ></textarea>
          </div>
        </div>
      {/if}
    </div>

    <footer class="jr-footer">
      <button
        type="button"
        class="jr-sec-btn"
        disabled={loading || applying}
        onclick={onclose}
      >
        Cancel
      </button>
      <div class="jr-footer-right">
        {#if !isEditing}
          <button
            type="button"
            class="jr-sec-btn"
            disabled={loading || applying || !result}
            onclick={() => void handleApply(false)}
          >
            Apply to Editor
          </button>
          <button
            type="button"
            class="jr-primary-btn"
            disabled={loading || applying || !result}
            onclick={() => void handleApply(true)}
          >
            {applying ? "Saving…" : "Apply & Save"}
          </button>
        {:else}
          <button
            type="button"
            class="jr-primary-btn"
            disabled={loading || applying || !result}
            onclick={() => void handleApply(false)}
          >
            Apply to Editor
          </button>
        {/if}
      </div>
    </footer>

    <DialogResizeHandles
      full={dialog.full}
      onResizeStart={dialog.startResize}
      onResetSize={dialog.resetSize}
    />
  </DialogContent>
</Dialog>

<style>
  :global(.jr-backdrop) {
    position: fixed;
    inset: 0;
    z-index: 1200;
    background: rgba(15, 23, 42, 0.45);
    backdrop-filter: blur(2px);
  }

  :global(.jr-modal) {
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    z-index: 1201;
    width: min(var(--dialog-w, 920px), calc(100vw - 16px));
    height: min(var(--dialog-h, 700px), calc(100dvh - 16px));
    max-width: calc(100vw - 16px);
    max-height: calc(100dvh - 16px);
    display: flex;
    flex-direction: column;
    background: var(--color-surface);
    color: var(--color-primary);
    border: 1px solid var(--color-border);
    border-radius: 14px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.22);
    overflow: hidden;
  }

  :global(.jr-modal[data-full="true"]) {
    width: calc(100vw - 16px);
    height: calc(100dvh - 16px);
    max-width: none;
    max-height: none;
    border-radius: 10px;
  }

  :global(.jr-modal[data-resizing="true"]) {
    transition: none;
    user-select: none;
  }

  .jr-header {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.85rem 1.1rem;
    border-bottom: 1px solid var(--color-border);
  }

  .jr-header-actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .jr-title-wrap {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  :global(.jr-title) {
    margin: 0;
    font-size: 0.98rem;
    font-weight: 700;
    color: var(--color-primary);
  }

  .jr-settings-link {
    font-size: 0.78rem;
    color: var(--color-secondary);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .jr-settings-link:hover {
    color: var(--color-accent);
  }

  :global(.jr-close-btn) {
    border: 1px solid transparent;
    background: transparent;
    color: var(--color-secondary);
    width: 30px;
    height: 30px;
    border-radius: 7px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.9rem;
  }

  :global(.jr-close-btn:hover:not(:disabled)) {
    background: var(--color-surface-hover);
    color: var(--color-primary);
  }

  .jr-controls {
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    padding: 0.75rem 1.1rem;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-bg);
  }

  .jr-check {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.83rem;
    font-weight: 500;
    color: var(--color-primary);
    cursor: pointer;
    width: fit-content;
  }

  .jr-tweak-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .jr-tweak-input {
    flex: 1;
    min-width: 0;
    padding: 0.42rem 0.65rem;
    border-radius: 8px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.83rem;
  }

  .jr-tweak-input:focus {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
    border-color: var(--color-accent);
  }

  .jr-run-btn {
    padding: 0.42rem 0.85rem;
    border-radius: 8px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }

  .jr-run-btn:hover:not(:disabled) {
    background: var(--color-surface-hover);
  }

  .jr-run-btn:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .jr-body {
    flex: 1 1 0;
    min-height: 0;
    overflow: hidden;
    padding: 0.9rem 1.1rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .jr-loading {
    flex: 1;
    min-height: 200px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.65rem;
    color: var(--color-secondary);
    font-size: 0.9rem;
  }

  .jr-spinner {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 2px solid var(--color-border);
    border-top-color: var(--color-accent);
    animation: jr-spin 0.8s linear infinite;
  }

  @keyframes jr-spin {
    to {
      transform: rotate(360deg);
    }
  }

  .jr-error-box {
    padding: 0.85rem 1rem;
    border-radius: 10px;
    border: 1px solid color-mix(in srgb, #ef4444 35%, var(--color-border));
    background: color-mix(in srgb, #ef4444 8%, var(--color-surface));
    color: var(--color-primary);
    font-size: 0.86rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .jr-error-box p {
    margin: 0;
  }

  .jr-consent-link {
    width: fit-content;
    font-weight: 600;
    color: var(--color-accent);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .jr-headline-compare {
    flex-shrink: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 0.75rem;
  }

  .jr-body-compare {
    flex: 1 1 0;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    gap: 0.75rem;
  }

  .jr-compare-col {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    min-width: 0;
    min-height: 0;
  }

  .jr-col-label {
    flex-shrink: 0;
    font-size: 0.72rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary);
  }

  .jr-headline-text {
    margin: 0;
    padding: 0.5rem 0.65rem;
    border-radius: 8px;
    border: 1px solid var(--color-border);
    background: var(--color-bg);
    font-size: 0.86rem;
    font-weight: 600;
    color: var(--color-secondary);
    word-break: break-word;
  }

  .jr-headline-edit {
    width: 100%;
    padding: 0.5rem 0.65rem;
    border-radius: 8px;
    border: 1px solid color-mix(in srgb, var(--color-accent) 45%, var(--color-border));
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.86rem;
    font-weight: 600;
  }

  .jr-preview-pre,
  .jr-preview-textarea {
    margin: 0;
    flex: 1 1 0;
    min-height: 0;
    box-sizing: border-box;
    padding: 0.7rem 0.8rem;
    border-radius: 10px;
    border: 1px solid var(--color-border);
    font-family: inherit;
    font-size: 0.86rem;
    line-height: 1.6;
    white-space: pre-wrap;
    word-break: break-word;
    overflow-y: auto;
  }

  .jr-preview-pre {
    background: var(--color-bg);
    color: var(--color-secondary);
  }

  .jr-preview-textarea {
    width: 100%;
    resize: none;
    background: var(--color-surface);
    color: var(--color-primary);
    border-color: color-mix(in srgb, var(--color-accent) 45%, var(--color-border));
  }

  .jr-preview-textarea:focus,
  .jr-headline-edit:focus {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 35%, transparent);
    border-color: var(--color-accent);
  }

  .jr-footer {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.75rem 1.1rem;
    border-top: 1px solid var(--color-border);
    background: var(--color-bg);
  }

  .jr-footer-right {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .jr-sec-btn,
  .jr-primary-btn {
    padding: 0.45rem 0.9rem;
    border-radius: 8px;
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;
  }

  .jr-sec-btn {
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
  }

  .jr-sec-btn:hover:not(:disabled) {
    background: var(--color-surface-hover);
  }

  .jr-primary-btn {
    border: 1px solid var(--color-accent);
    background: var(--color-accent);
    color: #fff;
  }

  .jr-primary-btn:hover:not(:disabled) {
    filter: brightness(1.05);
  }

  .jr-sec-btn:disabled,
  .jr-primary-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }

  @media (max-width: 720px) {
    .jr-headline-compare,
    .jr-body-compare {
      grid-template-columns: 1fr;
    }

    .jr-body-compare {
      grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
    }
  }
</style>
