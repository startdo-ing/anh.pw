<!--
  One turn of a conversation: the owner's message, what the assistant looked at
  (quietly), the changes it proposed or made, and its answer.
-->
<script lang="ts">
  import type { ThreadTurnDto } from "../../lib/assistant/types"
  import type { Messages } from "../../lib/i18n"
  import AssistantAnswer from "./AssistantAnswer.svelte"
  import AssistantIcon from "./AssistantIcon.svelte"
  import ProposalCard from "./ProposalCard.svelte"

  interface Props {
    turn: ThreadTurnDto
    /** The turn is still running: `liveTools` are the tools called so far. */
    pending?: boolean
    liveTools?: string[]
    messages: Messages
    onConfirm(id: string): Promise<void>
    onDecline(id: string): Promise<void>
    onUndo(actionId: string): Promise<void>
    onRetry(question: string): void
    onOpenNote(id: string): void
  }

  const {
    turn,
    pending = false,
    liveTools = [],
    messages,
    onConfirm,
    onDecline,
    onUndo,
    onRetry,
    onOpenNote,
  }: Props = $props()

  let undoing = $state<string | null>(null)

  const catalogue = $derived(messages as unknown as Record<string, string | undefined>)

  function toolLabel(tool: string): string {
    return catalogue[`assistant.tool.${tool}`] ?? messages["assistant.tool.other"]
  }

  /**
   * What the finished turn looked at: the lookups (changes show as cards instead),
   * distinct, in the order they first ran, with how often and whether one failed.
   */
  const steps = $derived.by(() => {
    const seen = new Map<string, { tool: string; label: string; count: number; failed: boolean }>()
    for (const step of turn.steps) {
      const label = catalogue[`assistant.looked.${step.tool}`]
      if (!label) continue
      const entry = seen.get(step.tool)
      if (entry) {
        entry.count += 1
        entry.failed = entry.failed || step.failed
      } else {
        seen.set(step.tool, { tool: step.tool, label, count: 1, failed: step.failed })
      }
    }
    return [...seen.values()]
  })

  const currentTool = $derived(pending && liveTools.length > 0 ? liveTools[liveTools.length - 1] : "")

  /** Changes that ran without a confirm card ("ask before changing" is off). */
  const directActions = $derived(
    turn.actions.filter(
      (action) => !turn.proposals.some((proposal) => proposal.actionId === action.id),
    ),
  )

  const errorText = $derived.by(() => {
    const code = turn.answer?.error
    if (!code) return ""
    return catalogue[`assistant.error.${code}`] ?? messages["assistant.error.failed"]
  })

  async function undo(actionId: string) {
    if (undoing) return
    undoing = actionId
    try {
      await onUndo(actionId)
    } finally {
      undoing = null
    }
  }
</script>

<article class="turn" data-turn-id={turn.id} data-pending={pending ? "true" : undefined}>
  <div class="turn__question">
    <span class="turn__sr">{messages["assistant.thread.you"]}</span>
    <p>{turn.question}</p>
  </div>

  <div class="turn__reply">
    <span class="turn__sr">{messages["assistant.thread.assistant"]}</span>

    {#if steps.length > 0 && !pending}
      <p class="turn__steps">
        <span class="turn__steps-label">{messages["assistant.steps.label"]}</span>
        {#each steps as step (step.tool)}
          <span class="turn__step" data-failed={step.failed ? "true" : undefined}>
            {step.label}{#if step.count > 1}&nbsp;×{step.count}{/if}{#if step.failed}
              · {messages["assistant.steps.failed"]}{/if}
          </span>
        {/each}
      </p>
    {/if}

    {#each turn.proposals as proposal (proposal.id)}
      <ProposalCard
        {proposal}
        action={turn.actions.find((action) => action.id === proposal.actionId) ?? null}
        {messages}
        {onConfirm}
        {onDecline}
        {onUndo}
        {onOpenNote}
      />
    {/each}

    {#each directActions as action (action.id)}
      <div class="turn__action" data-status={action.status} data-action-id={action.id}>
        <span class="turn__action-icon">
          <AssistantIcon name={action.status === "undone" ? "undo" : "check"} size={15} />
        </span>
        <div class="turn__action-text">
          <p>{action.summary}</p>
          {#if action.status === "undone"}
            <p class="turn__action-meta">{messages["assistant.undone"]}</p>
          {:else if action.status === "undo_failed" && action.undoError}
            <p class="turn__action-meta turn__action-meta--error" role="alert">
              {messages["assistant.undoRefused"].replace("{reason}", action.undoError)}
            </p>
          {/if}
        </div>
        {#if action.status !== "undone"}
          <button
            type="button"
            class="turn__btn"
            data-action="undo"
            disabled={undoing !== null}
            onclick={() => void undo(action.id)}
          >
            <AssistantIcon name="undo" size={15} />
            {undoing === action.id ? messages["assistant.undoing"] : messages["assistant.undo"]}
          </button>
        {/if}
      </div>
    {/each}

    {#if pending}
      <p class="turn__working" role="status" aria-live="polite">
        <span class="turn__dots" aria-hidden="true"><i></i><i></i><i></i></span>
        {currentTool ? `${toolLabel(currentTool)}…` : messages["assistant.working"]}
      </p>
    {:else if turn.answer?.error}
      <div class="turn__error" role="alert">
        <span class="turn__error-icon"><AssistantIcon name="alert" size={16} /></span>
        <p>{errorText}</p>
        <button type="button" class="turn__btn" onclick={() => onRetry(turn.question)}>
          {messages["assistant.retry"]}
        </button>
      </div>
    {:else if turn.answer?.stopped}
      <p class="turn__muted">{messages["assistant.stopped"]}</p>
    {:else if turn.answer?.content}
      <AssistantAnswer
        content={turn.answer.content}
        sources={turn.answer.sources}
        {messages}
        {onOpenNote}
      />
    {:else if !turn.answer && turn.proposals.length === 0 && directActions.length === 0}
      <p class="turn__muted">{messages["assistant.stopped"]}</p>
    {/if}
  </div>
</article>

<style>
  .turn {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    container-type: inline-size;
  }

  .turn__sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .turn__question {
    align-self: flex-end;
    max-width: min(34rem, 88%);
    padding: 0.6rem 0.85rem;
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface-active);
    color: var(--color-primary);
  }

  .turn__question p {
    margin: 0;
    font-size: 0.95rem;
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .turn__reply {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    min-width: 0;
  }

  .turn__steps {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.4rem;
    font-size: 0.78rem;
    color: var(--color-secondary);
  }

  .turn__steps-label {
    font-weight: 700;
  }

  .turn__step {
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    background: var(--color-surface-hover);
    white-space: nowrap;
  }

  .turn__step[data-failed="true"] {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }

  .turn__working,
  .turn__muted {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.88rem;
    color: var(--color-secondary);
  }

  .turn__dots {
    display: inline-flex;
    gap: 3px;
  }

  .turn__dots i {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: currentColor;
    animation: turn-dot 1.1s ease-in-out infinite;
  }

  .turn__dots i:nth-child(2) {
    animation-delay: 0.15s;
  }

  .turn__dots i:nth-child(3) {
    animation-delay: 0.3s;
  }

  @keyframes turn-dot {
    0%,
    60%,
    100% {
      opacity: 0.3;
      transform: translateY(0);
    }
    30% {
      opacity: 1;
      transform: translateY(-2px);
    }
  }

  .turn__action,
  .turn__error {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.6rem 0.75rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
  }

  .turn__action-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 1.7rem;
    height: 1.7rem;
    border-radius: 50%;
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }

  .turn__action[data-status="undone"] .turn__action-icon {
    background: var(--color-surface-hover);
    color: var(--color-secondary);
  }

  .turn__action-text {
    flex: 1;
    min-width: 0;
  }

  .turn__action-text p,
  .turn__error p {
    margin: 0;
    font-size: 0.88rem;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }

  .turn__error p {
    flex: 1;
    min-width: 0;
  }

  .turn__action-meta {
    color: var(--color-secondary);
    font-size: 0.8rem !important;
  }

  .turn__action-meta--error,
  .turn__error-icon {
    color: var(--color-accent-rose);
  }

  .turn__error {
    background: var(--color-accent-rose-soft);
    border-color: color-mix(in oklab, var(--color-accent-rose) 25%, transparent);
  }

  .turn__error-icon {
    display: inline-flex;
    flex-shrink: 0;
  }

  .turn__btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    flex-shrink: 0;
    min-height: 40px;
    padding: 0 0.8rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;
  }

  .turn__btn:hover:not(:disabled) {
    background: var(--color-surface-hover);
  }

  .turn__btn:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .turn__btn:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  @container (max-width: 420px) {
    .turn__action,
    .turn__error {
      flex-wrap: wrap;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .turn__dots i {
      animation: none;
      opacity: 0.6;
    }
  }
</style>
