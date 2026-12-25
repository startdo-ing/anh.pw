<!--
  Inbox view of /notes (`?view=inbox`). Owned by workstream C.

  Everything captured from outside lands here, newest first, with suggestions
  for where it goes. Filters, the search and the focused item live in the
  address (`m_source`, `m_q`, `m_item`). Nothing is written without the owner
  accepting it, and every filing can be undone (U, or "Assistant activity").
-->
<script lang="ts">
  import { untrack } from "svelte"
  import {
    askAiSuggestion,
    fetchInbox,
    fileInboxItems,
    type FilingResult,
    type InboxItemDto,
    type InboxListResponse,
    trashInboxItems,
    undoInbox,
  } from "../../lib/inbox/client"
  import { decisionFromSuggestion, type FilingDecision } from "../../lib/inbox/decision"
  import { fill } from "../../lib/inbox/format"
  import {
    INBOX_COUNT_EVENT,
    INBOX_SOURCE_KINDS,
    type InboxSourceKind,
  } from "../../lib/inbox/model"
  import type { InboxSuggestion } from "../../lib/inbox/triage"
  import type { NotesModuleProps } from "../../lib/notes/modules"
  import InboxComposer from "../inbox/InboxComposer.svelte"
  import InboxIcon from "../inbox/InboxIcon.svelte"
  import InboxItemCard from "../inbox/InboxItemCard.svelte"

  const {
    locale,
    messages,
    todayDateStr,
    params,
    onParamsChange,
    onOpenNote,
    onNotify,
  }: NotesModuleProps = $props()

  const PAGE = 50
  const AUTO_AI_ITEMS = 5

  type UndoEntry = { label: string; actionIds: string[] }
  type AiNotice = "" | "consent" | "notConfigured" | "rateLimited" | "failed"

  let listing = $state.raw<InboxListResponse | null>(null)
  let loadState = $state<"loading" | "ready" | "error">("loading")
  let limit = $state(PAGE)
  let reloadTick = $state(0)
  let accepted = $state<Record<string, string[]>>({})
  let aiSuggestions = $state.raw<Record<string, InboxSuggestion>>({})
  let aiBusy = $state<string[]>([])
  let busyIds = $state<string[]>([])
  let selected = $state<string[]>([])
  let editingId = $state<string | null>(null)
  let undoStack = $state.raw<UndoEntry[]>([])
  let undoBusy = $state(false)
  let aiNotice = $state<AiNotice>("")
  let searchOverride = $state<string | null>(null)
  let bulkSpace = $state("")
  let now = $state(new Date())
  let root = $state<HTMLElement | null>(null)

  const aiTried = new Set<string>()
  let searchTimer: ReturnType<typeof setTimeout> | null = null
  let requestSeq = 0

  const source = $derived(
    (INBOX_SOURCE_KINDS as readonly string[]).includes(params.source ?? "")
      ? (params.source as InboxSourceKind)
      : "all",
  )
  const q = $derived(params.q ?? "")
  const focusedId = $derived(params.item ?? "")
  const searchValue = $derived(searchOverride ?? q)
  const items = $derived(listing?.items ?? [])
  const status = $derived(listing?.status ?? null)
  const aiAvailable = $derived(Boolean(status?.privateAiAllowed && status.aiConfigured))
  const filtered = $derived(source !== "all" || q !== "")
  const sourceFilters = $derived.by(() => {
    const counts = listing?.counts ?? {}
    return INBOX_SOURCE_KINDS.filter((kind) => (counts[kind] ?? 0) > 0 || kind === source).map(
      (kind) => ({ kind, count: counts[kind] ?? 0 }),
    )
  })
  const selectedItems = $derived(items.filter((item) => selected.includes(item.id)))
  const lastUndo = $derived(undoStack[undoStack.length - 1] ?? null)

  function suggestionOf(item: InboxItemDto): InboxSuggestion {
    return aiSuggestions[item.id] ?? item.suggestion
  }

  function setParams(patch: Record<string, string | null>, replace = false) {
    const next: Record<string, string> = { ...params }
    for (const [key, value] of Object.entries(patch)) {
      if (value) next[key] = value
      else delete next[key]
    }
    onParamsChange(next, { replace })
  }

  async function load(sourceValue: string, qValue: string, limitValue: number, quiet: boolean) {
    const seq = ++requestSeq
    if (!quiet) loadState = "loading"
    const result = await fetchInbox({ source: sourceValue, q: qValue, limit: limitValue })
    if (seq !== requestSeq) return
    if (!result.ok) {
      if (!quiet || !listing) loadState = "error"
      return
    }
    listing = result
    now = new Date()
    loadState = "ready"
    const ids = new Set(result.items.map((item) => item.id))
    selected = selected.filter((id) => ids.has(id))
    if (editingId && !ids.has(editingId)) editingId = null
    void autoTriage(result)
  }

  // Fetches whenever a filter in the address changes. The list on screen stays while it reloads.
  $effect(() => {
    const sourceValue = source
    const qValue = q
    const limitValue = limit
    void reloadTick
    untrack(() => void load(sourceValue, qValue, limitValue, listing !== null))
  })

  function reload() {
    reloadTick += 1
  }

  /**
   * Tells the rest of the page how many items are waiting, so a tab badge can
   * follow without asking the server again. Detail: `{ count }`.
   */
  $effect(() => {
    const count = listing?.waiting
    if (count === undefined) return
    window.dispatchEvent(new CustomEvent(INBOX_COUNT_EVENT, { detail: { count } }))
  })

  // ── AI suggestions ──────────────────────────────────────────────────────

  async function askAi(item: InboxItemDto, quiet = false): Promise<boolean> {
    if (aiBusy.includes(item.id)) return false
    aiTried.add(item.id)
    aiBusy = [...aiBusy, item.id]
    const result = await askAiSuggestion(item.id)
    aiBusy = aiBusy.filter((id) => id !== item.id)
    if (result.ok) {
      aiSuggestions = { ...aiSuggestions, [item.id]: result.suggestion }
      aiNotice = ""
      return true
    }
    const notice: AiNotice =
      result.code === "ai_consent"
        ? "consent"
        : result.code === "ai_not_configured"
          ? "notConfigured"
          : result.status === 429
            ? "rateLimited"
            : result.status === 404
              ? ""
              : "failed"
    if (notice && (!quiet || notice !== "failed")) aiNotice = notice
    return false
  }

  /** With "Suggest filing automatically" on: ask about the newest few items, one at a time. */
  async function autoTriage(result: InboxListResponse) {
    if (!result.status.autoTriage) return
    if (!result.status.privateAiAllowed) {
      aiNotice = "consent"
      return
    }
    if (!result.status.aiConfigured) {
      aiNotice = "notConfigured"
      return
    }
    const pending = result.items.filter((item) => !aiTried.has(item.id)).slice(0, AUTO_AI_ITEMS)
    for (const item of pending) {
      if (!(await askAi(item, true))) break
    }
  }

  // ── Filing, deleting, undo ──────────────────────────────────────────────

  function removeItems(ids: readonly string[]) {
    if (!listing || ids.length === 0) return
    const gone = new Set(ids)
    const counts = { ...listing.counts }
    for (const item of listing.items) {
      if (!gone.has(item.id)) continue
      const kind = item.source?.kind ?? "manual"
      counts[kind] = Math.max(0, (counts[kind] ?? 1) - 1)
    }
    const index = listing.items.findIndex((item) => item.id === focusedId)
    const remaining = listing.items.filter((item) => !gone.has(item.id))
    listing = {
      ...listing,
      items: remaining,
      counts,
      total: Math.max(0, listing.total - ids.length),
      waiting: Math.max(0, listing.waiting - ids.length),
    }
    selected = selected.filter((id) => !gone.has(id))
    if (editingId && gone.has(editingId)) editingId = null
    if (gone.has(focusedId)) {
      const next = remaining[Math.min(Math.max(index, 0), remaining.length - 1)]
      setParams({ item: next?.id ?? null }, true)
    }
  }

  function pushUndo(label: string, results: readonly FilingResult[]) {
    const actionIds = results.flatMap((result) => (result.ok ? result.actionIds : []))
    if (actionIds.length === 0) return
    undoStack = [...undoStack.slice(-19), { label, actionIds }]
  }

  function reasonOf(results: readonly FilingResult[], fallback: string): string {
    const failed = results.find((result) => !result.ok)
    return failed && !failed.ok ? failed.error : fallback
  }

  async function run(
    targets: readonly InboxItemDto[],
    kind: "file" | "trash",
    decisionFor: (item: InboxItemDto) => FilingDecision,
  ) {
    const ids = targets.map((item) => item.id).filter((id) => !busyIds.includes(id))
    if (ids.length === 0) return
    const batch = targets.filter((item) => ids.includes(item.id))
    busyIds = [...busyIds, ...ids]
    const response =
      kind === "trash"
        ? await trashInboxItems(ids)
        : await fileInboxItems(batch.map((item) => ({ id: item.id, decision: decisionFor(item) })))
    busyIds = busyIds.filter((id) => !ids.includes(id))

    if (!response.ok) {
      onNotify(
        fill(messages["inbox.toast.failed"], { reason: response.message || String(response.status) }),
        "error",
      )
      return
    }
    const results = response.results
    const done = results.filter((result) => result.ok)
    const failed = results.length - done.length

    let label = ""
    if (done.length === 1 && batch.length === 1) {
      const result = done[0]
      const title = batch[0].title
      label =
        kind === "trash"
          ? fill(messages["inbox.toast.deleted"], { title })
          : result.ok && result.space
            ? fill(messages["inbox.toast.filedIn"], { title, space: result.space })
            : fill(messages["inbox.toast.filed"], { title })
    } else if (done.length > 0) {
      label = fill(
        messages[kind === "trash" ? "inbox.toast.deletedMany" : "inbox.toast.filedMany"],
        { count: done.length },
      )
    }

    if (done.length > 0) {
      pushUndo(label, results)
      removeItems(done.map((result) => result.id))
    }
    const warning = done.find((result) => result.ok && result.warning)
    if (failed > 0 && done.length > 0) {
      onNotify(fill(messages["inbox.toast.partial"], { done: done.length, failed }), "info")
    } else if (failed > 0) {
      onNotify(fill(messages["inbox.toast.failed"], { reason: reasonOf(results, "") }), "error")
      reload()
    } else if (warning?.ok && warning.warning) {
      onNotify(warning.warning, "info")
    }
    if (listing && listing.items.length === 0 && listing.total > 0) reload()
  }

  function acceptAll(item: InboxItemDto) {
    void run([item], "file", (target) => decisionFromSuggestion(suggestionOf(target), "all"))
  }

  function fileChosen(item: InboxItemDto) {
    void run([item], "file", (target) =>
      decisionFromSuggestion(suggestionOf(target), new Set(accepted[target.id] ?? [])),
    )
  }

  function toggleChip(item: InboxItemDto, key: string) {
    const current = accepted[item.id] ?? []
    accepted = {
      ...accepted,
      [item.id]: current.includes(key) ? current.filter((k) => k !== key) : [...current, key],
    }
  }

  async function undoLast() {
    const entry = undoStack[undoStack.length - 1]
    if (!entry) {
      onNotify(messages["inbox.toast.nothingToUndo"], "info")
      return
    }
    if (undoBusy) return
    undoBusy = true
    const result = await undoInbox(entry.actionIds)
    undoBusy = false
    if (!result.ok) {
      onNotify(
        fill(messages["inbox.toast.undoFailed"], { reason: result.message || String(result.status) }),
        "error",
      )
      return
    }
    undoStack = undoStack.slice(0, -1)
    onNotify(messages["inbox.toast.undone"], "success")
    reload()
  }

  // ── Selection, focus, keyboard ──────────────────────────────────────────

  function setSelected(id: string, on: boolean) {
    selected = on ? [...new Set([...selected, id])] : selected.filter((value) => value !== id)
  }

  function focusItem(id: string, scroll = false) {
    if (id !== focusedId) setParams({ item: id }, true)
    if (!scroll) return
    const element = root?.querySelector<HTMLElement>(`[data-inbox-item="${CSS.escape(id)}"]`)
    element?.scrollIntoView({ block: "nearest" })
    element?.focus({ preventScroll: true })
  }

  function moveFocus(step: number) {
    if (items.length === 0) return
    const index = items.findIndex((item) => item.id === focusedId)
    const next = index < 0 ? (step > 0 ? 0 : items.length - 1) : index + step
    const target = items[Math.min(items.length - 1, Math.max(0, next))]
    if (target) focusItem(target.id, true)
  }

  function openEditor(item: InboxItemDto) {
    editingId = item.id
    focusItem(item.id)
    requestAnimationFrame(() => {
      root
        ?.querySelector<HTMLElement>(
          `[data-inbox-item="${CSS.escape(item.id)}"] [data-inbox-editor-first]`,
        )
        ?.focus()
    })
  }

  function isTyping(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false
    return (
      target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
      target.closest("form.inbox-editor") !== null
    )
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
    const target = event.target
    if (isTyping(target)) return
    // Only when the Inbox itself has the keys: not a drawer or dialog opened over it.
    // (Focus may also rest on a container around the Inbox, such as the page's <main>.)
    if (
      target instanceof Node &&
      target !== document.body &&
      !root?.contains(target) &&
      !(root && target.contains(root))
    ) {
      return
    }
    if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return

    const focused = items.find((item) => item.id === focusedId) ?? null
    const onControl =
      target instanceof HTMLElement && target.closest("button, a, audio, summary, label") !== null

    switch (event.key) {
      case "j":
      case "J":
        event.preventDefault()
        moveFocus(1)
        return
      case "k":
      case "K":
        event.preventDefault()
        moveFocus(-1)
        return
      case "u":
      case "U":
        event.preventDefault()
        void undoLast()
        return
      case "Escape":
        if (editingId) editingId = null
        else if (selected.length > 0) selected = []
        return
    }
    if (!focused || busyIds.includes(focused.id)) return
    switch (event.key) {
      case "Enter":
        if (onControl || editingId === focused.id) return
        event.preventDefault()
        acceptAll(focused)
        return
      case "e":
      case "E":
        event.preventDefault()
        openEditor(focused)
        return
      case "#":
        event.preventDefault()
        void run([focused], "trash", () => ({}))
        return
      case "x":
      case "X":
        event.preventDefault()
        setSelected(focused.id, !selected.includes(focused.id))
        return
    }
  }

  function handleSearchInput(event: Event) {
    const value = (event.currentTarget as HTMLInputElement).value
    searchOverride = value
    if (searchTimer) clearTimeout(searchTimer)
    searchTimer = setTimeout(() => {
      setParams({ q: value.trim() || null }, true)
      searchOverride = null
    }, 260)
  }

  function handleAdded(item: InboxItemDto, inInbox: boolean) {
    if (!inInbox || !listing) return
    const kind = item.source?.kind ?? "manual"
    const matches = (source === "all" || source === kind) && q === ""
    listing = {
      ...listing,
      items: matches ? [item, ...listing.items] : listing.items,
      total: listing.total + (matches ? 1 : 0),
      waiting: listing.waiting + 1,
      counts: { ...listing.counts, [kind]: (listing.counts[kind] ?? 0) + 1 },
    }
    if (matches) setParams({ item: item.id }, true)
  }

  const AI_NOTICE_KEYS = {
    consent: "inbox.ai.consent",
    notConfigured: "inbox.ai.notConfigured",
    rateLimited: "inbox.ai.rateLimited",
    failed: "inbox.ai.failed",
  } as const
</script>

<svelte:window onkeydown={handleKeydown} />

<section class="inbox" bind:this={root} aria-labelledby="inbox-title">
  <div class="inbox__column">
    <header class="inbox__head">
      <div class="inbox__heading">
        <h2 id="inbox-title">{messages["inbox.title"]}</h2>
        {#if listing}
          <span class="inbox__count" data-inbox-waiting={listing.waiting}>
            {fill(messages["inbox.waiting"], { count: listing.waiting })}
          </span>
        {/if}
      </div>
      <label class="inbox__search">
        <InboxIcon name="search" size={16} />
        <input
          type="search"
          value={searchValue}
          oninput={handleSearchInput}
          maxlength="200"
          placeholder={messages["inbox.search.placeholder"]}
          aria-label={messages["inbox.search.label"]}
          autocomplete="off"
        />
      </label>
    </header>

    <InboxComposer {messages} {status} onAdded={handleAdded} {onNotify} />

    {#if listing && (sourceFilters.length > 1 || source !== "all")}
      <div class="inbox__filters" role="group" aria-label={messages["inbox.filter.label"]}>
        <button
          type="button"
          class="inbox-filter"
          data-source="all"
          aria-pressed={source === "all"}
          onclick={() => setParams({ source: null, item: null })}
        >
          {messages["inbox.filter.all"]}
          <span class="inbox-filter__count">{listing.waiting}</span>
        </button>
        {#each sourceFilters as filter (filter.kind)}
          <button
            type="button"
            class="inbox-filter"
            data-source={filter.kind}
            aria-pressed={source === filter.kind}
            onclick={() => setParams({ source: source === filter.kind ? null : filter.kind, item: null })}
          >
            <InboxIcon name={filter.kind} size={14} />
            {messages[`inbox.source.${filter.kind}`]}
            <span class="inbox-filter__count">{filter.count}</span>
          </button>
        {/each}
      </div>
    {/if}

    {#if aiNotice}
      <p class="inbox__notice" role="status">
        <InboxIcon name="sparkle" size={15} />
        <span>{messages[AI_NOTICE_KEYS[aiNotice]]}</span>
        {#if aiNotice === "consent" || aiNotice === "notConfigured"}
          <a href="/notes/settings?section=ai">{messages["inbox.ai.openSettings"]}</a>
        {/if}
        <button type="button" class="inbox__notice-close" onclick={() => (aiNotice = "")} aria-label={messages["inbox.undo.dismiss"]}>
          <InboxIcon name="close" size={14} />
        </button>
      </p>
    {/if}

    {#if selected.length > 0}
      <div class="inbox__bulk" role="region" aria-label={fill(messages["inbox.bulk.count"], { count: selected.length })}>
        <span class="inbox__bulk-count">{fill(messages["inbox.bulk.count"], { count: selected.length })}</span>
        <button
          type="button"
          class="inbox-btn inbox-btn--primary"
          data-action="bulk-accept"
          onclick={() => void run(selectedItems, "file", (item) => decisionFromSuggestion(suggestionOf(item), "all"))}
        >
          <InboxIcon name="check" size={15} />
          {messages["inbox.bulk.accept"]}
        </button>
        <span class="inbox__bulk-move">
          <input
            type="text"
            bind:value={bulkSpace}
            list="inbox-bulk-spaces"
            maxlength="60"
            autocomplete="off"
            placeholder={messages["inbox.editor.spacePlaceholder"]}
            aria-label={messages["inbox.bulk.space"]}
          />
          <datalist id="inbox-bulk-spaces">
            {#each listing?.spaces ?? [] as name (name)}<option value={name}></option>{/each}
          </datalist>
          <button
            type="button"
            class="inbox-btn"
            data-action="bulk-move"
            disabled={!bulkSpace.trim()}
            onclick={() => {
              const space = bulkSpace.trim()
              void run(selectedItems, "file", () => ({ space }))
            }}
          >
            {messages["inbox.bulk.move"]}
          </button>
        </span>
        <button
          type="button"
          class="inbox-btn inbox-btn--ghost inbox-btn--danger"
          data-action="bulk-delete"
          onclick={() => void run(selectedItems, "trash", () => ({}))}
        >
          <InboxIcon name="trash" size={15} />
          {messages["inbox.bulk.delete"]}
        </button>
        <button type="button" class="inbox-btn inbox-btn--ghost" onclick={() => (selected = [])}>
          {messages["inbox.bulk.clear"]}
        </button>
      </div>
    {:else if items.length > 1}
      <div class="inbox__tools">
        <button type="button" class="inbox__link-btn" data-action="select-all" onclick={() => (selected = items.map((item) => item.id))}>
          {messages["inbox.bulk.selectAll"]}
        </button>
      </div>
    {/if}

    {#if loadState === "loading" && !listing}
      <div class="inbox__state inbox__state--quiet" role="status" aria-live="polite">
        <div class="inbox__skeleton" aria-hidden="true"></div>
        <div class="inbox__skeleton" aria-hidden="true"></div>
        <div class="inbox__skeleton" aria-hidden="true"></div>
        <span class="inbox__sr">{messages["inbox.loading"]}</span>
      </div>
    {:else if loadState === "error" && !listing}
      <div class="inbox__state" role="alert">
        <h3>{messages["inbox.error.title"]}</h3>
        <p>{messages["inbox.error.body"]}</p>
        <button type="button" class="inbox-btn" onclick={reload}>{messages["inbox.error.retry"]}</button>
      </div>
    {:else if items.length === 0 && filtered}
      <div class="inbox__state" role="status">
        <span class="inbox__state-icon"><InboxIcon name="search" size={22} /></span>
        <h3>{messages["inbox.noMatch.title"]}</h3>
        <p>{messages["inbox.noMatch.body"]}</p>
        <button type="button" class="inbox-btn" onclick={() => setParams({ source: null, q: null, item: null })}>
          {messages["inbox.noMatch.clear"]}
        </button>
      </div>
    {:else if items.length === 0}
      <div class="inbox__state" role="status" data-inbox-empty>
        <span class="inbox__state-icon"><InboxIcon name="inbox" size={22} /></span>
        <h3>{messages["inbox.empty.title"]}</h3>
        <p>{messages["inbox.empty.body"]}</p>
        <a class="inbox-btn" href="/notes/settings?section=capture">{messages["inbox.empty.setup"]}</a>
      </div>
    {:else}
      <ol class="inbox__list" aria-busy={loadState === "loading"}>
        {#each items as item (item.id)}
          <li>
            <InboxItemCard
              {item}
              suggestion={suggestionOf(item)}
              accepted={accepted[item.id] ?? []}
              focused={item.id === focusedId}
              selected={selected.includes(item.id)}
              busy={busyIds.includes(item.id)}
              aiBusy={aiBusy.includes(item.id)}
              {aiAvailable}
              editing={editingId === item.id}
              spaces={listing?.spaces ?? []}
              people={listing?.people ?? []}
              {messages}
              {locale}
              todayKey={todayDateStr}
              {now}
              onFocus={() => focusItem(item.id)}
              onToggleChip={(key) => toggleChip(item, key)}
              onAcceptAll={() => acceptAll(item)}
              onFile={() => fileChosen(item)}
              onEdit={() => openEditor(item)}
              onCloseEditor={() => (editingId = null)}
              onSubmitEditor={(decision) => void run([item], "file", () => decision)}
              onDelete={() => void run([item], "trash", () => ({}))}
              onAskAi={() => void askAi(item)}
              onSelect={(on) => setSelected(item.id, on)}
              onOpen={() => onOpenNote(item.id)}
            />
          </li>
        {/each}
      </ol>

      {#if listing && listing.total > items.length}
        <button type="button" class="inbox-btn inbox__more" onclick={() => (limit += PAGE)}>
          {fill(messages["inbox.more"], { count: Math.min(PAGE, listing.total - items.length) })}
        </button>
      {/if}

      <p class="inbox__keys">{messages["inbox.keys.hint"]}</p>
    {/if}
  </div>

  {#if lastUndo}
    <div class="inbox__undo" role="status" aria-live="polite" data-inbox-undo>
      <span class="inbox__undo-label">{lastUndo.label}</span>
      <button type="button" class="inbox__undo-action" data-action="undo" disabled={undoBusy} onclick={() => void undoLast()}>
        <InboxIcon name="undo" size={15} />
        {messages["inbox.undo.action"]}
        <kbd>U</kbd>
      </button>
      <button
        type="button"
        class="inbox__undo-close"
        onclick={() => (undoStack = [])}
        aria-label={messages["inbox.undo.dismiss"]}
      >
        <InboxIcon name="close" size={14} />
      </button>
    </div>
  {/if}
</section>

<style>
  .inbox {
    position: relative;
    flex: 1;
    min-height: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: thin;
  }

  .inbox__column {
    width: 100%;
    max-width: 50rem;
    margin: 0 auto;
    padding: 1.25rem 1rem 5rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    box-sizing: border-box;
  }

  .inbox__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem 1rem;
  }

  .inbox__heading {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    min-width: 0;
  }

  .inbox__heading h2 {
    margin: 0;
    font-size: 1.3rem;
    font-weight: 700;
    line-height: 1.2;
    color: var(--color-primary);
  }

  .inbox__count {
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--color-secondary);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .inbox__search {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex: 1 1 14rem;
    max-width: 20rem;
    min-height: 40px;
    padding: 0 0.7rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-secondary);
    box-sizing: border-box;
  }

  .inbox__search:focus-within {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 1px;
  }

  .inbox__search input {
    flex: 1;
    min-width: 0;
    height: 38px;
    border: 0;
    background: transparent;
    color: var(--color-primary);
    font: inherit;
    /* 16px keeps iOS from zooming the page on focus. */
    font-size: 1rem;
  }

  .inbox__search input:focus {
    outline: none;
  }

  .inbox__filters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .inbox-filter {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 40px;
    padding: 0 0.75rem;
    border: 1px solid transparent;
    border-radius: 999px;
    background: var(--color-surface-hover);
    color: var(--color-secondary);
    font: inherit;
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    transition:
      background-color 140ms ease,
      color 140ms ease;
  }

  .inbox-filter:hover {
    color: var(--color-primary);
  }

  .inbox-filter[aria-pressed="true"] {
    background: var(--color-primary);
    color: var(--color-surface);
  }

  .inbox-filter__count {
    font-size: 0.76rem;
    font-variant-numeric: tabular-nums;
    opacity: 0.75;
  }

  .inbox__notice {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
    padding: 0.55rem 0.5rem 0.55rem 0.8rem;
    border-radius: var(--radius-md, 6px);
    background: var(--color-accent-violet-soft);
    color: var(--color-primary);
    font-size: 0.84rem;
    line-height: 1.45;
  }

  .inbox__notice > span {
    flex: 1;
    min-width: 0;
  }

  .inbox__notice a {
    flex: none;
    color: inherit;
    font-weight: 700;
    text-underline-offset: 2px;
  }

  .inbox__notice-close,
  .inbox__undo-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 40px;
    height: 40px;
    margin: -0.4rem -0.2rem;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md, 6px);
    background: transparent;
    color: inherit;
    opacity: 0.7;
    cursor: pointer;
  }

  .inbox__notice-close:hover,
  .inbox__undo-close:hover {
    opacity: 1;
  }

  .inbox__bulk {
    position: sticky;
    top: 0.5rem;
    z-index: 3;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    padding: 0.5rem 0.6rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
    box-shadow: var(--shadow-card-hover, 0 6px 20px rgb(0 0 0 / 0.12));
  }

  .inbox__bulk-count {
    margin: 0 0.4rem 0 0.3rem;
    font-size: 0.86rem;
    font-weight: 700;
    color: var(--color-primary);
    white-space: nowrap;
  }

  .inbox__bulk-move {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    min-width: 0;
  }

  .inbox__bulk-move input {
    width: 9.5rem;
    min-width: 0;
    min-height: 40px;
    padding: 0 0.6rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 1rem;
    box-sizing: border-box;
  }

  .inbox__tools {
    display: flex;
    justify-content: flex-end;
    margin: -0.3rem 0;
  }

  .inbox__link-btn {
    min-height: 40px;
    padding: 0 0.4rem;
    border: 0;
    background: transparent;
    color: var(--color-secondary);
    font: inherit;
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
  }

  .inbox__link-btn:hover {
    color: var(--color-primary);
  }

  .inbox__list {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .inbox__list > li {
    min-width: 0;
  }

  .inbox__list :global(.inbox-item:focus) {
    outline: none;
  }

  .inbox__more {
    align-self: center;
  }

  .inbox__keys {
    margin: 0.4rem 0 0;
    text-align: center;
    font-size: 0.76rem;
    color: var(--color-secondary);
  }

  .inbox__state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    padding: 2.5rem 1rem;
    border: 1px dashed var(--color-border-strong);
    border-radius: var(--radius-lg, 10px);
    text-align: center;
    color: var(--color-secondary);
  }

  .inbox__state--quiet {
    align-items: stretch;
    padding: 0;
    border: 0;
    gap: 0.6rem;
  }

  .inbox__state h3 {
    margin: 0;
    font-size: 1.02rem;
    font-weight: 700;
    color: var(--color-primary);
  }

  .inbox__state p {
    margin: 0 0 0.4rem;
    max-width: 30rem;
    font-size: 0.9rem;
    line-height: 1.55;
    text-wrap: pretty;
  }

  .inbox__state-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.8rem;
    height: 2.8rem;
    border-radius: var(--radius-md, 6px);
    background: color-mix(in oklab, var(--color-accent-cobalt) 13%, var(--color-surface));
    color: var(--color-accent-cobalt);
  }

  .inbox__skeleton {
    height: 6.5rem;
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface-hover);
    animation: inbox-pulse 1.4s ease-in-out infinite;
  }

  @keyframes inbox-pulse {
    50% {
      opacity: 0.5;
    }
  }

  .inbox__sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .inbox__undo {
    position: sticky;
    bottom: 1rem;
    z-index: 4;
    align-self: center;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    max-width: min(34rem, calc(100% - 1.5rem));
    margin: -4rem 0 1rem;
    padding: 0.35rem 0.4rem 0.35rem 0.9rem;
    border-radius: 999px;
    background: var(--color-primary);
    color: var(--color-surface);
    box-shadow: var(--shadow-modal, 0 10px 30px rgb(0 0 0 / 0.25));
    font-size: 0.86rem;
    animation: inbox-undo-in 180ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  @keyframes inbox-undo-in {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }

  .inbox__undo-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .inbox__undo-action {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    flex: none;
    min-height: 40px;
    padding: 0 0.7rem;
    border: 0;
    border-radius: 999px;
    background: color-mix(in oklab, var(--color-surface) 16%, transparent);
    color: inherit;
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }

  .inbox__undo-action:hover:not(:disabled) {
    background: color-mix(in oklab, var(--color-surface) 26%, transparent);
  }

  .inbox__undo-action kbd {
    padding: 0 0.3rem;
    border-radius: 4px;
    background: color-mix(in oklab, var(--color-surface) 20%, transparent);
    font: inherit;
    font-size: 0.72rem;
  }

  /* Shared buttons of the Inbox and its child components. */
  .inbox :global(.inbox-btn) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    min-height: 40px;
    padding: 0 0.85rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.86rem;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color 140ms ease,
      border-color 140ms ease,
      color 140ms ease,
      transform 100ms ease;
  }

  .inbox :global(.inbox-btn:hover:not(:disabled)) {
    background: var(--color-surface-hover);
  }

  .inbox :global(.inbox-btn:active:not(:disabled)) {
    transform: scale(0.97);
  }

  .inbox :global(.inbox-btn:disabled) {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .inbox :global(.inbox-btn--primary) {
    border-color: var(--color-tertiary);
    background: var(--color-tertiary);
    color: #fff;
  }

  .inbox :global(.inbox-btn--primary:hover:not(:disabled)) {
    border-color: var(--color-tertiary-hover);
    background: var(--color-tertiary-hover);
  }

  .inbox :global(.inbox-btn--ghost) {
    border-color: transparent;
    background: transparent;
    color: var(--color-secondary);
  }

  .inbox :global(.inbox-btn--ghost:hover:not(:disabled)) {
    color: var(--color-primary);
  }

  .inbox :global(.inbox-btn--danger:hover:not(:disabled)) {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }

  .inbox :global(.inbox-btn:focus-visible),
  .inbox-filter:focus-visible,
  .inbox__link-btn:focus-visible,
  .inbox__notice-close:focus-visible,
  .inbox__notice a:focus-visible,
  .inbox__bulk-move input:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .inbox__undo-action:focus-visible,
  .inbox__undo-close:focus-visible {
    outline: 2px solid var(--color-surface);
    outline-offset: 1px;
  }

  @media (max-width: 679px) {
    .inbox__column {
      padding: 0.9rem 0.75rem 5rem;
    }

    .inbox__search {
      max-width: none;
      flex-basis: 100%;
    }

    /* One row that scrolls sideways instead of three rows of chips. */
    .inbox__filters {
      flex-wrap: nowrap;
      margin: 0 -0.75rem;
      padding: 0 0.75rem;
      overflow-x: auto;
      scrollbar-width: none;
    }

    .inbox__filters::-webkit-scrollbar {
      display: none;
    }

    .inbox__bulk-move {
      flex: 1 1 100%;
    }

    .inbox__bulk-move input {
      flex: 1;
      width: auto;
    }

    .inbox__keys {
      display: none;
    }
  }

  @media (hover: none) {
    .inbox__keys,
    .inbox__undo-action kbd {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .inbox :global(.inbox-btn),
    .inbox-filter {
      transition: none;
    }

    .inbox__skeleton,
    .inbox__undo {
      animation: none;
    }
  }
</style>
