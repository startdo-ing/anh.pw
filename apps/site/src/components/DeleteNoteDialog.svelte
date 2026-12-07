<script lang="ts">
  import { closeDialogSmoothly } from "../lib/ui/overlay"

  export type DeleteNoteChoice = "note" | "note-and-attachments"

  let {
    open = false,
    attachmentCount = 0,
    isTask = false,
    onChoose,
    onCancel,
  }: {
    open?: boolean
    attachmentCount?: number
    isTask?: boolean
    onChoose: (choice: DeleteNoteChoice) => void
    onCancel: () => void
  } = $props()

  let dialogEl = $state<HTMLDialogElement | null>(null)

  const noun = $derived(isTask ? "task" : "note")

  $effect(() => {
    const el = dialogEl
    if (!el) return
    if (open && !el.open) el.showModal()
    else if (!open && el.open) void closeDialogSmoothly(el)
  })
</script>

<dialog bind:this={dialogEl} class="delete-note-dialog" oncancel={onCancel} onclose={() => open && onCancel()}>
  <h2>Delete this {noun}?</h2>
  <p>
    It has {attachmentCount} attachment{attachmentCount === 1 ? "" : "s"}. Attachments still used
    elsewhere are never deleted.
  </p>
  <div class="actions">
    <button type="button" data-variant="danger" onclick={() => onChoose("note-and-attachments")}>
      Delete {noun} &amp; its attachments
    </button>
    <button type="button" data-variant="secondary" onclick={() => onChoose("note")}>
      Delete {noun} only
    </button>
    <button type="button" data-variant="ghost" onclick={onCancel}>Cancel</button>
  </div>
</dialog>

<style>
  .delete-note-dialog {
    margin: auto;
    max-width: min(28rem, calc(100vw - 2rem));
    padding: 1.25rem;
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 0.75rem;
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    box-shadow: var(--shadow-modal, 0 20px 25px -5px rgb(0 0 0 / 0.15));
  }
  .delete-note-dialog::backdrop {
    background: rgb(0 0 0 / 0.4);
  }
  h2 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
  }
  p {
    margin: 0 0 1rem;
    font-size: 0.875rem;
    color: var(--color-secondary, #64748b);
  }
  .actions {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  button {
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--color-border, #cbd5e1);
    border-radius: 0.5rem;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  button[data-variant="danger"] {
    background: #dc2626;
    border-color: #dc2626;
    color: #fff;
  }
  button[data-variant="ghost"] {
    border-color: transparent;
    color: var(--color-secondary, #64748b);
  }
</style>
