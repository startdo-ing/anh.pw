<!--
  Habits view of /notes (`?view=habits`). Owned by workstream D.

  URL state (`m_*`): `habit` = the open habit, `range` = weeks of history shown
  (12, 26 or 52), `archived=1` = also list archived habits.
-->
<script lang="ts">
  import { onMount } from "svelte"
  import {
    archiveHabitRequest,
    createHabitRequest,
    deleteHabitRequest,
    fetchHabits,
    setCheckinRequest,
    updateHabitRequest,
  } from "../../lib/habits/client"
  import {
    HABIT_RANGES,
    type HabitInput,
    type HabitSummary,
    parseHabitRange,
  } from "../../lib/habits/habits"
  import { createTranslator } from "../../lib/i18n"
  import type { NotesModuleProps } from "../../lib/notes/modules"
  import HabitCard from "../habits/HabitCard.svelte"
  import HabitForm from "../habits/HabitForm.svelte"
  import LifeShell from "../habits/LifeShell.svelte"

  const {
    locale,
    todayDateStr,
    params,
    onParamsChange,
    onNavigate,
    onNotify,
  }: NotesModuleProps = $props()

  const translator = $derived(createTranslator(locale))
  const t = $derived(translator.t)
  const dateLocale = $derived(translator.dateLocale)

  let status = $state<"loading" | "ready" | "error">("loading")
  let habits = $state.raw<HabitSummary[]>([])
  /** The server's date in the notes timezone; the prop is the fallback until it loads. */
  let serverToday = $state("")
  let creating = $state(false)
  let editingId = $state<string | null>(null)
  let saving = $state(false)
  let formError = $state("")
  let loadSeq = 0
  /** Latest check-in request per habit: an older answer must not overwrite a newer tap. */
  const checkinSeq = new Map<string, number>()

  const todayKey = $derived(serverToday || todayDateStr)
  const range = $derived(parseHabitRange(params.range))
  const showArchived = $derived(params.archived === "1")
  const selectedId = $derived(params.habit ?? "")

  const active = $derived(habits.filter((habit) => !habit.archived))
  const archived = $derived(habits.filter((habit) => habit.archived))
  const dueToday = $derived(active.filter((habit) => habit.today.due))
  const doneToday = $derived(dueToday.filter((habit) => habit.today.done))

  async function load(includeArchived: boolean) {
    const seq = ++loadSeq
    const result = await fetchHabits(includeArchived)
    if (seq !== loadSeq) return
    if (!result.ok) {
      status = "error"
      return
    }
    habits = result.data.habits
    serverToday = result.data.todayKey
    status = "ready"
  }

  onMount(() => {
    void load(showArchived)
  })

  function setParams(patch: Record<string, string | null>, replace = false) {
    const next: Record<string, string> = { ...params }
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === "") delete next[key]
      else next[key] = value
    }
    onParamsChange(next, { replace })
  }

  function toggleArchived() {
    const next = !showArchived
    setParams({ archived: next ? "1" : null })
    void load(next)
  }

  function replaceHabit(habit: HabitSummary) {
    habits = habits.map((item) => (item.id === habit.id ? habit : item))
  }

  function saveFailed(result: { status: number; code: string | null }): string {
    if (result.status === 409) return t("life.habits.error.limit")
    if (result.status === 429) return t("life.common.tooMany")
    return t("life.common.saveFailed")
  }

  async function setCount(habit: HabitSummary, dateKey: string, count: number) {
    const previous = habit
    // Show the tap at once; the server's answer (with the new streak) replaces it.
    const checkins = { ...habit.checkins }
    if (count > 0) checkins[dateKey] = count
    else delete checkins[dateKey]
    replaceHabit({
      ...habit,
      checkins,
      today:
        dateKey === todayKey
          ? { ...habit.today, count, done: count >= habit.dailyTarget }
          : habit.today,
    })
    const seq = (checkinSeq.get(habit.id) ?? 0) + 1
    checkinSeq.set(habit.id, seq)
    const result = await setCheckinRequest(habit.id, dateKey, count)
    if (checkinSeq.get(habit.id) !== seq) return
    if (result.ok) {
      serverToday = result.data.todayKey
      replaceHabit(result.data.habit)
    } else {
      replaceHabit(previous)
      onNotify(
        result.status === 429 ? t("life.common.tooMany") : t("life.habits.checkinFailed"),
        "error",
      )
    }
  }

  async function create(input: HabitInput) {
    saving = true
    formError = ""
    const result = await createHabitRequest(input)
    saving = false
    if (!result.ok) {
      formError = saveFailed(result)
      return
    }
    habits = [
      ...habits.filter((habit) => !habit.archived),
      result.data.habit,
      ...habits.filter((habit) => habit.archived),
    ]
    creating = false
    onNotify(t("life.habits.created", { name: result.data.habit.name }), "success")
  }

  async function save(habit: HabitSummary, input: HabitInput) {
    saving = true
    formError = ""
    const result = await updateHabitRequest(habit.id, input)
    saving = false
    if (!result.ok) {
      formError = saveFailed(result)
      return
    }
    replaceHabit(result.data.habit)
    editingId = null
    onNotify(t("life.common.saved"), "success")
  }

  async function archive(habit: HabitSummary, next: boolean) {
    const result = await archiveHabitRequest(habit.id, next)
    if (!result.ok) {
      onNotify(t("life.common.saveFailed"), "error")
      return
    }
    if (next && !showArchived) {
      habits = habits.filter((item) => item.id !== habit.id)
      if (selectedId === habit.id) setParams({ habit: null }, true)
    } else {
      await load(showArchived)
    }
    onNotify(
      next
        ? t("life.habits.archived", { name: habit.name })
        : t("life.habits.restored", { name: habit.name }),
      "success",
    )
  }

  async function remove(habit: HabitSummary) {
    const result = await deleteHabitRequest(habit.id)
    if (!result.ok) {
      onNotify(t("life.common.deleteFailed"), "error")
      return
    }
    habits = habits.filter((item) => item.id !== habit.id)
    if (selectedId === habit.id) setParams({ habit: null }, true)
    onNotify(t("life.habits.deleted", { name: habit.name }), "success")
  }

  function toggle(habit: HabitSummary) {
    editingId = null
    formError = ""
    setParams({ habit: selectedId === habit.id ? null : habit.id })
  }
</script>

{#snippet card(habit: HabitSummary)}
  <HabitCard
    {habit}
    {todayKey}
    weeks={Number(range)}
    expanded={selectedId === habit.id}
    editing={editingId === habit.id}
    {saving}
    {formError}
    {dateLocale}
    {t}
    onToggle={() => toggle(habit)}
    onSetCount={(dateKey, count) => void setCount(habit, dateKey, count)}
    onEdit={(editing) => {
      formError = ""
      editingId = editing ? habit.id : null
    }}
    onSave={(input) => void save(habit, input)}
    onArchive={(next) => void archive(habit, next)}
    onDelete={() => void remove(habit)}
    onOpenGoal={() => onNavigate("goals")}
  />
{/snippet}

<LifeShell view="habits" labelledby="habits-title">
  <header class="life-head">
    <div>
      <h2 class="life-title" id="habits-title">{t("notesView.habits")}</h2>
      <p class="life-sub" data-habits-summary>
        {#if status !== "ready"}
          {t("life.habits.subtitle")}
        {:else if active.length === 0}
          {t("life.habits.subtitle")}
        {:else if dueToday.length === 0}
          {t("life.habits.nothingDue")}
        {:else}
          {t("life.habits.todaySummary", { done: doneToday.length, total: dueToday.length })}
        {/if}
      </p>
    </div>
    <div class="life-actions">
      <div class="life-seg" role="group" aria-label={t("life.habits.range")}>
        {#each HABIT_RANGES as option (option)}
          <button
            type="button"
            aria-pressed={range === option}
            onclick={() => setParams({ range: option === "12" ? null : option })}
          >
            {t("life.habits.rangeWeeks", { count: option })}
          </button>
        {/each}
      </div>
      <button
        type="button"
        class="life-btn life-btn--primary"
        data-action="new-habit"
        onclick={() => {
          formError = ""
          creating = true
        }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        {t("life.habits.new")}
      </button>
    </div>
  </header>

  {#if creating}
    <div class="life-card new-habit">
      <HabitForm
        {dateLocale}
        {t}
        {saving}
        error={formError}
        onSubmit={(input) => void create(input)}
        onCancel={() => (creating = false)}
      />
    </div>
  {/if}

  {#if status === "loading"}
    <div class="life-list" aria-busy="true" aria-label={t("notesModule.loading")}>
      {#each [0, 1, 2] as row (row)}<div class="life-skeleton"></div>{/each}
    </div>
  {:else if status === "error"}
    <div class="life-card life-state" role="alert">
      <h3>{t("life.habits.loadFailed")}</h3>
      <p>{t("life.common.loadFailedHint")}</p>
      <button
        type="button"
        class="life-btn"
        onclick={() => {
          status = "loading"
          void load(showArchived)
        }}
      >
        {t("notesModule.retry")}
      </button>
    </div>
  {:else}
    {#if active.length === 0 && !creating}
      <div class="life-card life-state" data-empty>
        <span class="life-state-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m8 12.500 2.800 2.800L16 9.800" /></svg>
        </span>
        <h3>{t("life.habits.emptyTitle")}</h3>
        <p>{t("life.habits.emptyBody")}</p>
        <button
          type="button"
          class="life-btn life-btn--primary"
          onclick={() => {
            formError = ""
            creating = true
          }}
        >
          {t("life.habits.new")}
        </button>
      </div>
    {:else}
      <ul class="life-list" data-habit-list>
        {#each active as habit (habit.id)}
          {@render card(habit)}
        {/each}
      </ul>
    {/if}

    <div class="archive-toggle">
      <button
        type="button"
        class="life-btn life-btn--quiet life-btn--small"
        aria-pressed={showArchived}
        data-action="toggle-archived"
        onclick={toggleArchived}
      >
        {showArchived ? t("life.habits.hideArchived") : t("life.habits.showArchived")}
      </button>
    </div>

    {#if showArchived}
      <h3 class="life-section-title">
        {t("life.habits.archivedTitle")}<span class="life-count">{archived.length}</span>
      </h3>
      {#if archived.length === 0}
        <p class="life-sub">{t("life.habits.archivedEmpty")}</p>
      {:else}
        <ul class="life-list" data-habit-archive>
          {#each archived as habit (habit.id)}
            {@render card(habit)}
          {/each}
        </ul>
      {/if}
    {/if}
  {/if}
</LifeShell>

<style>
  .new-habit {
    margin-bottom: 0.9rem;
  }
  .archive-toggle {
    display: flex;
    justify-content: flex-start;
    margin-top: 0.9rem;
  }
</style>
