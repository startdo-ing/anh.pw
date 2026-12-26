<!--
  The private feed of the owner's own calendar: create the address, copy it
  (it is shown once, because only its hash is stored), replace it, switch it off.
-->
<script lang="ts">
  import { onMount } from "svelte"
  import { type Locale, localeToDateLocale, type Messages } from "../../lib/i18n"
  import { fetchFeedStatus, revokeFeed, rotateFeed } from "../../lib/sync/client"
  import { fill, relativeTime } from "../../lib/sync/format"
  import type { FeedStatusDto } from "../../lib/sync/model"
  import { copyToClipboard } from "../../lib/ui/overlay"

  interface Props {
    messages: Messages
    locale: Locale
    syncEnabled: boolean
  }

  const { messages, locale, syncEnabled }: Props = $props()
  const uid = $props.id()

  let feed = $state.raw<FeedStatusDto | null>(null)
  let loadState = $state<"loading" | "ready" | "error">("loading")
  /** The full address, only right after it was created or replaced. */
  let freshUrl = $state("")
  let busy = $state<"" | "rotate" | "revoke">("")
  let confirm = $state<"" | "rotate" | "revoke">("")
  let copied = $state(false)
  let error = $state("")
  let copyTimer: ReturnType<typeof setTimeout> | undefined

  const dateLocale = $derived(localeToDateLocale(locale))
  const dateFormat = $derived(new Intl.DateTimeFormat(dateLocale, { dateStyle: "medium" }))

  async function load() {
    loadState = "loading"
    const result = await fetchFeedStatus()
    if (!result.ok) {
      loadState = "error"
      return
    }
    feed = result.feed
    loadState = "ready"
  }

  onMount(() => {
    void load()
    return () => clearTimeout(copyTimer)
  })

  async function rotate() {
    if (busy) return
    busy = "rotate"
    error = ""
    const result = await rotateFeed()
    busy = ""
    confirm = ""
    if (!result.ok) {
      error = messages["sync.feed.failed"]
      return
    }
    feed = result.feed
    freshUrl = `${window.location.origin}${result.path}`
    copied = false
  }

  async function revoke() {
    if (busy) return
    busy = "revoke"
    error = ""
    const result = await revokeFeed()
    busy = ""
    confirm = ""
    if (!result.ok) {
      error = messages["sync.feed.failed"]
      return
    }
    feed = result.feed
    freshUrl = ""
  }

  async function copy() {
    if (!freshUrl) return
    const ok = await copyToClipboard(freshUrl)
    copied = ok
    if (!ok) error = messages["sync.feed.copyFailed"]
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => (copied = false), 2500)
  }
</script>

<div class="feed" data-sync-feed data-active={feed?.active ? "" : undefined}>
  {#if loadState === "loading"}
    <p class="feed__state" role="status">{messages["sync.loading"]}</p>
  {:else if loadState === "error"}
    <div class="feed__state" role="alert">
      <p>{messages["sync.feed.loadFailed"]}</p>
      <button type="button" class="settings-btn" onclick={() => void load()}>{messages["sync.retry"]}</button>
    </div>
  {:else if feed}
    <p class="feed__intro">{messages["sync.feed.intro"]}</p>

    {#if !syncEnabled}
      <p class="feed__note" data-tone="warn" role="status">{messages["sync.feed.offNote"]}</p>
    {/if}

    {#if freshUrl}
      <div class="feed__fresh" data-feed-fresh>
        <label class="feed__label" for="{uid}-url">{messages["sync.feed.address"]}</label>
        <div class="feed__copy-row">
          <input
            id="{uid}-url"
            class="feed__url"
            type="text"
            readonly
            value={freshUrl}
            onfocus={(event) => event.currentTarget.select()}
            data-feed-url
          />
          <button type="button" class="settings-btn settings-btn--primary" onclick={() => void copy()} data-action="copy-feed">
            {#if copied}
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
              {messages["sync.feed.copied"]}
            {:else}
              {messages["sync.feed.copy"]}
            {/if}
          </button>
        </div>
        <p class="feed__note" data-tone="warn">{messages["sync.feed.onceNote"]}</p>
      </div>
    {:else if feed.active}
      <p class="feed__status" data-feed-status>
        <span class="feed__dot" data-paused={syncEnabled ? undefined : ""} aria-hidden="true"></span>
        <span>
          {fill(messages[syncEnabled ? "sync.feed.active" : "sync.feed.paused"], {
            hint: feed.hint,
            date: feed.createdAt ? dateFormat.format(new Date(feed.createdAt)) : "",
          })}
          {feed.lastUsedAt
            ? fill(messages["sync.feed.lastUsed"], {
                when: relativeTime(feed.lastUsedAt, Date.now(), dateLocale),
                count: feed.useCount,
              })
            : messages["sync.feed.neverUsed"]}
        </span>
      </p>
      <p class="feed__note">{messages["sync.feed.lostNote"]}</p>
    {:else}
      <p class="feed__status" data-feed-status>{messages["sync.feed.inactive"]}</p>
    {/if}

    {#if error}
      <p class="feed__note" data-tone="error" role="alert">{error}</p>
    {/if}

    {#if confirm}
      <div class="feed__confirm" role="group">
        <p>{confirm === "rotate" ? messages["sync.feed.rotateConfirm"] : messages["sync.feed.revokeConfirm"]}</p>
        <div class="feed__actions">
          <button
            type="button"
            class="settings-btn feed__danger"
            disabled={Boolean(busy)}
            onclick={() => void (confirm === "rotate" ? rotate() : revoke())}
            data-action="confirm-feed"
          >
            {confirm === "rotate" ? messages["sync.feed.rotateYes"] : messages["sync.feed.revokeYes"]}
          </button>
          <button type="button" class="settings-btn settings-btn--ghost" onclick={() => (confirm = "")}>
            {messages["sync.cancel"]}
          </button>
        </div>
      </div>
    {:else}
      <div class="feed__actions">
        {#if feed.active}
          <button type="button" class="settings-btn" disabled={Boolean(busy)} onclick={() => (confirm = "rotate")} data-action="rotate-feed">
            {messages["sync.feed.rotate"]}
          </button>
          <button type="button" class="settings-btn settings-btn--ghost" disabled={Boolean(busy)} onclick={() => (confirm = "revoke")} data-action="revoke-feed">
            {messages["sync.feed.revoke"]}
          </button>
        {:else}
          <button type="button" class="settings-btn settings-btn--primary" disabled={Boolean(busy)} onclick={() => void rotate()} data-action="create-feed">
            {busy === "rotate" ? messages["sync.feed.creating"] : messages["sync.feed.create"]}
          </button>
        {/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .feed {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    padding: 0.9rem 1rem;
    min-width: 0;
  }

  .feed p {
    margin: 0;
  }

  .feed__state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.6rem;
    padding: 0.8rem 0;
    font-size: 0.88rem;
    color: var(--color-secondary);
    text-align: center;
  }

  .feed__intro {
    font-size: 0.86rem;
    line-height: 1.55;
    color: var(--color-secondary);
  }

  .feed__status {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    font-size: 0.9rem;
    line-height: 1.5;
    color: var(--color-primary);
  }

  .feed__dot {
    flex: none;
    width: 8px;
    height: 8px;
    margin-top: 0.42rem;
    border-radius: 50%;
    background: var(--color-accent-emerald);
  }

  .feed__dot[data-paused] {
    background: transparent;
    border: 1.5px solid var(--color-secondary);
    box-sizing: border-box;
  }

  .feed__label {
    font-size: 0.84rem;
    font-weight: 600;
    color: var(--color-primary);
  }

  .feed__fresh {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .feed__copy-row {
    display: flex;
    gap: 0.4rem;
    min-width: 0;
  }

  .feed__url {
    flex: 1;
    min-width: 0;
    min-height: 40px;
    padding: 0 0.65rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface-subtle);
    color: var(--color-primary);
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 0.82rem;
    box-sizing: border-box;
  }

  .feed__url:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 1px;
  }

  .feed__note {
    font-size: 0.8rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .feed__note[data-tone="warn"],
  .feed__note[data-tone="error"] {
    padding: 0.5rem 0.65rem;
    border-radius: var(--radius-md, 6px);
    color: var(--color-primary);
  }

  .feed__note[data-tone="warn"] {
    background: var(--color-accent-amber-soft);
  }

  .feed__note[data-tone="error"] {
    background: var(--color-accent-rose-soft);
  }

  .feed__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .feed__confirm {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding: 0.75rem 0.85rem;
    border-radius: var(--radius-md, 6px);
    background: var(--color-accent-rose-soft);
    font-size: 0.86rem;
    line-height: 1.5;
    color: var(--color-primary);
  }

  .feed__danger {
    border-color: var(--color-accent-rose);
    background: var(--color-accent-rose);
    color: #fff;
  }

  .feed__danger:hover:not(:disabled) {
    background: color-mix(in oklab, var(--color-accent-rose) 88%, #000);
  }

  @media (max-width: 479px) {
    .feed__copy-row {
      flex-direction: column;
    }
  }
</style>
