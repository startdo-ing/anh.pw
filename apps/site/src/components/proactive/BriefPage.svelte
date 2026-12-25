<!--
  /notes/brief: today's brief (or this week's review) and the earlier ones.
  The kind and the date live in the address (`?kind=weekly`, `?date=2026-12-24`),
  so a notification can link straight to the brief it announced and Back works.
-->
<script lang="ts">
  import { getMessages, type Locale, localeToDateLocale } from "../../lib/i18n"
  import { proactiveT, weekKeyRange } from "../../lib/proactive/clientT"
  import { renderBriefTitle } from "../../lib/proactive/render"
  import type {
    BriefData,
    BriefHistoryEntry,
    StoredBrief,
  } from "../../lib/proactive/types"
  import BriefView from "./BriefView.svelte"

  type Kind = "daily" | "weekly"
  type Channel = "inapp" | "telegram" | "webpush"

  type ViewState =
    | { status: "loading" }
    | { status: "error" }
    | { status: "notFound" }
    | { status: "stored"; brief: StoredBrief }
    | { status: "live"; data: BriefData }

  interface Props {
    locale: Locale
    /** Today and the current ISO week in the notes timezone. */
    todayKey: string
    weekKey: string
    timezone: string
    initialKind: Kind
    /** The period in the address, or null for the current one. */
    initialDate: string | null
    initialBrief: StoredBrief | null
    /** Built from live data when the current period has no stored brief yet. */
    initialLive: BriefData | null
    initialHistory: { items: BriefHistoryEntry[]; total: number }
    enabled: { daily: boolean; weekly: boolean }
  }

  const {
    locale,
    todayKey,
    weekKey,
    timezone,
    initialKind,
    initialDate,
    initialBrief,
    initialLive,
    initialHistory,
    enabled,
  }: Props = $props()

  const HISTORY_PAGE = 30
  const CHANNELS: Channel[] = ["inapp", "telegram", "webpush"]

  const messages = $derived(getMessages(locale))
  const t = $derived(proactiveT(messages))
  const dateLocale = $derived(localeToDateLocale(locale))

  // svelte-ignore state_referenced_locally
  let kind = $state<Kind>(initialKind)
  // svelte-ignore state_referenced_locally
  let date = $state<string | null>(initialDate)
  // svelte-ignore state_referenced_locally
  let view = $state.raw<ViewState>(
    initialBrief
      ? { status: "stored", brief: initialBrief }
      : initialLive
        ? { status: "live", data: initialLive }
        : { status: "notFound" },
  )
  // svelte-ignore state_referenced_locally
  let history = $state.raw<BriefHistoryEntry[]>(initialHistory.items)
  // svelte-ignore state_referenced_locally
  let historyTotal = $state(initialHistory.total)
  let historyBusy = $state(false)
  let historyFailed = $state(false)

  let requestId = 0
  let contentEl = $state<HTMLElement | null>(null)
  let historyEl = $state<HTMLElement | null>(null)

  const currentKey = $derived(kind === "daily" ? todayKey : weekKey)
  const selectedKey = $derived(date ?? currentKey)
  const isCurrent = $derived(selectedKey === currentKey)
  const earlier = $derived(history.filter((entry) => entry.periodKey !== currentKey))
  const shownData = $derived(
    view.status === "stored" ? view.brief.data : view.status === "live" ? view.data : null,
  )
  const title = $derived(
    shownData ? renderBriefTitle(shownData, { t, dateLocale }) : periodLabel(kind, selectedKey),
  )
  const switchedOff = $derived(kind === "daily" ? !enabled.daily : !enabled.weekly)

  const timeFormat = $derived(
    new Intl.DateTimeFormat(dateLocale, {
      day: "numeric",
      month: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: timezone,
    }),
  )

  // On phones the history is a scrolling strip: keep the open brief in view.
  $effect(() => {
    void selectedKey
    void kind
    const active = historyEl?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!historyEl || !active) return
    if (historyEl.scrollWidth <= historyEl.clientWidth) return
    const target = active.offsetLeft - (historyEl.clientWidth - active.offsetWidth) / 2
    historyEl.scrollTo({ left: Math.max(0, target) })
  })

  function formatWhen(iso: string | undefined): string {
    if (!iso) return ""
    const parsed = new Date(iso)
    return Number.isNaN(parsed.getTime()) ? "" : timeFormat.format(parsed)
  }

  function formatDay(dateKey: string, withWeekday: boolean): string {
    const [year, month, day] = dateKey.split("-").map(Number)
    const options: Intl.DateTimeFormatOptions = { day: "numeric", month: "numeric", timeZone: "UTC" }
    if (withWeekday) options.weekday = "short"
    if (dateKey.slice(0, 4) !== todayKey.slice(0, 4)) options.year = "numeric"
    return new Intl.DateTimeFormat(dateLocale, options).format(
      new Date(Date.UTC(year, month - 1, day)),
    )
  }

  function periodLabel(forKind: Kind, periodKey: string): string {
    if (forKind === "daily") return formatDay(periodKey, true)
    const range = weekKeyRange(periodKey)
    const week = t("proactive.page.week", { week: Number(periodKey.slice(-2)) })
    return range
      ? `${week} · ${formatDay(range.startDateKey, false)} – ${formatDay(range.endDateKey, false)}`
      : week
  }

  function hrefFor(nextKind: Kind, nextDate: string | null): string {
    const search = new URLSearchParams()
    if (nextKind === "weekly") search.set("kind", "weekly")
    if (nextDate) search.set("date", nextDate)
    const qs = search.toString()
    return qs ? `/notes/brief?${qs}` : "/notes/brief"
  }

  function writeAddress(replace: boolean) {
    let href = hrefFor(kind, date)
    const lang = new URLSearchParams(window.location.search).get("lang")
    if (lang) href += `${href.includes("?") ? "&" : "?"}lang=${encodeURIComponent(lang)}`
    if (href === `${window.location.pathname}${window.location.search}`) return
    if (replace) window.history.replaceState(null, "", href)
    else window.history.pushState(null, "", href)
  }

  async function fetchJson<T>(url: string): Promise<{ status: number; data: T | null }> {
    const res = await fetch(url, { headers: { Accept: "application/json" } })
    const data = (await res.json().catch(() => null)) as T | null
    return { status: res.status, data }
  }

  /** Loads the brief for the open kind and date: the stored one, else a live view of the current period. */
  async function loadView() {
    const id = ++requestId
    const forKind = kind
    const key = selectedKey
    const current = isCurrent
    view = { status: "loading" }
    try {
      const stored = await fetchJson<{ brief?: StoredBrief }>(
        `/api/notes/brief?kind=${forKind}&date=${encodeURIComponent(key)}`,
      )
      if (id !== requestId) return
      if (stored.status === 200 && stored.data?.brief) {
        view = { status: "stored", brief: stored.data.brief }
        return
      }
      if (stored.status !== 404) {
        view = { status: "error" }
        return
      }
      if (!current) {
        view = { status: "notFound" }
        return
      }
      const preview = await fetchJson<{ data?: BriefData }>(`/api/notes/brief/preview?kind=${forKind}`)
      if (id !== requestId) return
      view = preview.data?.data ? { status: "live", data: preview.data.data } : { status: "error" }
    } catch {
      if (id === requestId) view = { status: "error" }
    }
  }

  async function loadHistory(reset: boolean) {
    if (historyBusy) return
    historyBusy = true
    historyFailed = false
    const forKind = kind
    const offset = reset ? 0 : history.length
    try {
      const result = await fetchJson<{ items?: BriefHistoryEntry[]; total?: number }>(
        `/api/notes/brief?kind=${forKind}&limit=${HISTORY_PAGE}&offset=${offset}`,
      )
      if (forKind !== kind) return
      if (result.status !== 200 || !result.data?.items) {
        historyFailed = true
        return
      }
      history = reset ? result.data.items : [...history, ...result.data.items]
      historyTotal = result.data.total ?? history.length
    } catch {
      historyFailed = true
    } finally {
      historyBusy = false
    }
  }

  function isPlainClick(event: MouseEvent): boolean {
    return !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
  }

  function openDate(event: MouseEvent, nextDate: string | null) {
    if (!isPlainClick(event)) return
    event.preventDefault()
    if (nextDate === date) return
    date = nextDate
    writeAddress(false)
    contentEl?.scrollTo({ top: 0 })
    void loadView()
  }

  function openKind(event: MouseEvent, nextKind: Kind) {
    if (!isPlainClick(event)) return
    event.preventDefault()
    if (nextKind === kind) return
    kind = nextKind
    date = null
    history = []
    historyTotal = 0
    writeAddress(false)
    contentEl?.scrollTo({ top: 0 })
    void loadView()
    void loadHistory(true)
  }

  function handlePopState() {
    const params = new URLSearchParams(window.location.search)
    const nextKind: Kind = params.get("kind") === "weekly" ? "weekly" : "daily"
    const rawDate = params.get("date")
    const pattern = nextKind === "daily" ? /^\d{4}-\d{2}-\d{2}$/ : /^\d{4}-W\d{2}$/
    const nextDate = rawDate && pattern.test(rawDate) ? rawDate : null
    const kindChanged = nextKind !== kind
    if (!kindChanged && nextDate === date) return
    kind = nextKind
    date = nextDate
    if (kindChanged) {
      history = []
      historyTotal = 0
      void loadHistory(true)
    }
    void loadView()
  }
</script>

<svelte:window onpopstate={handlePopState} />

<div class="brief-page">
  <header class="brief-page__top">
    <a class="brief-page__back" href="/notes" aria-label={messages["proactive.page.back"]}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m15 18-6-6 6-6" />
      </svg>
      <span>{messages["proactive.page.back"]}</span>
    </a>
    <p class="brief-page__name">{messages["proactive.page.title"]}</p>

    <nav class="brief-page__kinds" aria-label={messages["proactive.page.kindLabel"]}>
      {#each ["daily", "weekly"] as const as option (option)}
        <a
          href={hrefFor(option, null)}
          aria-current={kind === option ? "page" : undefined}
          onclick={(event) => openKind(event, option)}
        >
          {messages[`proactive.page.kind.${option}`]}
        </a>
      {/each}
    </nav>

    <a
      class="brief-page__settings"
      href={`/notes/settings?section=${kind === "daily" ? "brief" : "weeklyReview"}`}
      aria-label={messages["proactive.page.settings"]}
      title={messages["proactive.page.settings"]}
    >
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 6h10M18 6h2M4 12h3M11 12h9M4 18h12M20 18h0" />
        <circle cx="16" cy="6" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="18" cy="18" r="2" />
      </svg>
      <span>{messages["proactive.page.settings"]}</span>
    </a>
  </header>

  <div class="brief-page__layout">
    <nav class="brief-page__history" aria-label={messages["proactive.page.history"]} bind:this={historyEl}>
      <ul>
        <li>
          <a
            class="brief-page__entry"
            href={hrefFor(kind, null)}
            aria-current={isCurrent ? "page" : undefined}
            onclick={(event) => openDate(event, null)}
          >
            <span class="brief-page__entry-label">
              {messages[kind === "daily" ? "proactive.page.today" : "proactive.page.thisWeek"]}
            </span>
          </a>
        </li>
      </ul>

      <p class="brief-page__history-title">{messages["proactive.page.history"]}</p>
      {#if earlier.length > 0}
        <ul>
          {#each earlier as entry (entry.periodKey)}
            <li>
              <a
                class="brief-page__entry"
                href={hrefFor(kind, entry.periodKey)}
                aria-current={selectedKey === entry.periodKey ? "page" : undefined}
                onclick={(event) => openDate(event, entry.periodKey)}
              >
                <span class="brief-page__entry-label">{periodLabel(kind, entry.periodKey)}</span>
                {#if entry.isEmpty}
                  <span class="brief-page__entry-note">{messages["proactive.page.historyEmptyBadge"]}</span>
                {/if}
              </a>
            </li>
          {/each}
        </ul>
        {#if history.length < historyTotal}
          <button type="button" class="brief-page__older" disabled={historyBusy} onclick={() => void loadHistory(false)}>
            {messages["proactive.page.older"]}
          </button>
        {/if}
      {:else if historyBusy}
        <p class="brief-page__history-empty">{messages["proactive.page.loading"]}</p>
      {:else if historyFailed}
        <button type="button" class="brief-page__older" onclick={() => void loadHistory(true)}>
          {messages["proactive.page.retry"]}
        </button>
      {:else}
        <p class="brief-page__history-empty">{messages["proactive.page.historyEmpty"]}</p>
      {/if}
    </nav>

    <main class="brief-page__content" bind:this={contentEl}>
      <div class="brief-page__inner" aria-busy={view.status === "loading"}>
        <header class="brief-page__head">
          <h1>{title}</h1>
          {#if view.status === "live"}
            <p class="brief-page__status">
              <span class="brief-page__chip" data-tone="live">{messages["proactive.page.live"]}</span>
              <span>{messages["proactive.page.liveNote"]}</span>
            </p>
          {:else if view.status === "stored"}
            {@const delivered = view.brief.delivered}
            <p class="brief-page__status">
              {#if delivered.at}
                <span>
                  {t("proactive.page.sentAt", { when: formatWhen(delivered.at) })}
                  {#if delivered.trigger}
                    · {messages[`proactive.page.trigger.${delivered.trigger}`]}
                  {/if}
                </span>
                {#each CHANNELS as channel (channel)}
                  {@const result = delivered.channels?.[channel]}
                  {#if result && result !== "skipped"}
                    <span class="brief-page__chip" data-tone={result}>
                      {messages[`settings.channel.${channel}`]} · {messages[`proactive.delivery.${result}`]}
                    </span>
                  {/if}
                {/each}
              {:else}
                <span>{t("proactive.page.builtAt", { when: formatWhen(view.brief.updatedAt) })}</span>
              {/if}
            </p>
          {/if}
        </header>

        {#if switchedOff && isCurrent && view.status !== "loading"}
          <p class="brief-page__notice">
            <span>{messages[kind === "daily" ? "proactive.page.off" : "proactive.page.offReview"]}</span>
            <a href={`/notes/settings?section=${kind === "daily" ? "brief" : "weeklyReview"}`}>
              {messages["proactive.page.openSettings"]}
            </a>
          </p>
        {/if}

        {#if view.status === "loading"}
          <div class="brief-page__skeleton" role="status">
            <span class="brief-page__sr">{messages["proactive.page.loading"]}</span>
            <div></div><div></div><div></div>
          </div>
        {:else if view.status === "error"}
          <div class="brief-page__state" role="alert">
            <p>{messages["proactive.page.error"]}</p>
            <button type="button" class="brief-page__btn" onclick={() => void loadView()}>
              {messages["proactive.page.retry"]}
            </button>
          </div>
        {:else if view.status === "notFound"}
          <div class="brief-page__state">
            <p>{messages["proactive.page.notFound"]}</p>
            <a class="brief-page__btn" href={hrefFor(kind, null)} onclick={(event) => openDate(event, null)}>
              {messages["proactive.page.goToday"]}
            </a>
          </div>
        {:else if view.status === "stored"}
          <BriefView data={view.brief.data} summary={view.brief.summary} {messages} {locale} hideTitle />
        {:else}
          <BriefView data={view.data} {messages} {locale} hideTitle />
        {/if}
      </div>
    </main>
  </div>
</div>

<style>
  .brief-page {
    display: flex;
    flex-direction: column;
    height: 100dvh;
    min-height: 0;
    background: var(--color-neutral);
    color: var(--color-primary);
  }

  .brief-page__top {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 52px;
    padding: 0 1rem;
    padding-top: env(safe-area-inset-top, 0px);
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface);
  }

  .brief-page__back,
  .brief-page__settings {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 40px;
    min-width: 40px;
    padding: 0 0.6rem 0 0.35rem;
    border-radius: var(--radius-md, 6px);
    color: var(--color-secondary);
    font-size: 0.86rem;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
    box-sizing: border-box;
  }

  .brief-page__settings {
    padding: 0 0.65rem;
    justify-content: center;
  }

  .brief-page__back:hover,
  .brief-page__settings:hover {
    background: var(--color-surface-hover);
    color: var(--color-primary);
  }

  .brief-page__name {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
    white-space: nowrap;
  }

  .brief-page__kinds {
    display: inline-flex;
    gap: 2px;
    margin-left: auto;
    padding: 3px;
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface-subtle);
    border: 1px solid var(--color-border);
  }

  .brief-page__kinds a {
    display: inline-flex;
    align-items: center;
    min-height: 34px;
    padding: 0 0.75rem;
    border-radius: var(--radius-sm, 4px);
    color: var(--color-secondary);
    font-size: 0.84rem;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .brief-page__kinds a:hover {
    color: var(--color-primary);
  }

  /* Selection is a fill and a heavier weight: no edge bars. */
  .brief-page__kinds a[aria-current="page"] {
    background: var(--color-surface);
    color: var(--color-primary);
    font-weight: 700;
    box-shadow: var(--shadow-card);
  }

  .brief-page a:focus-visible,
  .brief-page button:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .brief-page__layout {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 15.5rem minmax(0, 1fr);
  }

  .brief-page__history {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding: 1.1rem 0.75rem 2rem;
    border-right: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    overflow-y: auto;
    scrollbar-width: thin;
  }

  .brief-page__history ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .brief-page__history-title {
    margin: 0.75rem 0 0.1rem;
    padding: 0 0.65rem;
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--color-secondary);
  }

  .brief-page__entry {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    min-height: 40px;
    padding: 0.2rem 0.65rem;
    border-radius: var(--radius-md, 6px);
    color: var(--color-secondary);
    font-size: 0.88rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    text-decoration: none;
    box-sizing: border-box;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .brief-page__entry:hover {
    background: var(--color-surface-hover);
    color: var(--color-primary);
  }

  .brief-page__entry[aria-current="page"] {
    background: var(--color-surface-active);
    color: var(--color-primary);
    font-weight: 700;
  }

  .brief-page__entry-label {
    min-width: 0;
  }

  .brief-page__entry-note {
    flex-shrink: 0;
    font-size: 0.7rem;
    font-weight: 500;
    color: var(--color-secondary);
  }

  .brief-page__history-empty {
    margin: 0;
    padding: 0.2rem 0.65rem;
    font-size: 0.82rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .brief-page__older {
    align-self: flex-start;
    min-height: 40px;
    margin-top: 0.3rem;
    padding: 0 0.65rem;
    border: none;
    border-radius: var(--radius-md, 6px);
    background: transparent;
    color: var(--color-tertiary);
    font: inherit;
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }

  .brief-page__older:hover:not(:disabled) {
    background: var(--color-surface-hover);
  }

  .brief-page__older:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .brief-page__content {
    min-width: 0;
    overflow-y: auto;
    scrollbar-width: thin;
  }

  .brief-page__inner {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
    max-width: 44rem;
    margin: 0 auto;
    padding: 1.6rem 1.5rem 3rem;
    padding-bottom: calc(3rem + env(safe-area-inset-bottom, 0px));
    box-sizing: border-box;
  }

  .brief-page__head h1 {
    margin: 0;
    font-size: 1.45rem;
    font-weight: 700;
    line-height: 1.25;
    color: var(--color-primary);
    text-wrap: balance;
  }

  .brief-page__status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem 0.5rem;
    margin: 0.45rem 0 0;
    font-size: 0.84rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .brief-page__chip {
    display: inline-flex;
    align-items: center;
    padding: 0.1rem 0.55rem;
    border-radius: 999px;
    background: var(--color-surface-active);
    color: var(--color-primary);
    font-size: 0.74rem;
    font-weight: 700;
    white-space: nowrap;
  }

  .brief-page__chip[data-tone="sent"] {
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }

  .brief-page__chip[data-tone="failed"] {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }

  .brief-page__chip[data-tone="live"] {
    background: var(--color-accent-cobalt-soft);
    color: var(--color-accent-cobalt);
  }

  .brief-page__notice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem 1rem;
    margin: 0;
    padding: 0.7rem 0.9rem;
    border-radius: var(--radius-lg, 10px);
    background: var(--color-accent-amber-soft);
    color: var(--color-primary);
    font-size: 0.86rem;
    line-height: 1.5;
  }

  .brief-page__notice a {
    color: var(--color-primary);
    font-weight: 700;
    text-underline-offset: 3px;
    white-space: nowrap;
  }

  .brief-page__state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.8rem;
    padding: 2.4rem 1rem;
    border: 1px dashed var(--color-border-strong);
    border-radius: var(--radius-lg, 10px);
    text-align: center;
  }

  .brief-page__state p {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--color-primary);
  }

  .brief-page__btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 40px;
    padding: 0 0.95rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.86rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
  }

  .brief-page__btn:hover {
    background: var(--color-surface-hover);
  }

  .brief-page__skeleton {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .brief-page__skeleton div {
    height: 7.5rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
    animation: brief-pulse 1.4s ease-in-out infinite;
  }

  .brief-page__skeleton div:nth-child(3) {
    height: 5rem;
  }

  .brief-page__sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  @keyframes brief-pulse {
    50% {
      opacity: 0.55;
    }
  }

  @media (max-width: 859px) {
    .brief-page__layout {
      display: flex;
      flex-direction: column;
    }

    .brief-page__history {
      flex-shrink: 0;
      flex-direction: row;
      align-items: center;
      gap: 0.4rem;
      padding: 0.5rem 0.75rem;
      border-right: none;
      border-bottom: 1px solid var(--color-border);
      overflow-x: auto;
      overflow-y: hidden;
      scrollbar-width: none;
      overscroll-behavior-x: contain;
    }

    .brief-page__history::-webkit-scrollbar {
      display: none;
    }

    .brief-page__history ul {
      flex-direction: row;
      flex-shrink: 0;
      gap: 4px;
    }

    .brief-page__history-title {
      flex-shrink: 0;
      margin: 0 0.1rem 0 0.4rem;
      padding: 0;
    }

    .brief-page__entry {
      padding: 0 0.8rem;
      border: 1px solid var(--color-border);
      background: var(--color-surface);
      white-space: nowrap;
    }

    .brief-page__entry[aria-current="page"] {
      border-color: var(--color-border-strong);
      background: var(--color-surface-active);
    }

    .brief-page__history-empty {
      flex-shrink: 0;
      padding: 0;
      white-space: nowrap;
    }

    .brief-page__older {
      flex-shrink: 0;
      margin-top: 0;
    }

    .brief-page__inner {
      padding: 1.1rem 0.9rem 2.5rem;
      padding-bottom: calc(2.5rem + env(safe-area-inset-bottom, 0px));
    }

    .brief-page__head h1 {
      font-size: 1.25rem;
    }
  }

  @media (max-width: 559px) {
    .brief-page__top {
      gap: 0.35rem;
      padding: 0 0.5rem;
      padding-top: env(safe-area-inset-top, 0px);
    }

    .brief-page__name,
    .brief-page__back span,
    .brief-page__settings span {
      display: none;
    }

    .brief-page__back {
      justify-content: center;
      padding: 0;
    }

    .brief-page__settings {
      padding: 0;
    }

    .brief-page__kinds {
      margin: 0 auto;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .brief-page__skeleton div {
      animation: none;
    }

    .brief-page__kinds a,
    .brief-page__entry {
      transition: none;
    }
  }
</style>
