<!-- Create or edit one habit. Validates with the same function the API uses. -->
<script lang="ts">
  import { onMount } from "svelte"
  import {
    HABIT_COLOR_COUNT,
    HABIT_DAILY_TARGET_MAX,
    HABIT_ICONS,
    HABIT_NAME_MAX,
    type HabitDto,
    type HabitIconKey,
    type HabitInput,
    sanitizeHabitInput,
  } from "../../lib/habits/habits"
  import { lifeRequest } from "../../lib/habits/client"
  import { HABIT_CADENCES, type HabitCadence } from "../../lib/habits/streaks"
  import type { Translator } from "../../lib/i18n"
  import { CALENDAR_EVENT_HUES } from "../../lib/notes/calendarLayout"
  import { toggleNumber, weekdayLabels } from "../../lib/notes/settings/format"
  import HabitIcon from "./HabitIcon.svelte"

  interface Props {
    /** The habit being edited; leave out to create one. */
    habit?: HabitDto
    dateLocale: string
    t: Translator["t"]
    saving: boolean
    error: string
    onSubmit: (input: HabitInput) => void
    onCancel: () => void
  }

  const { habit, dateLocale, t, saving, error, onSubmit, onCancel }: Props = $props()

  const uid = $props.id()

  // The form edits its own copy; the parent replaces the habit only after a save.
  // svelte-ignore state_referenced_locally
  let name = $state(habit?.name ?? "")
  // svelte-ignore state_referenced_locally
  let icon = $state<HabitIconKey>(habit?.icon ?? "")
  // svelte-ignore state_referenced_locally
  let color = $state<number | null>(habit?.color ?? null)
  // svelte-ignore state_referenced_locally
  let cadence = $state<HabitCadence>(habit?.cadence ?? "daily")
  // svelte-ignore state_referenced_locally
  let weekdays = $state<number[]>(habit?.weekdays.length ? [...habit.weekdays] : [1, 2, 3, 4, 5])
  // svelte-ignore state_referenced_locally
  let weeklyTarget = $state(habit?.weeklyTarget ?? 3)
  // svelte-ignore state_referenced_locally
  let dailyTarget = $state(habit?.dailyTarget ?? 1)
  // svelte-ignore state_referenced_locally
  let goalId = $state(habit?.goalId ?? "")
  let localError = $state("")
  let goals = $state.raw<Array<{ id: string; title: string }>>([])
  let nameInput = $state<HTMLInputElement | null>(null)

  const dayNames = $derived(weekdayLabels(dateLocale, "short"))
  const dayNamesLong = $derived(weekdayLabels(dateLocale, "long"))

  const CADENCE_LABEL = {
    daily: "life.habits.cadence.daily",
    weekdays: "life.habits.cadence.weekdays",
    weekly: "life.habits.cadence.weekly",
  } as const

  const ERROR_LABEL = {
    name: "life.habits.error.name",
    weekdays: "life.habits.error.weekdays",
    goal: "life.habits.error.goal",
  } as const

  onMount(() => {
    nameInput?.focus()
    void loadGoals()
  })

  /** Rhythm goals that are still running, for the optional link. */
  async function loadGoals() {
    const result = await lifeRequest<{
      goals?: Array<{ id: string; title: string; kind: string; status: string }>
    }>("/api/notes/goals")
    if (!result.ok || !Array.isArray(result.data.goals)) return
    goals = result.data.goals
      .filter(
        (goal) =>
          goal.kind === "rhythm" &&
          (goal.id === goalId || (goal.status !== "dropped" && goal.status !== "achieved")),
      )
      .map((goal) => ({ id: goal.id, title: goal.title }))
  }

  function step(value: number, delta: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value + delta))
  }

  function submit(event: SubmitEvent) {
    event.preventDefault()
    if (saving) return
    const checked = sanitizeHabitInput({
      name,
      icon,
      color,
      cadence,
      weekdays,
      weeklyTarget,
      dailyTarget,
      goalId: goalId || null,
    })
    if (!checked.ok) {
      localError = t(ERROR_LABEL[checked.code])
      if (checked.code === "name") nameInput?.focus()
      return
    }
    localError = ""
    onSubmit(checked.value)
  }
</script>

<form class="life-form" onsubmit={submit} oninput={() => (localError = "")} novalidate>
  <h3 class="life-form-title">
    {habit ? t("life.habits.form.editTitle") : t("life.habits.form.newTitle")}
  </h3>

  <div class="life-field">
    <label for="{uid}-name">{t("life.habits.form.name")}</label>
    <input
      id="{uid}-name"
      class="life-input"
      type="text"
      maxlength={HABIT_NAME_MAX}
      autocomplete="off"
      placeholder={t("life.habits.form.namePlaceholder")}
      bind:value={name}
      bind:this={nameInput}
    />
  </div>

  <fieldset class="life-field">
    <legend>{t("life.habits.form.cadence")}</legend>
    <div class="life-seg" role="group">
      {#each HABIT_CADENCES as option (option)}
        <button type="button" aria-pressed={cadence === option} onclick={() => (cadence = option)}>
          {t(CADENCE_LABEL[option])}
        </button>
      {/each}
    </div>
    {#if cadence === "weekdays"}
      <div class="life-chips" role="group" aria-label={t("life.habits.form.weekdays")}>
        {#each dayNames as label, index (index)}
          {@const day = index + 1}
          <button
            type="button"
            class="life-chip"
            aria-pressed={weekdays.includes(day)}
            aria-label={dayNamesLong[index]}
            onclick={() => (weekdays = toggleNumber(weekdays, day, !weekdays.includes(day)))}
          >
            {label}
          </button>
        {/each}
      </div>
      <p class="life-hint">{t("life.habits.form.weekdaysHint")}</p>
    {:else if cadence === "weekly"}
      <div class="stepper">
        <button
          type="button"
          class="life-icon-btn"
          aria-label={t("life.habits.form.fewer")}
          disabled={weeklyTarget <= 1}
          onclick={() => (weeklyTarget = step(weeklyTarget, -1, 1, 7))}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>
        </button>
        <output class="stepper-value" aria-live="polite">
          {t("life.habits.form.timesAWeek", { count: weeklyTarget })}
        </output>
        <button
          type="button"
          class="life-icon-btn"
          aria-label={t("life.habits.form.more")}
          disabled={weeklyTarget >= 7}
          onclick={() => (weeklyTarget = step(weeklyTarget, 1, 1, 7))}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </button>
      </div>
      <p class="life-hint">{t("life.habits.form.weeklyHint")}</p>
    {/if}
  </fieldset>

  <fieldset class="life-field">
    <legend>{t("life.habits.form.dailyTarget")}</legend>
    <div class="stepper">
      <button
        type="button"
        class="life-icon-btn"
        aria-label={t("life.habits.form.fewer")}
        disabled={dailyTarget <= 1}
        onclick={() => (dailyTarget = step(dailyTarget, -1, 1, HABIT_DAILY_TARGET_MAX))}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>
      </button>
      <output class="stepper-value" aria-live="polite">
        {dailyTarget === 1
          ? t("life.habits.form.onceADay")
          : t("life.habits.form.timesADay", { count: dailyTarget })}
      </output>
      <button
        type="button"
        class="life-icon-btn"
        aria-label={t("life.habits.form.more")}
        disabled={dailyTarget >= HABIT_DAILY_TARGET_MAX}
        onclick={() => (dailyTarget = step(dailyTarget, 1, 1, HABIT_DAILY_TARGET_MAX))}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      </button>
    </div>
    <p class="life-hint">{t("life.habits.form.dailyTargetHint")}</p>
  </fieldset>

  <fieldset class="life-field">
    <legend>{t("life.habits.form.icon")}</legend>
    <div class="swatches">
      {#each HABIT_ICONS as option (option)}
        <button
          type="button"
          class="swatch"
          aria-pressed={icon === option}
          aria-label={t(`life.habits.icon.${option || "default"}`)}
          title={t(`life.habits.icon.${option || "default"}`)}
          onclick={() => (icon = option)}
        >
          <HabitIcon icon={option} size={18} />
        </button>
      {/each}
    </div>
  </fieldset>

  <fieldset class="life-field">
    <legend>{t("life.habits.form.color")}</legend>
    <div class="swatches">
      <button
        type="button"
        class="swatch swatch--auto"
        aria-pressed={color === null}
        onclick={() => (color = null)}
      >
        {t("life.habits.form.colorAuto")}
      </button>
      {#each { length: HABIT_COLOR_COUNT }, index (index)}
        <button
          type="button"
          class="swatch swatch--color"
          style:--habit-hue={CALENDAR_EVENT_HUES[index]}
          aria-pressed={color === index}
          aria-label={t("life.habits.form.colorN", { n: index + 1 })}
          onclick={() => (color = index)}
        >
          <span></span>
        </button>
      {/each}
    </div>
  </fieldset>

  <div class="life-field">
    <label for="{uid}-goal">{t("life.habits.form.goal")}</label>
    <select id="{uid}-goal" class="life-input" bind:value={goalId}>
      <option value="">{t("life.habits.form.goalNone")}</option>
      {#each goals as goal (goal.id)}
        <option value={goal.id}>{goal.title}</option>
      {/each}
    </select>
    <p class="life-hint">
      {goals.length === 0 ? t("life.habits.form.goalEmpty") : t("life.habits.form.goalHint")}
    </p>
  </div>

  {#if localError || error}
    <p class="life-error" role="alert">{localError || error}</p>
  {/if}

  <div class="life-form-actions">
    <button type="submit" class="life-btn life-btn--primary" disabled={saving}>
      {saving ? t("life.common.saving") : habit ? t("life.common.save") : t("life.habits.form.create")}
    </button>
    <button type="button" class="life-btn life-btn--quiet" onclick={onCancel} disabled={saving}>
      {t("life.common.cancel")}
    </button>
  </div>
</form>

<style>
  .stepper {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    width: fit-content;
    padding: 2px;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md);
  }
  .stepper-value {
    min-width: 8.5rem;
    font-size: 0.9rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .swatch {
    display: grid;
    place-items: center;
    min-width: 40px;
    height: 40px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: var(--color-surface-subtle);
    color: var(--color-secondary);
    font: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
  }
  .swatch[aria-pressed="true"] {
    border-color: var(--color-primary);
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: 0 0 0 1px var(--color-primary);
  }
  .swatch--auto {
    padding: 0 0.7rem;
  }
  .swatch--color span {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: oklch(var(--life-mark-l, 0.6) var(--life-mark-c, 0.15) var(--habit-hue));
  }

  @media (hover: hover) and (pointer: fine) {
    .swatch:not([aria-pressed="true"]):hover {
      background: var(--color-surface-hover);
    }
  }
</style>
