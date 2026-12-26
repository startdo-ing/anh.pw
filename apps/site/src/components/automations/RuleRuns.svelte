<!-- One rule's run log, newest first, with Undo for each change it made. -->
<script lang="ts">
  import {
    fetchRuns,
    type RunActionState,
    type RunWithActions,
    undoActionRequest,
  } from "../../lib/automations/client"
  import type { AutomationRuleDto } from "../../lib/automations/model"
  import { reasonText } from "../../lib/automations/reasons"
  import { type Locale, localeToDateLocale, type Messages } from "../../lib/i18n"
  import { fill } from "../../lib/sync/format"

  interface Props {
    rule: AutomationRuleDto | null
    page: number
    messages: Messages
    locale: Locale
    focusOnOpen: (node: HTMLElement) => void
    onBack: () => void
    onPage: (page: number, replace?: boolean) => void
  }

  const { rule, page, messages, locale, focusOnOpen, onBack, onPage }: Props = $props()

  const PAGE_SIZE = 20

  let runs = $state.raw<RunWithActions[]>([])
  let total = $state(0)
  let loadState = $state<"loading" | "ready" | "error">("loading")
  let undoingId = $state<string | null>(null)
  /** Action id → why it could not be undone. */
  let refused = $state<Record<string, string>>({})
  let latestRequest = 0

  const lastPage = $derived(Math.max(1, Math.ceil(total / PAGE_SIZE)))
  const timeFormat = $derived(
    new Intl.DateTimeFormat(localeToDateLocale(locale), { dateStyle: "medium", timeStyle: "short" }),
  )

  async function load(id: string, targetPage: number) {
    const request = ++latestRequest
    loadState = "loading"
    const result = await fetchRuns(id, PAGE_SIZE, (targetPage - 1) * PAGE_SIZE)
    if (request !== latestRequest) return
    if (!result.ok) {
      loadState = "error"
      return
    }
    runs = result.runs
    total = result.total
    loadState = "ready"
    // An address past the end (old link, pruned log) goes to the last page.
    const end = Math.max(1, Math.ceil(result.total / PAGE_SIZE))
    if (targetPage > end) onPage(end, true)
  }

  // Loading is a side effect of the rule and page in the address.
  const ruleId = $derived(rule?.id)
  $effect(() => {
    if (ruleId) void load(ruleId, page)
  })

  function statusOf(run: RunWithActions) {
    const undone = run.actions.length > 0 && run.actions.every((action) => action.status === "undone")
    return undone ? "undone" : run.status
  }

  /** One change's own summary, without the "Rule X:" opening it shares with the run's. */
  function stepText(run: RunWithActions, action: RunActionState): string {
    let same = 0
    while (same < action.summary.length && action.summary[same] === run.summary[same]) same += 1
    const colon = [...action.summary.slice(0, same).matchAll(/[:：]\s*/g)].at(-1)
    return colon ? action.summary.slice(colon.index + colon[0].length) : action.summary
  }

  function canUndo(action: RunActionState): boolean {
    return action.status === "applied" || action.status === "undo_failed"
  }

  function setAction(id: string, status: RunActionState["status"]) {
    runs = runs.map((run) => ({
      ...run,
      actions: run.actions.map((action) =>
        action.id === id ? { ...action, status, undoError: null } : action,
      ),
    }))
  }

  const explain = (reason: string) => reasonText(reason, locale, (key) => messages[key])

  async function undo(action: RunActionState) {
    if (undoingId) return
    undoingId = action.id
    const result = await undoActionRequest(action.id)
    undoingId = null
    if (result.ok) {
      const { [action.id]: _cleared, ...rest } = refused
      refused = rest
      setAction(action.id, "undone")
    } else {
      refused = { ...refused, [action.id]: result.error }
      setAction(action.id, "undo_failed")
    }
  }
</script>

<div class="runs" data-rule-runs>
  <div class="auto-head">
    <button type="button" class="settings-btn settings-btn--ghost" onclick={onBack} data-action="back">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
      {messages["automations.form.back"]}
    </button>
    {#if rule}
      <h3 tabindex="-1" {@attach focusOnOpen}>{fill(messages["automations.runs.title"], { name: rule.name })}</h3>
    {/if}
  </div>

  {#if !rule}
    <div class="settings-card auto-state" role="alert">
      <p>{messages["automations.form.missing"]}</p>
    </div>
  {:else if loadState === "error"}
    <div class="settings-card auto-state" role="alert">
      <p>{messages["automations.runs.loadFailed"]}</p>
      <button type="button" class="settings-btn" onclick={() => void load(rule.id, page)}>
        {messages["automations.retry"]}
      </button>
    </div>
  {:else if loadState === "loading" && runs.length === 0}
    <div class="settings-card auto-state" role="status">
      <p>{messages["automations.loading"]}</p>
    </div>
  {:else if runs.length === 0}
    <div class="settings-card auto-state">
      <p>{messages["automations.runs.empty"]}</p>
    </div>
  {:else}
    <ul class="settings-card runs__list" aria-busy={loadState === "loading"}>
      {#each runs as run (run.id)}
        {@const status = statusOf(run)}
        <li class="run" data-run={run.id} data-status={status}>
          <p class="run__meta">
            <span class="settings-badge auto-badge" data-tone={status === "failed" ? "error" : status === "applied" ? "ok" : "muted"}>
              {messages[`automations.runs.status.${status}`]}
            </span>
            <time datetime={run.createdAt}>{timeFormat.format(new Date(run.createdAt))}</time>
          </p>
          <a class="run__note" href="/notes?note={encodeURIComponent(run.memoId)}">
            {run.noteTitle || messages["automations.preview.untitled"]}
          </a>
          {#if run.summary}<p class="run__summary">{run.summary}</p>{/if}
          {#if run.error}<p class="auto-notice" data-tone="error">{explain(run.error)}</p>{/if}
          {#each run.actions as action (action.id)}
            {@const reason = refused[action.id] ?? (action.status === "undo_failed" ? action.undoError : null)}
            {#if canUndo(action)}
              <div class="run__action">
                <!-- With several changes each button needs to say which one it takes back. -->
                {#if run.actions.length > 1}<p class="run__summary run__step">{stepText(run, action)}</p>{/if}
                <button type="button" class="settings-btn" disabled={undoingId !== null} onclick={() => void undo(action)} data-action="undo">
                  {undoingId === action.id ? messages["automations.runs.undoing"] : messages["automations.runs.undo"]}
                </button>
              </div>
            {/if}
            {#if reason !== null}
              <p class="auto-notice" data-tone="error" role="alert">
                {fill(messages["automations.runs.undoFailed"], { reason: explain(reason) })}
              </p>
            {/if}
          {/each}
        </li>
      {/each}
    </ul>

    <nav class="runs__pager" aria-label={messages["automations.log"]}>
      <span class="settings-inline-note">{messages["automations.runs.retention"]}</span>
      {#if total > PAGE_SIZE}
        <div class="auto-actions runs__buttons">
          <span class="settings-inline-note">{page} / {lastPage}</span>
          <button type="button" class="settings-btn" disabled={page <= 1} onclick={() => onPage(page - 1)} data-action="newer">
            {messages["automations.runs.newer"]}
          </button>
          <button type="button" class="settings-btn" disabled={page >= lastPage} onclick={() => onPage(page + 1)} data-action="older">
            {messages["automations.runs.older"]}
          </button>
        </div>
      {/if}
    </nav>
  {/if}
</div>

<style>
  .runs {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    min-width: 0;
  }

  .runs__list {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .runs__list[aria-busy="true"] {
    opacity: 0.6;
  }

  .run {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.35rem;
    padding: 0.8rem 1rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .run__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
    font-size: 0.78rem;
    color: var(--color-secondary);
  }

  .run__note {
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    font-size: 0.92rem;
    font-weight: 600;
    color: var(--color-primary);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .run__note:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .run__summary {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.55;
    color: var(--color-primary);
  }

  .run__action {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    align-self: stretch;
  }

  .run__action button {
    flex: none;
  }

  .run__step {
    min-width: 0;
  }

  .runs__pager {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
  }

  .runs__buttons {
    margin-left: auto;
  }
</style>
