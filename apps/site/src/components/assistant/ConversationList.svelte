<!-- The owner's conversations, most recent first, with "new" and "delete all". -->
<script lang="ts">
  import type { ConversationDto } from "../../lib/assistant/types"
  import { type Locale, localeToDateLocale, type Messages } from "../../lib/i18n"
  import AssistantIcon from "./AssistantIcon.svelte"

  interface Props {
    conversations: ConversationDto[]
    activeId: string
    state: "loading" | "ready" | "error"
    locale: Locale
    messages: Messages
    todayDateStr: string
    /** How many conversations exist; more than are loaded when the list is long. */
    total: number
    loadingMore: boolean
    onLoadMore(): void
    onSelect(id: string): void
    onNew(): void
    onRetry(): void
    onDeleteAll(): Promise<void>
  }

  const {
    conversations,
    activeId,
    state: loadState,
    locale,
    messages,
    todayDateStr,
    total,
    loadingMore,
    onLoadMore,
    onSelect,
    onNew,
    onRetry,
    onDeleteAll,
  }: Props = $props()

  let confirming = $state(false)
  let deleting = $state(false)

  const dayFormat = $derived(
    new Intl.DateTimeFormat(localeToDateLocale(locale), { day: "numeric", month: "short" }),
  )
  const timeFormat = $derived(
    new Intl.DateTimeFormat(localeToDateLocale(locale), { hour: "2-digit", minute: "2-digit" }),
  )
  const keyFormat = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })

  /** The time for today's conversations, the date for older ones. */
  function when(iso: string): string {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return ""
    return keyFormat.format(date) === todayDateStr ? timeFormat.format(date) : dayFormat.format(date)
  }

  async function deleteAll() {
    if (deleting) return
    deleting = true
    try {
      await onDeleteAll()
      confirming = false
    } finally {
      deleting = false
    }
  }
</script>

<div class="convos">
  <button type="button" class="convos__new" data-action="new-conversation" onclick={onNew}>
    <AssistantIcon name="plus" size={16} />
    {messages["assistant.newConversation"]}
  </button>

  <h3 class="convos__heading">{messages["assistant.conversations"]}</h3>

  {#if loadState === "loading" && conversations.length === 0}
    <p class="convos__state" role="status">{messages["assistant.conversations.loading"]}</p>
  {:else if loadState === "error"}
    <div class="convos__state" role="alert">
      <p>{messages["assistant.conversations.loadFailed"]}</p>
      <button type="button" class="convos__quiet" onclick={onRetry}>
        {messages["assistant.retry"]}
      </button>
    </div>
  {:else if conversations.length === 0}
    <p class="convos__state">{messages["assistant.conversations.empty"]}</p>
  {:else}
    <ul class="convos__list">
      {#each conversations as conversation (conversation.id)}
        <li>
          <button
            type="button"
            class="convos__item"
            data-conversation-id={conversation.id}
            aria-current={conversation.id === activeId ? "true" : undefined}
            onclick={() => onSelect(conversation.id)}
          >
            <span class="convos__title">
              {conversation.title || messages["assistant.conversations.untitled"]}
            </span>
            <span class="convos__when">{when(conversation.updatedAt)}</span>
          </button>
        </li>
      {/each}
      {#if conversations.length < total}
        <li>
          <button
            type="button"
            class="convos__quiet convos__more"
            data-action="load-more"
            disabled={loadingMore}
            onclick={onLoadMore}
          >
            {loadingMore
              ? messages["assistant.conversations.loading"]
              : messages["assistant.conversations.older"].replace(
                  "{count}",
                  String(total - conversations.length),
                )}
          </button>
        </li>
      {/if}
    </ul>

    <div class="convos__footer">
      {#if confirming}
        <p class="convos__confirm" role="alert">
          {messages["assistant.conversations.deleteAllConfirm"].replace(
            "{count}",
            String(Math.max(total, conversations.length)),
          )}
        </p>
        <div class="convos__confirm-actions">
          <button
            type="button"
            class="convos__danger"
            data-action="delete-all-yes"
            disabled={deleting}
            onclick={() => void deleteAll()}
          >
            {messages["assistant.conversations.deleteAllYes"]}
          </button>
          <button type="button" class="convos__quiet" onclick={() => (confirming = false)}>
            {messages["assistant.cancel"]}
          </button>
        </div>
      {:else}
        <button
          type="button"
          class="convos__quiet"
          data-action="delete-all"
          onclick={() => (confirming = true)}
        >
          <AssistantIcon name="trash" size={14} />
          {messages["assistant.conversations.deleteAll"]}
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .convos {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    height: 100%;
    min-height: 0;
    min-width: 0;
    padding: 0.85rem 0.75rem;
    box-sizing: border-box;
  }

  .convos__new {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    min-height: 40px;
    padding: 0 0.9rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.86rem;
    font-weight: 600;
    cursor: pointer;
  }

  .convos__new:hover {
    background: var(--color-surface-hover);
  }

  .convos__heading {
    margin: 0.35rem 0 0;
    padding: 0 0.35rem;
    font-size: var(--font-size-label, 0.72rem);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-secondary);
  }

  .convos__list {
    flex: 1;
    min-height: 0;
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 2px;
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: thin;
  }

  .convos__list li {
    min-width: 0;
  }

  .convos__item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    min-height: 40px;
    padding: 0.35rem 0.6rem;
    border: 0;
    border-radius: var(--radius-md, 6px);
    background: transparent;
    color: var(--color-primary);
    font: inherit;
    font-size: 0.88rem;
    text-align: left;
    box-sizing: border-box;
    cursor: pointer;
  }

  .convos__item:hover {
    background: var(--color-surface-hover);
  }

  .convos__item[aria-current="true"] {
    background: var(--color-surface-active);
    font-weight: 700;
  }

  .convos__title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .convos__when {
    flex-shrink: 0;
    font-size: 0.74rem;
    font-weight: 400;
    color: var(--color-secondary);
    font-variant-numeric: tabular-nums;
  }

  .convos__state {
    margin: 0;
    padding: 0.5rem 0.35rem;
    font-size: 0.84rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .convos__state p {
    margin: 0 0 0.4rem;
  }

  .convos__footer {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding-top: 0.5rem;
    border-top: 1px solid var(--color-border);
  }

  .convos__confirm {
    margin: 0;
    padding: 0 0.35rem;
    font-size: 0.82rem;
    line-height: 1.45;
    color: var(--color-primary);
  }

  .convos__confirm-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .convos__quiet,
  .convos__danger {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 40px;
    padding: 0 0.6rem;
    border: 0;
    border-radius: var(--radius-md, 6px);
    background: transparent;
    color: var(--color-secondary);
    font: inherit;
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
  }

  .convos__quiet:hover {
    background: var(--color-surface-hover);
    color: var(--color-primary);
  }

  .convos__more {
    width: 100%;
    justify-content: center;
  }

  .convos__more:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .convos__danger {
    background: var(--color-accent-rose);
    color: var(--color-on-primary);
  }

  .convos__danger:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .convos__new:focus-visible,
  .convos__item:focus-visible,
  .convos__quiet:focus-visible,
  .convos__danger:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }
</style>
