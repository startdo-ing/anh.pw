<!--
  One habit: its name and streak, the last seven days and today as tap targets,
  and (when selected) its statistics, week grid and actions.
-->
<script lang="ts">
  import {
    backfillDays,
    checkinMap,
    habitHue,
    habitRangeView,
    habitSchedule,
    type HabitInput,
    type HabitSummary,
    nextCheckinCount,
  } from "../../lib/habits/habits"
  import { isDayComplete, isScheduledWeekday } from "../../lib/habits/streaks"
  import type { Translator } from "../../lib/i18n"
  import HabitForm from "./HabitForm.svelte"
  import HabitGrid from "./HabitGrid.svelte"
  import HabitIcon from "./HabitIcon.svelte"

  interface Props {
    habit: HabitSummary
    todayKey: string
    weeks: number
    expanded: boolean
    editing: boolean
    saving: boolean
    formError: string
    dateLocale: string
    t: Translator["t"]
    onToggle: () => void
    onSetCount: (dateKey: string, count: number) => void
    onEdit: (editing: boolean) => void
    onSave: (input: HabitInput) => void
    onArchive: (archived: boolean) => void
    onDelete: () => void
    onOpenGoal: () => void
  }

  const {
    habit,
    todayKey,
    weeks,
    expanded,
    editing,
    saving,
    formError,
    dateLocale,
    t,
    onToggle,
    onSetCount,
    onEdit,
    onSave,
    onArchive,
    onDelete,
    onOpenGoal,
  }: Props = $props()

  let confirmingDelete = $state(false)

  const hue = $derived(habitHue(habit))
  const schedule = $derived(habitSchedule(habit))
  const checkins = $derived(checkinMap(habit.checkins))

  const weekdayFormat = $derived(
    new Intl.DateTimeFormat(dateLocale, { timeZone: "UTC", weekday: "narrow" }),
  )
  const dayFormat = $derived(
    new Intl.DateTimeFormat(dateLocale, {
      timeZone: "UTC",
      weekday: "long",
      day: "numeric",
      month: "long",
    }),
  )

  /** The seven days before today and today itself, oldest first. */
  const days = $derived(
    backfillDays(todayKey).map((dateKey) => {
      const count = checkins.get(dateKey) ?? 0
      const date = new Date(`${dateKey}T00:00:00Z`)
      return {
        dateKey,
        count,
        done: isDayComplete(schedule, count),
        rest: !isScheduledWeekday(schedule, dateKey),
        isToday: dateKey === todayKey,
        weekday: weekdayFormat.format(date),
        label: dayFormat.format(date),
      }
    }),
  )

  const cadenceText = $derived.by(() => {
    if (habit.cadence === "weekly") {
      return t("life.habits.form.timesAWeek", { count: habit.weeklyTarget })
    }
    if (habit.cadence === "weekdays") {
      const format = new Intl.DateTimeFormat(dateLocale, { timeZone: "UTC", weekday: "short" })
      return habit.weekdays
        .map((day) => format.format(new Date(Date.UTC(2024, 0, day))))
        .join(", ")
    }
    return t("life.habits.cadence.daily")
  })

  /** A bare length for the statistics, where the label already says "streak". */
  function lengthText(count: number, unit: "day" | "week"): string {
    if (unit === "week") {
      return count === 1 ? t("life.habits.oneWeek") : t("life.habits.countWeeks", { count })
    }
    return count === 1 ? t("life.habits.oneDay") : t("life.habits.countDays", { count })
  }

  function streakText(count: number, unit: "day" | "week"): string {
    return unit === "week"
      ? t("life.habits.streakWeeks", { count })
      : t("life.habits.streakDays", { count })
  }

  const view = $derived(expanded ? habitRangeView(habit, todayKey, weeks) : null)
  const ratePercent = $derived(
    view && view.rate.rate !== null ? Math.round(view.rate.rate * 100) : null,
  )

  function dayAria(day: (typeof days)[number]): string {
    const state = day.done
      ? t("life.habits.cell.done")
      : day.count > 0
        ? t("life.habits.dayCount", { count: day.count, target: habit.dailyTarget })
        : day.rest
          ? t("life.habits.cell.rest")
          : t("life.habits.dayNotDone")
    return `${day.isToday ? t("life.habits.today") : day.label}: ${state}`
  }
</script>

<li class="habit life-card" data-habit={habit.id} data-expanded={expanded ? "" : undefined} style:--habit-hue={hue}>
  <div class="habit-main">
    <button
      type="button"
      class="habit-head"
      aria-expanded={expanded}
      aria-controls="habit-detail-{habit.id}"
      onclick={onToggle}
    >
      <span class="habit-icon"><HabitIcon icon={habit.icon} size={20} /></span>
      <span class="habit-text">
        <span class="habit-name">{habit.name}</span>
        <span class="habit-meta">
          <span>{cadenceText}</span>
          {#if habit.dailyTarget > 1}
            <span>· {t("life.habits.form.timesADay", { count: habit.dailyTarget })}</span>
          {/if}
          {#if habit.archived}
            <span class="life-badge">{t("life.habits.archivedBadge")}</span>
          {:else if habit.streak.current > 0}
            <span class="habit-streak" data-streak>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c1 3.500 5 5.500 5 10a5 5 0 0 1-10 0c0-1.500.500-2.800 1.500-3.800.300 1.300 1 2.100 2 2.300C10 9 10.500 6 12 3z" /></svg>
              {streakText(habit.streak.current, habit.streak.unit)}
            </span>
          {/if}
        </span>
      </span>
      <svg class="habit-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
    </button>

    <div class="habit-days" role="group" aria-label={t("life.habits.lastDays")}>
      {#each days as day (day.dateKey)}
        <button
          type="button"
          class="day"
          class:is-today={day.isToday}
          data-day={day.dateKey}
          data-done={day.done ? "" : undefined}
          data-partial={!day.done && day.count > 0 ? "" : undefined}
          data-rest={day.rest && day.count === 0 ? "" : undefined}
          aria-pressed={day.done}
          aria-label={dayAria(day)}
          title={dayAria(day)}
          disabled={habit.archived}
          onclick={() => onSetCount(day.dateKey, nextCheckinCount(day.count, habit.dailyTarget))}
        >
          <span class="day-name" aria-hidden="true">
            {day.isToday ? t("life.habits.todayShort") : day.weekday}
          </span>
          <span class="day-mark" aria-hidden="true">
            {#if day.done}
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
            {:else if day.count > 0}
              {day.count}
            {/if}
          </span>
        </button>
      {/each}
    </div>
  </div>

  {#if expanded}
    <div class="habit-detail" id="habit-detail-{habit.id}">
      {#if editing}
        <HabitForm
          {habit}
          {dateLocale}
          {t}
          {saving}
          error={formError}
          onSubmit={onSave}
          onCancel={() => onEdit(false)}
        />
      {:else if view}
        <dl class="stats">
          <div>
            <dt>{t("life.habits.stat.current")}</dt>
            <dd data-stat="current">{lengthText(habit.streak.current, habit.streak.unit)}</dd>
          </div>
          <div>
            <dt>{t("life.habits.stat.best")}</dt>
            <dd data-stat="best">{lengthText(habit.streak.best, habit.streak.unit)}</dd>
          </div>
          <div>
            <dt>{t("life.habits.stat.rate", { weeks })}</dt>
            <dd data-stat="rate">
              {ratePercent === null ? "–" : `${ratePercent}%`}
              {#if view.rate.expected > 0}
                <small>{t("life.habits.stat.rateDetail", { done: view.rate.done, expected: view.rate.expected })}</small>
              {/if}
            </dd>
          </div>
          <div>
            <dt>{t("life.habits.stat.week")}</dt>
            <dd data-stat="week">{habit.today.weekDone}/{habit.today.weekTarget}</dd>
          </div>
        </dl>

        <HabitGrid
          grid={view.grid}
          cadence={habit.cadence}
          {hue}
          {dateLocale}
          {t}
          summary={t("life.habits.gridSummary", {
            weeks,
            done: view.rate.done,
            expected: view.rate.expected,
          })}
        />

        {#if habit.goalTitle}
          <p class="goal">
            <span class="life-muted">{t("life.habits.linkedGoal")}</span>
            <button type="button" class="goal-link" onclick={onOpenGoal}>{habit.goalTitle}</button>
          </p>
        {/if}

        <div class="life-form-actions habit-actions">
          {#if confirmingDelete}
            <p class="confirm" role="alert">{t("life.habits.deleteConfirm")}</p>
            <button
              type="button"
              class="life-btn life-btn--danger life-btn--small"
              data-action="delete-confirm"
              onclick={onDelete}
            >
              {t("life.habits.deleteYes")}
            </button>
            <button
              type="button"
              class="life-btn life-btn--small"
              onclick={() => (confirmingDelete = false)}
            >
              {t("life.common.keep")}
            </button>
          {:else}
            {#if !habit.archived}
              <button
                type="button"
                class="life-btn life-btn--small"
                data-action="edit"
                onclick={() => onEdit(true)}
              >
                {t("life.common.edit")}
              </button>
            {/if}
            <button
              type="button"
              class="life-btn life-btn--small"
              data-action="archive"
              onclick={() => onArchive(!habit.archived)}
            >
              {habit.archived ? t("life.habits.restore") : t("life.habits.archive")}
            </button>
            <button
              type="button"
              class="life-btn life-btn--quiet life-btn--small"
              data-action="delete"
              onclick={() => (confirmingDelete = true)}
            >
              {t("life.common.delete")}
            </button>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
</li>

<style>
  .habit {
    --mark: oklch(var(--life-mark-l, 0.6) var(--life-mark-c, 0.15) var(--habit-hue));
    --mark-soft: color-mix(in oklab, var(--mark) 14%, var(--color-surface));
    overflow: hidden;
  }

  .habit-main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.4rem 0.75rem;
    padding: 0.45rem 0.7rem 0.45rem 0.45rem;
  }

  .habit-head {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
    min-height: 52px;
    padding: 0.3rem 0.4rem;
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .habit-icon {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: var(--radius-md);
    background: var(--mark-soft);
    color: var(--mark);
  }
  .habit-text {
    display: grid;
    gap: 0.1rem;
    min-width: 0;
  }
  .habit-name {
    overflow: hidden;
    font-size: 0.96rem;
    font-weight: 650;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .habit-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.1rem 0.4rem;
    color: var(--color-secondary);
    font-size: 0.78rem;
    line-height: 1.4;
  }
  .habit-streak {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    color: var(--color-primary);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .habit-streak svg {
    color: var(--color-tertiary);
  }
  .habit-chevron {
    color: var(--color-secondary);
    transition: transform 180ms var(--ease-out);
  }
  [data-expanded] .habit-chevron {
    transform: rotate(90deg);
  }

  /* Days: a weekday letter above a round mark. The whole column is the target. */
  .habit-days {
    display: flex;
    gap: 2px;
  }
  .day {
    display: grid;
    justify-items: center;
    gap: 0.2rem;
    width: 38px;
    min-height: 52px;
    padding: 0.25rem 0;
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: var(--color-secondary);
    font: inherit;
    cursor: pointer;
  }
  .day:disabled {
    cursor: default;
  }
  .day-name {
    font-size: 0.68rem;
    font-weight: 600;
    line-height: 1;
  }
  .day-mark {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1.5px var(--color-border-strong);
    color: var(--color-primary);
    font-size: 0.72rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    transition:
      background-color 160ms ease,
      transform 160ms var(--ease-out);
  }
  .day[data-rest] .day-mark {
    box-shadow: inset 0 0 0 1px var(--color-border);
    opacity: 0.6;
  }
  .day[data-partial] .day-mark {
    background: var(--mark-soft);
    box-shadow: inset 0 0 0 1.5px var(--mark);
  }
  .day[data-done] .day-mark {
    background: var(--mark);
    box-shadow: none;
    color: var(--life-mark-ink, #fff);
  }
  .day:active:not(:disabled) .day-mark {
    transform: scale(0.9);
  }
  .day.is-today {
    width: 48px;
    margin-left: 0.3rem;
    color: var(--color-primary);
  }
  .day.is-today .day-mark {
    width: 34px;
    height: 34px;
    box-shadow: inset 0 0 0 2px var(--mark);
  }
  .day.is-today[data-done] .day-mark {
    box-shadow: none;
  }

  .habit-detail {
    display: grid;
    gap: 1rem;
    padding: 0.9rem 1.1rem 1.1rem;
    border-top: 1px solid var(--color-border);
  }
  .habit-detail :global(.life-form) {
    padding: 0;
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.6rem 1rem;
    margin: 0;
  }
  .stats dt {
    color: var(--color-secondary);
    font-size: 0.74rem;
    font-weight: 600;
  }
  .stats dd {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 0.4rem;
    margin: 0.15rem 0 0;
    font-size: 1.15rem;
    font-weight: 650;
    letter-spacing: -0.01em;
    font-variant-numeric: tabular-nums;
  }
  .stats small {
    color: var(--color-secondary);
    font-size: 0.74rem;
    font-weight: 500;
    letter-spacing: 0;
  }

  .goal {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    margin: 0;
    font-size: 0.84rem;
  }
  .goal-link {
    min-height: 32px;
    padding: 0 0.3rem;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--color-tertiary);
    font: inherit;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
  }
  .confirm {
    flex-basis: 100%;
    margin: 0;
    font-size: 0.86rem;
    font-weight: 600;
  }

  @media (hover: hover) and (pointer: fine) {
    .habit-head:hover,
    .day:not(:disabled):hover {
      background: var(--color-surface-hover);
    }
    .goal-link:hover {
      text-decoration: underline;
    }
  }

  @media (max-width: 759px) {
    .habit-main {
      grid-template-columns: minmax(0, 1fr);
      padding: 0.4rem 0.5rem 0.55rem;
    }
    .habit-days {
      justify-content: space-between;
      gap: 0;
    }
    .day {
      flex: 1;
      width: auto;
      max-width: 44px;
    }
    .day.is-today {
      flex: 1.3;
      width: auto;
      max-width: 56px;
      margin-left: 0;
    }
    .stats {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .habit-detail {
      padding: 0.8rem 0.85rem 1rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .habit-chevron,
    .day-mark {
      transition: none;
    }
  }
</style>
