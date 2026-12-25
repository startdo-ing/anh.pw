<!--
  The in-app notification centre: a bell in the /notes header with an unread
  badge and a popover list. Reads /api/notes/notifications; anything sent with
  notify() and delivered in-app shows up here.
-->
<script lang="ts">
  import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/svelte/popover"
  import { onMount } from "svelte"
  import { type Locale, localeToDateLocale, type Messages } from "../../lib/i18n"

  interface NotificationItem {
    id: string
    kind: string
    title: string
    body: string
    url: string | null
    readAt: string | null
    createdAt: string
  }

  interface Props {
    locale: Locale
    messages: Messages
  }

  const { locale, messages }: Props = $props()

  const POLL_MS = 90_000
  const FOCUS_REFRESH_MIN_MS = 15_000
  const LIST_LIMIT = 15

  let open = $state(false)
  let items = $state.raw<NotificationItem[]>([])
  let unreadCount = $state(0)
  let status = $state<"idle" | "loading" | "error">("idle")
  let hasLoaded = $state(false)
  let lastFetchAt = 0
  let inFlight: Promise<void> | null = null

  const badge = $derived(unreadCount > 9 ? "9+" : String(unreadCount))
  const triggerLabel = $derived(
    unreadCount > 0
      ? messages["notifications.bellUnread"].replace("{count}", String(unreadCount))
      : messages["notifications.bell"],
  )
  const relativeFormat = $derived(
    new Intl.RelativeTimeFormat(localeToDateLocale(locale), { numeric: "auto", style: "short" }),
  )

  function kindLabel(kind: string): string {
    const key = `notifications.kind.${kind}` as keyof Messages
    return messages[key] ?? kind
  }

  function relativeTime(iso: string): string {
    const seconds = Math.round((new Date(iso).getTime() - Date.now()) / 1000)
    const abs = Math.abs(seconds)
    if (abs < 60) return relativeFormat.format(Math.min(0, Math.round(seconds / 60)), "minute")
    if (abs < 3600) return relativeFormat.format(Math.round(seconds / 60), "minute")
    if (abs < 86_400) return relativeFormat.format(Math.round(seconds / 3600), "hour")
    return relativeFormat.format(Math.round(seconds / 86_400), "day")
  }

  function refresh(): Promise<void> {
    if (inFlight) return inFlight
    if (!hasLoaded) status = "loading"
    inFlight = (async () => {
      try {
        const res = await fetch(`/api/notes/notifications?limit=${LIST_LIMIT}`, {
          headers: { Accept: "application/json" },
        })
        if (!res.ok) throw new Error(String(res.status))
        const data = (await res.json()) as {
          notifications?: NotificationItem[]
          unreadCount?: number
        }
        items = data.notifications ?? []
        unreadCount = Number(data.unreadCount ?? 0)
        hasLoaded = true
        status = "idle"
      } catch {
        // Keep what is on screen; only an empty panel shows the error.
        status = hasLoaded ? "idle" : "error"
      } finally {
        lastFetchAt = Date.now()
        inFlight = null
      }
    })()
    return inFlight
  }

  async function markRead(target: { ids: string[] } | { all: true }) {
    // Optimistic: the list updates at once, the server confirms the count.
    const now = new Date().toISOString()
    const ids = "ids" in target ? new Set(target.ids) : null
    const changed = items.filter((item) => !item.readAt && (ids === null || ids.has(item.id)))
    if (changed.length === 0 && ids !== null) return
    items = items.map((item) =>
      !item.readAt && (ids === null || ids.has(item.id)) ? { ...item, readAt: now } : item,
    )
    unreadCount = ids === null ? 0 : Math.max(0, unreadCount - changed.length)
    try {
      const res = await fetch("/api/notes/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(target),
      })
      if (!res.ok) throw new Error(String(res.status))
      const data = (await res.json()) as { unreadCount?: number }
      unreadCount = Number(data.unreadCount ?? unreadCount)
    } catch {
      void refresh()
    }
  }

  /** Same-origin paths only. A /notes address is applied in place when Notes is already open. */
  function openItem(event: MouseEvent, item: NotificationItem) {
    if (!item.readAt) void markRead({ ids: [item.id] })
    if (!item.url || !item.url.startsWith("/") || item.url.startsWith("//")) return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
    const target = new URL(item.url, window.location.origin)
    if (target.pathname === "/notes" && window.location.pathname === "/notes") {
      event.preventDefault()
      open = false
      window.history.pushState(null, "", `${target.pathname}${target.search}`)
      window.dispatchEvent(new PopStateEvent("popstate"))
    }
  }

  function handleFocus() {
    if (document.visibilityState !== "visible") return
    if (Date.now() - lastFetchAt < FOCUS_REFRESH_MIN_MS) return
    void refresh()
  }

  onMount(() => {
    void refresh()
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh()
    }, POLL_MS)
    return () => window.clearInterval(timer)
  })
</script>

{#snippet itemContent(item: NotificationItem)}
  <span class="notification-bell__dot" aria-hidden="true"></span>
  <span class="notification-bell__text">
    <span class="notification-bell__meta">
      <span>{kindLabel(item.kind)}</span>
      <span aria-hidden="true">·</span>
      <time datetime={item.createdAt}>{relativeTime(item.createdAt)}</time>
      {#if !item.readAt}
        <span class="notification-bell__sr">{messages["notifications.unread"]}</span>
      {/if}
    </span>
    <span class="notification-bell__item-title">{item.title}</span>
    {#if item.body}
      <span class="notification-bell__item-body">{item.body}</span>
    {/if}
  </span>
{/snippet}

<svelte:window onfocus={handleFocus} />
<svelte:document onvisibilitychange={handleFocus} />

<Popover
  bind:open
  onOpenChange={(next: boolean) => {
    if (next) void refresh()
  }}
>
  <PopoverTrigger
    class="notification-bell__trigger"
    aria-label={triggerLabel}
    title={messages["notifications.bell"]}
    data-unread={unreadCount > 0 ? "true" : undefined}
  >
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M10.268 21a2 2 0 0 0 3.464 0" />
      <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
    </svg>
    {#if unreadCount > 0}
      <span class="notification-bell__badge" aria-hidden="true">{badge}</span>
    {/if}
  </PopoverTrigger>

  <PopoverContent
    class="notification-bell__panel"
    side="bottom"
    align="end"
    sideOffset={8}
    collisionPadding={10}
  >
    <div class="notification-bell__head">
      <PopoverTitle class="notification-bell__title">{messages["notifications.title"]}</PopoverTitle>
      {#if unreadCount > 0}
        <button type="button" class="notification-bell__mark" onclick={() => void markRead({ all: true })}>
          {messages["notifications.markAllRead"]}
        </button>
      {/if}
    </div>

    <div class="notification-bell__body" aria-live="polite">
      {#if status === "error"}
        <div class="notification-bell__state">
          <p>{messages["notifications.loadFailed"]}</p>
          <button type="button" class="notification-bell__mark" onclick={() => void refresh()}>
            {messages["notifications.retry"]}
          </button>
        </div>
      {:else if !hasLoaded}
        <div class="notification-bell__state"><p>{messages["notesModule.loading"]}</p></div>
      {:else if items.length === 0}
        <div class="notification-bell__state">
          <p class="notification-bell__state-title">{messages["notifications.empty"]}</p>
          <p>{messages["notifications.emptyHint"]}</p>
        </div>
      {:else}
        <ul class="notification-bell__list">
          {#each items as item (item.id)}
            <li>
              {#if item.url}
                <a
                  class="notification-bell__item"
                  data-unread={item.readAt ? undefined : "true"}
                  href={item.url}
                  onclick={(event) => openItem(event, item)}
                >
                  {@render itemContent(item)}
                </a>
              {:else}
                <button
                  type="button"
                  class="notification-bell__item"
                  data-unread={item.readAt ? undefined : "true"}
                  onclick={(event) => openItem(event, item)}
                >
                  {@render itemContent(item)}
                </button>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </div>

    <a class="notification-bell__foot" href="/notes/settings?section=notifications">
      {messages["notifications.settingsLink"]}
    </a>
  </PopoverContent>
</Popover>

<style>
  :global(.notification-bell__trigger) {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    margin-right: 0.35rem;
    padding: 0;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    background: var(--color-surface-subtle);
    color: var(--color-secondary);
    cursor: pointer;
    flex-shrink: 0;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      color 150ms ease,
      box-shadow 150ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    :global(.notification-bell__trigger:hover) {
      border-color: color-mix(in srgb, var(--color-tertiary) 45%, var(--color-border));
      color: var(--color-primary);
    }
  }

  :global(.notification-bell__trigger[data-open]),
  :global(.notification-bell__trigger[aria-expanded="true"]) {
    border-color: var(--color-tertiary);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-tertiary) 18%, transparent);
    color: var(--color-primary);
  }

  :global(.notification-bell__trigger[data-unread="true"]) {
    color: var(--color-primary);
  }

  :global(.notification-bell__trigger:focus-visible) {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .notification-bell__badge {
    position: absolute;
    top: -5px;
    right: -5px;
    min-width: 17px;
    height: 17px;
    padding: 0 4px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 999px;
    border: 1.5px solid var(--color-surface);
    background: var(--color-tertiary);
    color: #fff;
    font-size: 0.62rem;
    font-weight: 800;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    box-sizing: border-box;
  }

  :global(.notification-bell__panel) {
    width: min(23rem, calc(100vw - 1.25rem));
    max-height: min(32rem, calc(100dvh - 5rem));
    display: flex;
    flex-direction: column;
    padding: 0;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: var(--shadow-modal);
    overflow: hidden;
    z-index: 120;
    transform-origin: var(--transform-origin);
    transition:
      opacity 160ms var(--ease-out, ease-out),
      transform 160ms var(--ease-out, ease-out);
  }

  :global(.notification-bell__panel[data-starting-style]),
  :global(.notification-bell__panel[data-ending-style]) {
    opacity: 0;
    transform: scale(0.96);
  }

  .notification-bell__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    min-height: 44px;
    padding: 0.35rem 0.5rem 0.35rem 0.85rem;
    border-bottom: 1px solid var(--color-border);
  }

  :global(.notification-bell__title) {
    margin: 0;
    font-size: 0.9rem;
    font-weight: 700;
  }

  .notification-bell__mark {
    min-height: 32px;
    padding: 0 0.6rem;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--color-tertiary);
    font: inherit;
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
  }

  .notification-bell__mark:hover {
    background: var(--color-surface-hover);
  }

  .notification-bell__mark:focus-visible,
  .notification-bell__item:focus-visible,
  .notification-bell__foot:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: -2px;
  }

  .notification-bell__body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: thin;
  }

  .notification-bell__state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3rem;
    padding: 1.75rem 1.25rem;
    text-align: center;
    color: var(--color-secondary);
    font-size: 0.84rem;
    line-height: 1.5;
  }

  .notification-bell__state p {
    margin: 0;
  }

  .notification-bell__state-title {
    color: var(--color-primary);
    font-weight: 600;
  }

  .notification-bell__list {
    list-style: none;
    margin: 0;
    padding: 4px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .notification-bell__item {
    display: grid;
    grid-template-columns: 8px minmax(0, 1fr);
    align-items: start;
    gap: 0.6rem;
    width: 100%;
    padding: 0.6rem 0.65rem;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
    box-sizing: border-box;
  }

  .notification-bell__item:hover {
    background: var(--color-surface-hover);
  }

  .notification-bell__item[data-unread="true"] {
    background: var(--color-tertiary-soft);
  }

  .notification-bell__item[data-unread="true"]:hover {
    background: color-mix(in oklab, var(--color-tertiary) 17%, var(--color-surface));
  }

  .notification-bell__dot {
    width: 8px;
    height: 8px;
    margin-top: 0.36rem;
    border-radius: 999px;
    background: transparent;
  }

  .notification-bell__item[data-unread="true"] .notification-bell__dot {
    background: var(--color-tertiary);
  }

  .notification-bell__text {
    display: flex;
    flex-direction: column;
    gap: 0.12rem;
    min-width: 0;
  }

  .notification-bell__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    font-size: 0.7rem;
    font-weight: 600;
    color: var(--color-secondary);
  }

  .notification-bell__item-title {
    font-size: 0.86rem;
    font-weight: 500;
    line-height: 1.35;
    color: var(--color-primary);
    overflow-wrap: anywhere;
  }

  .notification-bell__item[data-unread="true"] .notification-bell__item-title {
    font-weight: 700;
  }

  .notification-bell__item-body {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
    font-size: 0.8rem;
    line-height: 1.45;
    color: var(--color-secondary);
    white-space: pre-line;
    overflow-wrap: anywhere;
  }

  .notification-bell__sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
  }

  .notification-bell__foot {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 40px;
    border-top: 1px solid var(--color-border);
    color: var(--color-secondary);
    font-size: 0.78rem;
    font-weight: 600;
    text-decoration: none;
  }

  .notification-bell__foot:hover {
    background: var(--color-surface-hover);
    color: var(--color-primary);
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.notification-bell__trigger),
    :global(.notification-bell__panel) {
      transition: none;
    }
  }
</style>
