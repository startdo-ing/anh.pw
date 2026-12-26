<!--
  Offline state of /notes: one line under the header while there is something to
  say (offline, changes waiting, sending, failed, signed out), with the list of
  waiting changes behind "Details". Mounting it starts offline use.
-->
<script lang="ts">
  import {
    Popover,
    PopoverContent,
    PopoverTitle,
    PopoverTrigger,
  } from "@ui-sdk/svelte/popover"
  import { onMount } from "svelte"
  import { toast } from "svelte-sonner"
  import { type Locale, localeToDateLocale, type Messages } from "../../lib/i18n"
  import {
    type BlockedReason,
    discardItem,
    getOfflineState,
    OFFLINE_SYNCED_EVENT,
    type OfflineState,
    readLocalBrief,
    retryItem,
    startOffline,
    subscribeOffline,
    syncNow,
  } from "../../lib/offline/client"
  import type { OfflineSnapshot, OutboxItem } from "../../lib/offline/types"

  interface Props {
    enabled: boolean
    locale: Locale
    messages: Messages
    onStateChange: (state: OfflineState) => void
    /** Queued writes reached the server: reload what is on screen. */
    onSynced: () => void
  }

  const { enabled, locale, messages, onStateChange, onSynced }: Props = $props()

  let status = $state.raw<OfflineState>(getOfflineState())
  let panelOpen = $state(false)
  let briefDialog = $state<HTMLDialogElement | null>(null)
  let brief = $state.raw<OfflineSnapshot["brief"] | undefined>(undefined)

  const waiting = $derived(status.items.filter((item) => item.state === "waiting"))
  const failed = $derived(status.items.filter((item) => item.state === "failed"))
  const visible = $derived(status.signedOut || status.offline || status.items.length > 0)
  const mode = $derived(
    status.signedOut
      ? "signed-out"
      : status.offline
        ? "offline"
        : failed.length > 0
          ? "failed"
          : "sending",
  )

  function fill(key: keyof Messages, values: Record<string, string | number>): string {
    let text: string = messages[key]
    for (const [name, value] of Object.entries(values)) text = text.replace(`{${name}}`, `${value}`)
    return text
  }

  /** The hour is enough today; an older copy says its date as well. */
  function timeOf(iso: string): string {
    const at = new Date(iso)
    const sameDay = at.toDateString() === new Date().toDateString()
    return new Intl.DateTimeFormat(localeToDateLocale(locale), {
      hour: "2-digit",
      minute: "2-digit",
      ...(sameDay ? {} : { day: "numeric", month: "numeric" }),
    }).format(at)
  }

  function kindLabel(item: OutboxItem): string {
    return messages[`offline.kind.${item.kind}` as keyof Messages]
  }

  function sayBlocked(reason: BlockedReason) {
    toast.error(messages[`offline.blocked.${reason}` as keyof Messages], { id: "offline-blocked" })
  }

  function discard(item: OutboxItem) {
    if (confirm(messages["offline.item.discardConfirm"])) void discardItem(item.id)
  }

  async function openBrief() {
    panelOpen = false
    brief = await readLocalBrief()
    briefDialog?.showModal()
  }

  function closeBrief() {
    briefDialog?.close()
    if (window.location.hash === "#offline-brief") {
      history.replaceState(history.state, "", window.location.pathname + window.location.search)
    }
  }

  onMount(() => {
    const unsubscribe = subscribeOffline((next) => {
      status = next
      onStateChange(next)
    })
    const stop = startOffline({
      enabled,
      onBlocked: sayBlocked,
      onDropped: (count) =>
        toast.warning(fill("offline.dropped", { count }), { duration: Number.POSITIVE_INFINITY }),
    })
    const synced = () => onSynced()
    window.addEventListener(OFFLINE_SYNCED_EVENT, synced)
    // The service worker sends /notes/brief here when it cannot be loaded.
    if (window.location.hash === "#offline-brief") void openBrief()
    return () => {
      window.removeEventListener(OFFLINE_SYNCED_EVENT, synced)
      stop()
      unsubscribe()
    }
  })
</script>

<div class="offline-live" role="status" aria-live="polite">
  {#if visible}
    <div class="offline-bar" data-offline-status={mode}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        {#if mode === "offline"}
          <path d="M12 20h.01" /><path d="M8.5 16.4a5 5 0 0 1 7 0" /><path d="M5 12.9a10 10 0 0 1 5.2-2.7" /><path d="M19 12.9a10 10 0 0 0-2-1.5" /><path d="M2 8.8a15 15 0 0 1 4.2-2.6" /><path d="M22 8.8a15 15 0 0 0-11.3-3.8" /><path d="m2 2 20 20" />
        {:else if mode === "sending"}
          <path d="M12 19V5" /><path d="m5 12 7-7 7 7" />
        {:else}
          <circle cx="12" cy="12" r="10" /><path d="M12 8v4" /><path d="M12 16h.01" />
        {/if}
      </svg>
      <p>
        {#if mode === "signed-out"}
          {messages["offline.bar.signedOut"]}
        {:else}
          {#if status.offline}
            <strong>{messages["offline.bar.offline"]}</strong><span>, {status.asOf
                ? fill("offline.bar.asOf", { time: timeOf(status.asOf) })
                : messages["offline.bar.noCopy"]}</span>
          {/if}
          {#if waiting.length > 0}
            <span class="offline-bar__count" data-waiting={waiting.length}>
              {fill(status.syncing ? "offline.bar.syncing" : "offline.bar.waiting", {
                count: waiting.length,
              })}
            </span>
          {/if}
          {#if failed.length > 0}
            <span class="offline-bar__count offline-bar__count--failed" data-failed={failed.length}>
              {fill("offline.bar.failed", { count: failed.length })}
            </span>
          {/if}
        {/if}
      </p>
      {#if mode === "signed-out"}
        <a class="offline-action" href="/auth/login?returnTo=/notes">
          {messages["offline.bar.signIn"]}
        </a>
      {:else}
        <Popover bind:open={panelOpen}>
          <PopoverTrigger class="offline-action">{messages["offline.bar.details"]}</PopoverTrigger>
          <PopoverContent class="offline-panel" side="bottom" align="end" sideOffset={6} collisionPadding={12}>
            <PopoverTitle class="offline-panel__title">{messages["offline.panel.title"]}</PopoverTitle>
            {#if status.items.length === 0}
              <p class="offline-panel__note">{messages["offline.panel.empty"]}</p>
            {:else}
              <ul class="offline-list">
                {#each status.items as item (item.id)}
                  <li data-outbox-item={item.kind} data-state={item.state}>
                    <span class="offline-list__kind">{kindLabel(item)}</span>
                    <span class="offline-list__label">{item.label}</span>
                    {#if item.state === "failed"}
                      <span class="offline-list__reason">
                        {fill("offline.item.failed", {
                          reason: item.error || messages["offline.item.failedServer"],
                        })}
                      </span>
                      <span class="offline-list__actions">
                        <button type="button" class="offline-action" disabled={status.offline} onclick={() => void retryItem(item.id)}>
                          {messages["offline.item.retry"]}
                        </button>
                        <button type="button" class="offline-action" onclick={() => discard(item)}>
                          {messages["offline.item.discard"]}
                        </button>
                      </span>
                    {:else}
                      <span class="offline-list__state">{messages["offline.item.waiting"]}</span>
                    {/if}
                  </li>
                {/each}
              </ul>
            {/if}
            <div class="offline-panel__actions">
              {#if waiting.length > 0}
                <button type="button" class="offline-action" disabled={status.syncing} onclick={() => void syncNow({ force: true })}>
                  {messages["offline.panel.sendNow"]}
                </button>
              {/if}
              {#if status.asOf}
                <button type="button" class="offline-action" data-open-brief onclick={() => void openBrief()}>
                  {messages["offline.panel.brief"]}
                </button>
              {/if}
            </div>
            <p class="offline-panel__note">{messages["offline.panel.scope"]}</p>
          </PopoverContent>
        </Popover>
      {/if}
    </div>
  {/if}
</div>

<dialog
  bind:this={briefDialog}
  class="offline-brief"
  aria-label={messages["offline.panel.brief"]}
  oncancel={closeBrief}
>
  <header>
    <h2>
      {brief ? fill("offline.brief.title", { date: brief.periodKey }) : messages["offline.panel.brief"]}
    </h2>
    <button type="button" class="offline-action" onclick={closeBrief}>
      {messages["offline.brief.close"]}
    </button>
  </header>
  {#if brief}
    {#await import("../proactive/BriefView.svelte") then { default: BriefView }}
      <BriefView data={brief.data} summary={brief.summary} {messages} {locale} hideTitle />
    {/await}
  {:else if brief === null}
    <p>{messages["offline.brief.none"]}</p>
  {/if}
</dialog>

<style>
  .offline-live {
    flex: 0 0 auto;
  }

  .offline-bar {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-height: 40px;
    padding: 0.2rem 1rem;
    box-sizing: border-box;
    background: var(--color-surface-subtle);
    border-bottom: 1px solid var(--color-border);
    color: var(--color-secondary);
    font-size: 0.84rem;
    line-height: 1.35;
  }

  .offline-bar[data-offline-status="failed"],
  .offline-bar[data-offline-status="signed-out"] {
    background: color-mix(in srgb, #b45309 12%, var(--color-surface));
    color: var(--color-primary);
  }

  .offline-bar > svg {
    flex: none;
  }

  .offline-bar p {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-variant-numeric: tabular-nums;
  }

  .offline-bar strong {
    color: var(--color-primary);
    font-weight: 650;
  }

  .offline-bar__count {
    display: inline-block;
    margin-left: 0.4rem;
    padding: 0.05rem 0.5rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--color-secondary) 16%, transparent);
    color: var(--color-primary);
    font-weight: 600;
  }

  .offline-bar__count--failed {
    background: color-mix(in srgb, #b45309 24%, transparent);
  }

  :global(.offline-action) {
    display: inline-flex;
    align-items: center;
    flex: none;
    min-height: 32px;
    padding: 0 0.7rem;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.82rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
  }

  :global(.offline-action:disabled) {
    opacity: 0.5;
    cursor: default;
  }

  :global(.offline-action:focus-visible) {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    :global(.offline-action:not(:disabled):hover) {
      background: var(--color-surface-subtle);
    }
  }

  @media (pointer: coarse) {
    :global(.offline-action) {
      min-height: 40px;
    }
  }

  :global(.offline-panel) {
    width: min(360px, calc(100vw - 24px));
    max-height: min(70dvh, 520px);
    overflow-y: auto;
    padding: 0.9rem;
    box-sizing: border-box;
    border: 1px solid var(--color-border);
    border-radius: 10px;
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: 0 10px 30px rgba(28, 25, 23, 0.16);
    z-index: 60;
  }

  :global(.offline-panel__title) {
    margin: 0 0 0.6rem;
    font-size: 0.95rem;
    font-weight: 650;
  }

  .offline-panel__note {
    margin: 0;
    color: var(--color-secondary);
    font-size: 0.8rem;
    line-height: 1.45;
  }

  .offline-panel__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin: 0.75rem 0;
  }

  .offline-list {
    display: grid;
    gap: 0.4rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .offline-list li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0.1rem 0.6rem;
    padding: 0.5rem 0.6rem;
    border-radius: 6px;
    background: var(--color-surface-subtle);
    font-size: 0.84rem;
  }

  .offline-list__kind,
  .offline-list__state {
    color: var(--color-secondary);
    font-size: 0.75rem;
  }

  .offline-list__kind {
    grid-column: 1;
  }

  .offline-list__state {
    grid-area: 1 / 2;
  }

  .offline-list__label {
    grid-column: 1 / -1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .offline-list__reason {
    grid-column: 1 / -1;
    overflow-wrap: anywhere;
  }

  .offline-list__actions {
    grid-column: 1 / -1;
    display: flex;
    gap: 0.4rem;
    margin-top: 0.3rem;
  }

  .offline-brief {
    width: min(720px, calc(100vw - 24px));
    max-height: calc(100dvh - 48px);
    margin: auto;
    padding: 1.1rem;
    box-sizing: border-box;
    border: 1px solid var(--color-border);
    border-radius: 12px;
    background: var(--color-surface);
    color: var(--color-primary);
    overflow-y: auto;
  }

  .offline-brief::backdrop {
    background: rgba(28, 25, 23, 0.45);
  }

  .offline-brief header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 0.8rem;
  }

  .offline-brief h2 {
    margin: 0;
    font-size: 1.1rem;
  }
</style>
