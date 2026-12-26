<!--
  Calendars the owner follows: add one, see how each is doing, refresh, pause,
  hide from the calendar, remove. The address is typed here once and never
  comes back from the server: rows show its host and a masked tail.
-->
<script lang="ts">
  import { onMount } from "svelte"
  import { type Locale, localeToDateLocale, type Messages } from "../../lib/i18n"
  import { CALENDAR_EVENT_HUES } from "../../lib/notes/calendarLayout"
  import {
    addSubscription,
    fetchSubscriptions,
    patchSubscription,
    type RefreshResult,
    refreshSubscriptionNow,
    removeSubscription,
  } from "../../lib/sync/client"
  import { fill, intervalLabel, relativeTime } from "../../lib/sync/format"
  import {
    maskedAddress,
    SUBSCRIPTION_DEFAULT_REFRESH,
    SUBSCRIPTION_MAX_COUNT,
    SUBSCRIPTION_NAME_MAX,
    SUBSCRIPTION_REFRESH_CHOICES,
    type SubscriptionDto,
    type SubscriptionErrorCode,
  } from "../../lib/sync/model"

  interface Props {
    messages: Messages
    locale: Locale
    /** "Calendar sync" as saved: while it is off nothing is refreshed or shown. */
    syncEnabled: boolean
  }

  const { messages, locale, syncEnabled }: Props = $props()
  const uid = $props.id()

  let subscriptions = $state.raw<SubscriptionDto[]>([])
  let loadState = $state<"loading" | "ready" | "error">("loading")
  let now = $state(Date.now())

  let formOpen = $state(false)
  let name = $state("")
  let address = $state("")
  let color = $state(0)
  let refreshMinutes = $state<number>(SUBSCRIPTION_DEFAULT_REFRESH)
  let adding = $state(false)
  let formError = $state("")

  /** Row id → what it is doing right now. */
  let busy = $state<Record<string, "refresh" | "save" | "remove">>({})
  let confirmRemoveId = $state<string | null>(null)
  /** Row id → one-line result of the last thing the owner did to it. */
  let rowNotice = $state<Record<string, { tone: "ok" | "error"; text: string }>>({})

  const dateLocale = $derived(localeToDateLocale(locale))
  const atLimit = $derived(subscriptions.length >= SUBSCRIPTION_MAX_COUNT)
  const colorNames = $derived(
    CALENDAR_EVENT_HUES.map((_, index) => messages[`sync.color.${index}` as keyof Messages] ?? ""),
  )

  function intervalText(minutes: number): string {
    return intervalLabel(minutes, {
      minutes: messages["sync.interval.minutes"],
      hours: messages["sync.interval.hours"],
      day: messages["sync.interval.day"],
    })
  }

  function errorText(code: SubscriptionErrorCode | "not_found" | null, status: number | null): string {
    if (code === "http" && status) return fill(messages["sync.error.http"], { status })
    const key = `sync.error.${code ?? "failed"}` as keyof Messages
    return messages[key] ?? messages["sync.error.failed"]
  }

  function refreshText(result: RefreshResult): { tone: "ok" | "error"; text: string } {
    if (!result.ok) return { tone: "error", text: errorText(result.code, result.httpStatus) }
    if (result.status === "not_modified") return { tone: "ok", text: messages["sync.refresh.unchanged"] }
    const base = fill(messages["sync.refresh.done"], { count: result.events })
    return {
      tone: "ok",
      text: result.truncated ? `${base} ${messages["sync.refresh.truncated"]}` : base,
    }
  }

  async function load() {
    loadState = subscriptions.length > 0 ? "ready" : "loading"
    const result = await fetchSubscriptions()
    if (!result.ok) {
      loadState = "error"
      return
    }
    subscriptions = result.subscriptions
    now = Date.now()
    loadState = "ready"
  }

  onMount(() => {
    void load()
    const timer = setInterval(() => (now = Date.now()), 60_000)
    return () => clearInterval(timer)
  })

  function replaceRow(next: SubscriptionDto) {
    subscriptions = subscriptions.map((row) => (row.id === next.id ? next : row))
    now = Date.now()
  }

  function setBusy(id: string, what: "refresh" | "save" | "remove" | null) {
    const next = { ...busy }
    if (what) next[id] = what
    else delete next[id]
    busy = next
  }

  function openForm() {
    formOpen = true
    formError = ""
    color = subscriptions.length % CALENDAR_EVENT_HUES.length
  }

  async function add() {
    if (adding) return
    formError = ""
    if (!name.trim()) {
      formError = messages["sync.add.needName"]
      return
    }
    if (!/^(https|webcals?):\/\//i.test(address.trim()) && !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/i.test(address.trim())) {
      formError = messages["sync.add.needHttps"]
      return
    }
    adding = true
    const result = await addSubscription({
      name: name.trim(),
      url: address.trim(),
      color,
      refreshMinutes,
    })
    adding = false
    if (!result.ok) {
      // The server's wording is English only: say it in the page's language.
      formError =
        result.status === 400
          ? messages["sync.error.invalid_url"]
          : result.status === 409
            ? fill(messages["sync.add.limit"], { count: SUBSCRIPTION_MAX_COUNT })
            : result.status === 429
              ? messages["sync.error.tooMany"]
              : messages["sync.add.failed"]
      return
    }
    subscriptions = [...subscriptions, result.subscription]
    rowNotice = { ...rowNotice, [result.subscription.id]: refreshText(result.refresh) }
    // The address is not kept in the page once it is saved.
    name = ""
    address = ""
    formOpen = false
    now = Date.now()
  }

  function onFormKeydown(event: KeyboardEvent) {
    // The section is one big form: Enter here adds the calendar instead of saving settings.
    if (event.key === "Enter" && (event.target as HTMLElement).tagName !== "BUTTON") {
      event.preventDefault()
      void add()
    }
  }

  async function refresh(row: SubscriptionDto) {
    if (busy[row.id]) return
    setBusy(row.id, "refresh")
    const result = await refreshSubscriptionNow(row.id)
    setBusy(row.id, null)
    if (!result.ok) {
      rowNotice = {
        ...rowNotice,
        [row.id]: {
          tone: "error",
          text: result.status === 429 ? messages["sync.error.tooMany"] : messages["sync.error.failed"],
        },
      }
      return
    }
    if (result.subscription) replaceRow(result.subscription)
    rowNotice = { ...rowNotice, [row.id]: refreshText(result.refresh) }
  }

  async function patch(row: SubscriptionDto, change: Parameters<typeof patchSubscription>[1]) {
    if (busy[row.id]) return
    setBusy(row.id, "save")
    const result = await patchSubscription(row.id, change)
    setBusy(row.id, null)
    if (result.ok) {
      replaceRow(result.subscription)
      const { [row.id]: _cleared, ...rest } = rowNotice
      rowNotice = rest
    } else {
      rowNotice = {
        ...rowNotice,
        [row.id]: { tone: "error", text: messages["sync.error.saveFailed"] },
      }
    }
  }

  async function remove(row: SubscriptionDto) {
    if (busy[row.id]) return
    setBusy(row.id, "remove")
    const result = await removeSubscription(row.id)
    setBusy(row.id, null)
    confirmRemoveId = null
    if (result.ok || result.status === 404) {
      subscriptions = subscriptions.filter((item) => item.id !== row.id)
    } else {
      rowNotice = {
        ...rowNotice,
        [row.id]: { tone: "error", text: messages["sync.error.saveFailed"] },
      }
    }
  }

  function statusLine(row: SubscriptionDto): string {
    if (!row.lastAttemptAt) return messages["sync.status.never"]
    if (row.lastStatus === "error") {
      // With no success yet there are no earlier events to speak of.
      const key = row.lastSuccessAt ? "sync.status.failedAt" : "sync.status.failedNever"
      return fill(messages[key], {
        when: relativeTime(row.lastAttemptAt, now, dateLocale),
      })
    }
    return fill(messages["sync.status.refreshedAt"], {
      when: relativeTime(row.lastSuccessAt ?? row.lastAttemptAt, now, dateLocale),
    })
  }
</script>

<section class="settings-card subs" aria-labelledby="{uid}-title" data-sync-subscriptions>
  <h3 class="settings-card__title" id="{uid}-title">{messages["sync.subs.title"]}</h3>

  {#if !syncEnabled && subscriptions.length > 0}
    <p class="subs-off" role="status">{messages["sync.subs.offNote"]}</p>
  {/if}

  {#if loadState === "loading"}
    <p class="subs-state" role="status">{messages["sync.loading"]}</p>
  {:else if loadState === "error"}
    <div class="subs-state" role="alert">
      <p>{messages["sync.subs.loadFailed"]}</p>
      <button type="button" class="settings-btn" onclick={() => void load()}>
        {messages["sync.retry"]}
      </button>
    </div>
  {:else if subscriptions.length === 0 && !formOpen}
    <div class="subs-state subs-empty">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="3" y="4.5" width="18" height="16" rx="2.5" /><path d="M3 9.5h18M8 2.5v4M16 2.5v4" /><path d="M12 12.5v5M9.5 15h5" />
      </svg>
      <p class="subs-empty__title">{messages["sync.subs.empty.title"]}</p>
      <p>{messages["sync.subs.empty.body"]}</p>
    </div>
  {:else}
    <ul class="subs-list">
      {#each subscriptions as row (row.id)}
        {@const notice = rowNotice[row.id]}
        {@const working = busy[row.id]}
        <li
          class="sub"
          data-subscription={row.id}
          data-status={row.lastStatus ?? "new"}
          data-paused={row.enabled ? undefined : ""}
        >
          <div class="sub__head">
            <span class="sub__swatch" style:--event-hue={CALENDAR_EVENT_HUES[row.color]} aria-hidden="true"></span>
            <div class="sub__text">
              <p class="sub__name">
                <span class="sub__name-text">{row.name}</span>
                {#if !row.enabled}
                  <span class="settings-badge sub__badge" data-tone="muted">{messages["sync.badge.paused"]}</span>
                {:else if row.lastStatus === "error"}
                  <span class="settings-badge sub__badge" data-tone="error">{messages["sync.badge.failing"]}</span>
                {/if}
                {#if !row.showInCalendar}
                  <span class="settings-badge sub__badge" data-tone="muted">{messages["sync.badge.hidden"]}</span>
                {/if}
              </p>
              <p class="sub__meta">
                <span class="sub__address" title={messages["sync.subs.addressHint"]}>{maskedAddress(row.host, row.hint)}</span>
                <span aria-hidden="true">·</span>
                <span data-event-count>{fill(messages["sync.subs.eventCount"], { count: row.eventCount })}</span>
                <span aria-hidden="true">·</span>
                <span>{fill(messages["sync.subs.every"], { interval: intervalText(row.refreshMinutes) })}</span>
              </p>
              <p class="sub__meta" data-last-result>{statusLine(row)}</p>
              {#if row.lastStatus === "error" && !notice}
                <p class="sub__notice" data-tone="error">
                  {errorText(row.lastErrorCode, row.lastErrorStatus)}
                </p>
              {/if}
              {#if notice}
                <p class="sub__notice" data-tone={notice.tone} role="status">{notice.text}</p>
              {/if}
            </div>
          </div>

          {#if confirmRemoveId === row.id}
            <div class="sub__confirm" role="group" aria-label={messages["sync.subs.remove"]}>
              <p>{fill(messages["sync.subs.removeConfirm"], { name: row.name, count: row.eventCount })}</p>
              <div class="sub__actions">
                <button type="button" class="settings-btn sub__danger" disabled={Boolean(working)} onclick={() => void remove(row)} data-confirm-remove>
                  {working === "remove" ? messages["sync.subs.removing"] : messages["sync.subs.removeYes"]}
                </button>
                <button type="button" class="settings-btn settings-btn--ghost" onclick={() => (confirmRemoveId = null)}>
                  {messages["sync.cancel"]}
                </button>
              </div>
            </div>
          {:else}
            <div class="sub__actions">
              <button type="button" class="settings-btn" disabled={Boolean(working)} onclick={() => void refresh(row)} data-action="refresh">
                {working === "refresh" ? messages["sync.subs.refreshing"] : messages["sync.subs.refresh"]}
              </button>
              <button type="button" class="settings-btn" disabled={Boolean(working)} aria-pressed={!row.enabled} onclick={() => void patch(row, { enabled: !row.enabled })} data-action="pause">
                {row.enabled ? messages["sync.subs.pause"] : messages["sync.subs.resume"]}
              </button>
              <button type="button" class="settings-btn" disabled={Boolean(working)} aria-pressed={row.showInCalendar} onclick={() => void patch(row, { showInCalendar: !row.showInCalendar })} data-action="visibility">
                {row.showInCalendar ? messages["sync.subs.hide"] : messages["sync.subs.show"]}
              </button>
              <button type="button" class="settings-btn settings-btn--ghost sub__remove" disabled={Boolean(working)} onclick={() => (confirmRemoveId = row.id)} data-action="remove">
                {messages["sync.subs.remove"]}
              </button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if loadState === "ready"}
    {#if formOpen}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="sub-form" onkeydown={onFormKeydown} data-sync-add-form>
        <div class="sub-form__grid">
          <label class="sub-form__field" for="{uid}-name">
            <span>{messages["sync.add.name"]}</span>
            <input id="{uid}-name" type="text" maxlength={SUBSCRIPTION_NAME_MAX} autocomplete="off" placeholder={messages["sync.add.namePlaceholder"]} bind:value={name} />
          </label>
          <label class="sub-form__field sub-form__field--wide" for="{uid}-url">
            <span>{messages["sync.add.address"]}</span>
            <input id="{uid}-url" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://…/basic.ics" bind:value={address} />
            <small>{messages["sync.add.addressHint"]}</small>
          </label>
          <fieldset class="sub-form__field sub-form__colors">
            <legend>{messages["sync.add.color"]}</legend>
            <div class="sub-form__swatches">
              {#each CALENDAR_EVENT_HUES as hue, index (hue)}
                <label class="sub-form__swatch" title={colorNames[index]} style:--event-hue={hue}>
                  <input type="radio" name="{uid}-color" value={index} bind:group={color} aria-label={colorNames[index]} />
                  <span aria-hidden="true"></span>
                </label>
              {/each}
            </div>
          </fieldset>
          <label class="sub-form__field" for="{uid}-refresh">
            <span>{messages["sync.add.refresh"]}</span>
            <select id="{uid}-refresh" bind:value={refreshMinutes}>
              {#each SUBSCRIPTION_REFRESH_CHOICES as minutes (minutes)}
                <option value={minutes}>{intervalText(minutes)}</option>
              {/each}
            </select>
          </label>
        </div>
        {#if formError}
          <p class="sub__notice" data-tone="error" role="alert">{formError}</p>
        {/if}
        <div class="sub__actions">
          <button type="button" class="settings-btn settings-btn--primary" disabled={adding} onclick={() => void add()} data-action="add">
            {adding ? messages["sync.add.adding"] : messages["sync.add.submit"]}
          </button>
          <button type="button" class="settings-btn settings-btn--ghost" disabled={adding} onclick={() => { formOpen = false; address = ""; formError = "" }}>
            {messages["sync.cancel"]}
          </button>
        </div>
        <details class="sub-form__help">
          <summary>{messages["sync.add.help.title"]}</summary>
          <ul>
            <li>{messages["sync.add.help.google"]}</li>
            <li>{messages["sync.add.help.outlook"]}</li>
            <li>{messages["sync.add.help.apple"]}</li>
          </ul>
          <p>{messages["sync.add.help.secret"]}</p>
        </details>
      </div>
    {:else}
      <div class="subs-add">
        <button type="button" class="settings-btn" disabled={atLimit} onclick={openForm} data-action="open-add">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          {messages["sync.add.open"]}
        </button>
        {#if atLimit}
          <span class="settings-inline-note">{fill(messages["sync.add.limit"], { count: SUBSCRIPTION_MAX_COUNT })}</span>
        {/if}
      </div>
    {/if}
  {/if}
</section>

<style>
  .subs-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.6rem;
    margin: 0;
    padding: 1.6rem 1rem;
    text-align: center;
    font-size: 0.88rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .subs-state p {
    margin: 0;
    max-width: 34rem;
  }

  .subs-empty__title {
    font-weight: 650;
    color: var(--color-primary);
  }

  .subs-off {
    margin: 0;
    padding: 0.7rem 1rem;
    background: var(--color-accent-amber-soft);
    color: var(--color-primary);
    font-size: 0.84rem;
    line-height: 1.5;
  }

  .subs-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .sub {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    padding: 0.9rem 1rem;
  }

  .sub + .sub {
    border-top: 1px solid var(--color-border);
  }

  .sub__head {
    display: flex;
    align-items: flex-start;
    gap: 0.7rem;
    min-width: 0;
  }

  .sub__swatch {
    flex: none;
    width: 14px;
    height: 14px;
    margin-top: 0.22rem;
    border-radius: 4px;
    background: oklch(0.56 0.125 var(--event-hue, 250));
  }

  .sub[data-paused] .sub__swatch {
    opacity: 0.45;
  }

  .sub__text {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
    flex: 1;
  }

  .sub__name {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    margin: 0;
    font-size: 0.95rem;
    font-weight: 650;
    line-height: 1.35;
    color: var(--color-primary);
  }

  .sub__name-text {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .sub__badge[data-tone="muted"] {
    background: var(--color-surface-subtle);
    color: var(--color-secondary);
  }

  .sub__badge[data-tone="error"] {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }

  .sub__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.15rem 0.4rem;
    margin: 0;
    font-size: 0.8rem;
    line-height: 1.45;
    color: var(--color-secondary);
  }

  .sub__address {
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 0.76rem;
    overflow-wrap: anywhere;
  }

  .sub__notice {
    margin: 0.2rem 0 0;
    padding: 0.5rem 0.65rem;
    border-radius: var(--radius-md, 6px);
    font-size: 0.82rem;
    line-height: 1.5;
    color: var(--color-primary);
    overflow-wrap: anywhere;
  }

  .sub__notice[data-tone="error"] {
    background: var(--color-accent-rose-soft);
  }

  .sub__notice[data-tone="ok"] {
    background: var(--color-accent-emerald-soft, var(--color-surface-subtle));
  }

  .sub__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .sub__remove {
    margin-left: auto;
  }

  .sub__danger {
    border-color: var(--color-accent-rose);
    background: var(--color-accent-rose);
    color: #fff;
  }

  .sub__danger:hover:not(:disabled) {
    background: color-mix(in oklab, var(--color-accent-rose) 88%, #000);
  }

  .sub__confirm {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding: 0.75rem 0.85rem;
    border-radius: var(--radius-md, 6px);
    background: var(--color-accent-rose-soft);
  }

  .sub__confirm p {
    margin: 0;
    font-size: 0.86rem;
    line-height: 1.5;
    color: var(--color-primary);
    overflow-wrap: anywhere;
  }

  .subs-add {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    padding: 0.8rem 1rem;
  }

  .sub-form {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    padding: 1rem;
  }

  .sub-form__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.8rem 1rem;
  }

  .sub-form__field {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .sub-form__field--wide {
    grid-column: 1 / -1;
  }

  .sub-form__field > span,
  .sub-form__field > legend {
    padding: 0;
    font-size: 0.84rem;
    font-weight: 600;
    color: var(--color-primary);
  }

  .sub-form__field small {
    /* The page's uppercase field labels must not catch the hint. */
    font-weight: 400;
    letter-spacing: normal;
    text-transform: none;
    font-size: 0.78rem;
    line-height: 1.45;
    color: var(--color-secondary);
  }

  .sub-form input[type="text"],
  .sub-form input[type="url"],
  .sub-form select {
    width: 100%;
    min-height: 40px;
    padding: 0 0.65rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    /* 16px keeps iOS from zooming the page on focus. */
    font-size: 1rem;
    box-sizing: border-box;
  }

  .sub-form input:focus-visible,
  .sub-form select:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 1px;
  }

  .sub-form__swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin-top: 0.3rem;
  }

  .sub-form__swatch {
    position: relative;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: var(--radius-md, 6px);
    cursor: pointer;
  }

  .sub-form__swatch input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }

  .sub-form__swatch span {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: oklch(0.56 0.125 var(--event-hue));
    transition: transform 120ms ease;
  }

  .sub-form__swatch:has(input:checked) {
    background: var(--color-surface-subtle);
    box-shadow: inset 0 0 0 2px oklch(0.56 0.125 var(--event-hue));
  }

  .sub-form__swatch:has(input:checked) span {
    transform: scale(0.8);
  }

  .sub-form__swatch:has(input:focus-visible) {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .sub-form__help {
    font-size: 0.82rem;
    line-height: 1.55;
    color: var(--color-secondary);
  }

  .sub-form__help summary {
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    font-weight: 600;
    color: var(--color-primary);
    cursor: pointer;
  }

  .sub-form__help summary:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .sub-form__help ul {
    margin: 0.2rem 0 0.5rem;
    padding-left: 1.1rem;
  }

  .sub-form__help p {
    margin: 0;
  }

  @media (max-width: 679px) {
    .sub-form__grid {
      grid-template-columns: minmax(0, 1fr);
    }

    .sub__remove {
      margin-left: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sub-form__swatch span {
      transition: none;
    }
  }
</style>
