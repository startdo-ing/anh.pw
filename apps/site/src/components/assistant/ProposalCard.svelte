<!--
  A change the assistant wants to make, in plain words. While it is pending the
  owner confirms or declines; once it ran, the card shows the result and Undo.
-->
<script lang="ts">
  import { sourceHref } from "../../lib/assistant/answer"
  import type { ProposalDto, ThreadActionDto } from "../../lib/assistant/types"
  import type { Messages } from "../../lib/i18n"
  import AssistantIcon from "./AssistantIcon.svelte"

  interface Props {
    proposal: ProposalDto
    /** The action-log entry once the change ran. */
    action: ThreadActionDto | null
    messages: Messages
    onConfirm(id: string): Promise<void>
    onDecline(id: string): Promise<void>
    onUndo(actionId: string): Promise<void>
    onOpenNote(id: string): void
  }

  const { proposal, action, messages, onConfirm, onDecline, onUndo, onOpenNote }: Props = $props()

  let busy = $state<"confirm" | "decline" | "undo" | null>(null)

  const catalogue = $derived(messages as unknown as Record<string, string | undefined>)
  const title = $derived(
    catalogue[`assistant.proposal.${proposal.tool}`] ?? messages["assistant.proposal.other"],
  )
  const reason = $derived(
    proposal.preview.reason === "untrusted"
      ? messages["assistant.proposal.reason.untrusted"]
      : proposal.preview.reason === "suggestion"
        ? messages["assistant.proposal.reason.suggestion"]
        : "",
  )

  function label(key: string): string {
    return catalogue[`assistant.field.${key}`] ?? key
  }

  /** Known values ("high", "to do", "on track") in the owner's language; anything else as it is. */
  function value(raw: string): string {
    const slug = raw.trim().toLowerCase().replace(/\s+/g, "_")
    return /^[a-z_]{2,24}$/.test(slug) ? (catalogue[`assistant.value.${slug}`] ?? raw) : raw
  }

  async function run(kind: "confirm" | "decline" | "undo") {
    if (busy) return
    busy = kind
    try {
      if (kind === "confirm") await onConfirm(proposal.id)
      else if (kind === "decline") await onDecline(proposal.id)
      else if (action) await onUndo(action.id)
    } finally {
      busy = null
    }
  }

  function openTarget(event: MouseEvent) {
    const target = proposal.preview.target
    if (!target || target.type !== "note") return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
    event.preventDefault()
    onOpenNote(target.id)
  }
</script>

<section
  class="proposal"
  data-status={proposal.status}
  data-proposal-id={proposal.id}
  aria-label={title}
>
  <header class="proposal__head">
    <h4 class="proposal__title">{title}</h4>
    {#if proposal.status === "pending"}
      <span class="proposal__badge">{messages["assistant.proposal.pending"]}</span>
    {:else if proposal.status === "confirmed"}
      <span class="proposal__badge proposal__badge--done">
        <AssistantIcon name={action?.status === "undone" ? "undo" : "check"} size={13} />
        {action?.status === "undone"
          ? messages["assistant.undone"]
          : messages["assistant.proposal.confirmed"]}
      </span>
    {:else if proposal.status === "failed"}
      <span class="proposal__badge proposal__badge--failed">
        {messages["assistant.proposal.failed"]}
      </span>
    {/if}
  </header>

  <dl class="proposal__fields">
    {#each proposal.preview.fields as field (field.key)}
      <div class="proposal__field">
        <dt>{label(field.key)}</dt>
        <dd>
          <span class="proposal__value">{value(field.value)}</span>
          {#if field.from !== undefined}
            <span class="proposal__was">
              {messages["assistant.proposal.was"].replace("{value}", value(field.from))}
            </span>
          {/if}
        </dd>
      </div>
    {/each}
  </dl>

  {#if reason && proposal.status === "pending"}
    <p class="proposal__note">{reason}</p>
  {/if}
  {#if proposal.status === "declined"}
    <p class="proposal__note">{messages["assistant.proposal.declined"]}</p>
  {/if}
  {#if proposal.status === "failed" && proposal.error}
    <p class="proposal__note proposal__note--error" role="alert">
      {messages["assistant.proposal.failedReason"].replace("{reason}", proposal.error)}
    </p>
  {/if}
  {#if action?.status === "undo_failed" && action.undoError}
    <p class="proposal__note proposal__note--error" role="alert">
      {messages["assistant.undoRefused"].replace("{reason}", action.undoError)}
    </p>
  {/if}

  {#if proposal.status === "pending"}
    <div class="proposal__actions">
      <button
        type="button"
        class="proposal__btn proposal__btn--primary"
        data-action="confirm"
        disabled={busy !== null}
        onclick={() => void run("confirm")}
      >
        <AssistantIcon name="check" size={15} />
        {busy === "confirm"
          ? messages["assistant.proposal.confirming"]
          : messages["assistant.proposal.confirm"]}
      </button>
      <button
        type="button"
        class="proposal__btn"
        data-action="decline"
        disabled={busy !== null}
        onclick={() => void run("decline")}
      >
        {messages["assistant.proposal.decline"]}
      </button>
    </div>
  {:else if proposal.status === "confirmed"}
    <div class="proposal__actions">
      {#if action && action.status !== "undone"}
        <button
          type="button"
          class="proposal__btn"
          data-action="undo"
          disabled={busy !== null}
          onclick={() => void run("undo")}
        >
          <AssistantIcon name="undo" size={15} />
          {busy === "undo" ? messages["assistant.undoing"] : messages["assistant.undo"]}
        </button>
      {/if}
      {#if proposal.preview.target && action?.status !== "undone"}
        <a
          class="proposal__btn proposal__btn--link"
          href={sourceHref(proposal.preview.target)}
          onclick={openTarget}
        >
          {messages["assistant.proposal.open"]}
          <AssistantIcon name="arrow" size={14} />
        </a>
      {/if}
    </div>
  {/if}
</section>

<style>
  .proposal {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding: 0.85rem 0.95rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
    box-shadow: var(--shadow-card);
    animation: proposal-in var(--duration-modal, 220ms) var(--ease-out) both;
  }

  .proposal[data-status="declined"],
  .proposal[data-status="failed"] {
    background: var(--color-surface-subtle);
    box-shadow: none;
    border-color: var(--color-border);
  }

  @keyframes proposal-in {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
  }

  .proposal__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .proposal__title {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 700;
    color: var(--color-primary);
  }

  .proposal__badge {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.15rem 0.5rem;
    border-radius: 999px;
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
    font-size: 0.72rem;
    font-weight: 700;
    white-space: nowrap;
  }

  .proposal__badge--done {
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }

  .proposal__badge--failed {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }

  .proposal__fields {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .proposal__field {
    display: grid;
    grid-template-columns: minmax(5.5rem, 8.5rem) minmax(0, 1fr);
    gap: 0.6rem;
    font-size: 0.88rem;
    line-height: 1.45;
  }

  .proposal__field dt {
    color: var(--color-secondary);
  }

  .proposal__field dd {
    margin: 0;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.15rem 0.5rem;
    overflow-wrap: anywhere;
  }

  .proposal__value {
    font-weight: 600;
    color: var(--color-primary);
    white-space: pre-wrap;
  }

  .proposal__was {
    color: var(--color-secondary);
    font-size: 0.82rem;
    text-decoration: line-through;
    text-decoration-color: color-mix(in oklab, var(--color-secondary) 55%, transparent);
  }

  .proposal__note {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.45;
    color: var(--color-secondary);
  }

  .proposal__note--error {
    color: var(--color-accent-rose);
  }

  .proposal__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .proposal__btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    min-height: 40px;
    padding: 0 0.9rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.86rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    transition:
      background var(--duration-ui, 180ms) var(--ease-out),
      transform var(--duration-press, 140ms) var(--ease-out);
  }

  .proposal__btn:hover:not(:disabled) {
    background: var(--color-surface-hover);
  }

  .proposal__btn:active:not(:disabled) {
    transform: scale(0.97);
  }

  .proposal__btn:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .proposal__btn--primary {
    border-color: var(--color-tertiary);
    background: var(--color-tertiary);
    color: var(--color-on-primary);
  }

  .proposal__btn--primary:hover:not(:disabled) {
    background: var(--color-tertiary-hover);
  }

  .proposal__btn--link {
    border-color: transparent;
    background: transparent;
    color: var(--color-secondary);
  }

  .proposal__btn:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  @container (max-width: 420px) {
    .proposal__field {
      grid-template-columns: 1fr;
      gap: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .proposal {
      animation: none;
    }
    .proposal__btn {
      transition: none;
    }
    .proposal__btn:active:not(:disabled) {
      transform: none;
    }
  }
</style>
