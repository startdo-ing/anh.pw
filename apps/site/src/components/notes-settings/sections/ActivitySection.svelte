<!--
  Assistant activity: the action log with undo (lib/assistant/actionLog.ts).
  The page lives in the URL (`?section=activity&page=2`).
-->
<script lang="ts">
  import { localeToDateLocale } from "../../../lib/i18n"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import SettingsSection from "../SettingsSection.svelte"

  interface ActionItem {
    id: string
    source: string
    tool: string
    summary: string
    entityType: string
    conversationId?: string | null
    status: "applied" | "undone" | "undo_failed"
    undoError: string | null
    createdAt: string
    undoneAt: string | null
  }

  const { messages, locale, params, onParamsChange }: NotesSettingsSectionProps = $props()

  const PAGE_SIZE = 20

  const page = $derived(Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1))

  let actions = $state.raw<ActionItem[]>([])
  let total = $state(0)
  let loadState = $state<"loading" | "ready" | "error">("loading")
  let loadedPage = $state(0)
  let undoingId = $state<string | null>(null)
  let latestRequest = 0

  const timeFormat = $derived(
    new Intl.DateTimeFormat(localeToDateLocale(locale), { dateStyle: "medium", timeStyle: "short" }),
  )
  const lastPage = $derived(Math.max(1, Math.ceil(total / PAGE_SIZE)))
  const rangeText = $derived(
    total === 0
      ? ""
      : messages["settings.activity.range"]
          .replace("{from}", String((page - 1) * PAGE_SIZE + 1))
          .replace("{to}", String(Math.min(total, (page - 1) * PAGE_SIZE + actions.length)))
          .replace("{total}", String(total)),
  )

  async function load(targetPage: number) {
    const request = ++latestRequest
    loadState = "loading"
    try {
      const res = await fetch(
        `/api/notes/actions?limit=${PAGE_SIZE}&offset=${(targetPage - 1) * PAGE_SIZE}`,
        { headers: { Accept: "application/json" } },
      )
      if (!res.ok) throw new Error(String(res.status))
      const data = (await res.json()) as { actions?: ActionItem[]; total?: number }
      if (request !== latestRequest) return
      actions = data.actions ?? []
      total = Number(data.total ?? 0)
      loadedPage = targetPage
      loadState = "ready"
    } catch {
      if (request !== latestRequest) return
      loadState = "error"
    }
  }

  // Loading is a side effect of the page in the address (first render, paging, back/forward).
  $effect(() => {
    void load(page)
  })

  function goToPage(next: number) {
    const clamped = Math.min(Math.max(1, next), lastPage)
    onParamsChange(clamped > 1 ? { page: String(clamped) } : {})
  }

  async function undo(action: ActionItem) {
    if (undoingId) return
    undoingId = action.id
    try {
      const res = await fetch(`/api/notes/actions/${encodeURIComponent(action.id)}/undo`, {
        method: "POST",
        headers: { Accept: "application/json" },
      })
      const data = (await res.json().catch(() => ({}))) as { action?: ActionItem; message?: string }
      if (data.action) {
        actions = actions.map((item) => (item.id === action.id ? (data.action as ActionItem) : item))
      } else {
        actions = actions.map((item) =>
          item.id === action.id
            ? {
                ...item,
                status: "undo_failed",
                undoError: data.message || messages["settings.networkError"],
              }
            : item,
        )
      }
    } catch {
      actions = actions.map((item) =>
        item.id === action.id
          ? { ...item, status: "undo_failed", undoError: messages["settings.networkError"] }
          : item,
      )
    } finally {
      undoingId = null
    }
  }
</script>

<SettingsSection
  title={messages["settings.nav.activity"]}
  description={messages["settings.activity.desc"]}
  {messages}
>
  {#if loadState === "error"}
    <div class="settings-card activity-state" role="alert">
      <p>{messages["settings.activity.loadFailed"]}</p>
      <button type="button" class="settings-btn" onclick={() => void load(page)}>
        {messages["settings.activity.retry"]}
      </button>
    </div>
  {:else if loadState === "loading" && loadedPage === 0}
    <div class="settings-card activity-state" role="status">
      <p>{messages["settings.activity.loading"]}</p>
    </div>
  {:else if actions.length === 0}
    <div class="settings-card activity-state">
      <p>{messages["settings.activity.empty"]}</p>
    </div>
  {:else}
    <ul class="settings-card activity-list" aria-busy={loadState === "loading"}>
      {#each actions as action (action.id)}
        <li class="activity-item" data-status={action.status}>
          <div class="activity-item__main">
            <p class="activity-item__summary">{action.summary}</p>
            <p class="activity-item__meta">
              <span class="activity-item__source">{action.source}</span>
              <span aria-hidden="true">·</span>
              <time datetime={action.createdAt}>{timeFormat.format(new Date(action.createdAt))}</time>
              <span aria-hidden="true">·</span>
              <span class="activity-item__status">{messages[`settings.activity.status.${action.status}`]}</span>
              {#if action.conversationId}
                <span aria-hidden="true">·</span>
                <a
                  class="activity-item__conversation"
                  href="/notes?view=assistant&m_c={action.conversationId}"
                >
                  {messages["assistant.activity.openConversation"]}
                </a>
              {/if}
            </p>
            {#if action.status === "undo_failed" && action.undoError}
              <p class="activity-item__error">
                {messages["settings.activity.undoRefused"].replace("{reason}", action.undoError)}
              </p>
            {/if}
          </div>
          {#if action.status !== "undone"}
            <button
              type="button"
              class="settings-btn activity-item__undo"
              disabled={undoingId !== null}
              onclick={() => void undo(action)}
            >
              {undoingId === action.id
                ? messages["settings.activity.undoing"]
                : action.status === "undo_failed"
                  ? messages["settings.activity.undoRetry"]
                  : messages["settings.activity.undo"]}
            </button>
          {/if}
        </li>
      {/each}
    </ul>

    <nav class="activity-pager" aria-label={messages["settings.nav.activity"]}>
      <span class="settings-inline-note">{rangeText}</span>
      <div class="activity-pager__buttons">
        <button type="button" class="settings-btn" disabled={page <= 1} onclick={() => goToPage(page - 1)}>
          {messages["settings.activity.newer"]}
        </button>
        <button type="button" class="settings-btn" disabled={page >= lastPage} onclick={() => goToPage(page + 1)}>
          {messages["settings.activity.older"]}
        </button>
      </div>
    </nav>
  {/if}
</SettingsSection>

<style>
  .activity-state {
    align-items: center;
    gap: 0.75rem;
    padding: 2rem 1rem;
    text-align: center;
    color: var(--color-secondary);
    font-size: 0.9rem;
  }

  .activity-state p {
    margin: 0;
  }

  .activity-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .activity-list[aria-busy="true"] {
    opacity: 0.6;
  }

  .activity-item {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.9rem;
    padding: 0.8rem 1rem;
  }

  .activity-item__main {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
  }

  .activity-item__summary {
    margin: 0;
    font-size: 0.92rem;
    font-weight: 600;
    line-height: 1.4;
    color: var(--color-primary);
    overflow-wrap: anywhere;
  }

  .activity-item[data-status="undone"] .activity-item__summary {
    color: var(--color-secondary);
    font-weight: 500;
    text-decoration: line-through;
    text-decoration-color: color-mix(in oklab, var(--color-secondary) 50%, transparent);
  }

  .activity-item__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin: 0;
    font-size: 0.78rem;
    color: var(--color-secondary);
  }

  .activity-item__source {
    font-weight: 600;
    text-transform: capitalize;
  }

  .activity-item__conversation {
    color: var(--color-secondary);
    font-weight: 600;
    text-underline-offset: 2px;
  }

  .activity-item__conversation:hover {
    color: var(--color-primary);
  }

  .activity-item__conversation:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .activity-item[data-status="undo_failed"] .activity-item__status {
    color: var(--color-accent-rose);
    font-weight: 600;
  }

  .activity-item[data-status="undone"] .activity-item__status {
    color: var(--color-accent-emerald);
    font-weight: 600;
  }

  .activity-item__error {
    margin: 0.15rem 0 0;
    padding: 0.5rem 0.65rem;
    border-radius: var(--radius-md, 6px);
    background: var(--color-accent-rose-soft);
    color: var(--color-primary);
    font-size: 0.8rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .activity-item__undo {
    flex-shrink: 0;
  }

  .activity-pager {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.6rem;
  }

  .activity-pager__buttons {
    display: flex;
    gap: 0.4rem;
    margin-left: auto;
  }

  @media (max-width: 679px) {
    .activity-item {
      flex-direction: column;
      align-items: stretch;
    }

    .activity-item__undo {
      align-self: flex-start;
    }
  }
</style>
