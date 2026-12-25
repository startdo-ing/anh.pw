<!--
  Money view of /notes (`?view=money`). Owned by workstream D.

  URL state (`m_*`): `tab` = renewals | spend | documents, `range` = days ahead
  on the renewals tab (30, 90, 365, all), `group` = category | space on the
  spend tab, `doc` = the open vault document.
-->
<script lang="ts">
  import { onMount } from "svelte"
  import { lifeRequest } from "../../lib/habits/client"
  import { createTranslator } from "../../lib/i18n"
  import {
    collectRenewals,
    DEFAULT_MONEY_GROUPING,
    DEFAULT_MONEY_RANGE,
    type MoneyItem,
    parseMoneyGrouping,
    parseMoneyRange,
  } from "../../lib/money/spend"
  import type { NotesModuleProps } from "../../lib/notes/modules"
  import LifeShell from "../habits/LifeShell.svelte"
  import RenewalsTab from "../money/RenewalsTab.svelte"
  import SpendTab from "../money/SpendTab.svelte"
  import VaultTab from "../vault/VaultTab.svelte"

  const { locale, todayDateStr, params, onParamsChange, onOpenNote, onNotify }: NotesModuleProps =
    $props()

  const TABS = ["renewals", "spend", "documents"] as const
  type MoneyTab = (typeof TABS)[number]

  const TAB_LABEL = {
    renewals: "life.money.tab.renewals",
    spend: "life.money.tab.spend",
    documents: "life.money.tab.documents",
  } as const satisfies Record<MoneyTab, string>

  const translator = $derived(createTranslator(locale))
  const t = $derived(translator.t)
  const dateLocale = $derived(translator.dateLocale)

  let status = $state<"loading" | "ready" | "error">("loading")
  let items = $state.raw<MoneyItem[]>([])
  let serverToday = $state("")
  let defaultCurrency = $state("VND")

  const todayKey = $derived(serverToday || todayDateStr)
  const tab = $derived<MoneyTab>(
    (TABS as readonly string[]).includes(params.tab ?? "") ? (params.tab as MoneyTab) : "renewals",
  )
  const range = $derived(parseMoneyRange(params.range))
  const grouping = $derived(parseMoneyGrouping(params.group))
  /** Overdue or due within a week: shown beside the tab name. */
  const dueSoon = $derived(
    collectRenewals(items, todayKey, "30").filter((row) => row.days <= 7).length,
  )

  async function load() {
    const result = await lifeRequest<{
      todayKey: string
      defaultCurrency: string
      items: MoneyItem[]
    }>("/api/notes/money")
    if (!result.ok) {
      status = "error"
      return
    }
    items = result.data.items
    serverToday = result.data.todayKey
    defaultCurrency = result.data.defaultCurrency
    status = "ready"
  }

  onMount(() => {
    void load()
  })

  function setParams(patch: Record<string, string | null>, replace = false) {
    const next: Record<string, string> = { ...params }
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === "") delete next[key]
      else next[key] = value
    }
    onParamsChange(next, { replace })
  }

  function selectTab(next: MoneyTab) {
    // Each tab keeps its own parameters; the others are dropped from the address.
    const keep: Record<string, string> = {}
    if (next !== "renewals") keep.tab = next
    if (next === "renewals" && params.range) keep.range = params.range
    if (next === "spend" && params.group) keep.group = params.group
    onParamsChange(keep)
  }

  function handleTabKey(event: KeyboardEvent) {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (move === undefined) return
    event.preventDefault()
    const next = TABS[(TABS.indexOf(tab) + move + TABS.length) % TABS.length]
    selectTab(next)
    const tablist = event.currentTarget as HTMLElement
    queueMicrotask(() => tablist.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus())
  }
</script>

<LifeShell view="money" labelledby="money-title">
  <header class="life-head">
    <div>
      <h2 class="life-title" id="money-title">{t("notesView.money")}</h2>
      <p class="life-sub">{t("life.money.subtitle")}</p>
    </div>
    <!-- svelte-ignore a11y_interactive_supports_focus (the selected tab is the tab stop; arrows move between tabs) -->
    <div class="life-seg" role="tablist" aria-label={t("notesView.money")} onkeydown={handleTabKey}>
      {#each TABS as option (option)}
        <button
          type="button"
          role="tab"
          id="money-tab-{option}"
          data-tab={option}
          aria-selected={tab === option}
          aria-controls="money-panel"
          tabindex={tab === option ? 0 : -1}
          onclick={() => selectTab(option)}
        >
          {t(TAB_LABEL[option])}{#if option === "renewals" && dueSoon > 0}<span class="life-count">{dueSoon}</span>{/if}
        </button>
      {/each}
    </div>
  </header>

  <div id="money-panel" role="tabpanel" aria-labelledby="money-tab-{tab}" data-panel={tab}>
    {#if tab === "documents"}
      <VaultTab
        {todayKey}
        selectedId={params.doc ?? ""}
        {dateLocale}
        {t}
        onSelect={(id) => setParams({ doc: id })}
        {onNotify}
      />
    {:else if status === "loading"}
      <div class="life-list" aria-busy="true" aria-label={t("notesModule.loading")}>
        {#each [0, 1, 2, 3] as row (row)}<div class="life-skeleton"></div>{/each}
      </div>
    {:else if status === "error"}
      <div class="life-card life-state" role="alert">
        <h3>{t("life.money.loadFailed")}</h3>
        <p>{t("life.common.loadFailedHint")}</p>
        <button
          type="button"
          class="life-btn"
          onclick={() => {
            status = "loading"
            void load()
          }}
        >
          {t("notesModule.retry")}
        </button>
      </div>
    {:else if tab === "renewals"}
      <RenewalsTab
        {items}
        {todayKey}
        {range}
        {dateLocale}
        {t}
        onRange={(next) => setParams({ range: next === DEFAULT_MONEY_RANGE ? null : next })}
        {onOpenNote}
      />
    {:else}
      <SpendTab
        {items}
        {todayKey}
        {defaultCurrency}
        {grouping}
        {dateLocale}
        {t}
        onGrouping={(next) => setParams({ group: next === DEFAULT_MONEY_GROUPING ? null : next })}
        {onOpenNote}
      />
    {/if}
  </div>
</LifeShell>
