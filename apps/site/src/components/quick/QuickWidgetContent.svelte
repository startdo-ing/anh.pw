<script lang="ts" module>
  export interface QuickMemo {
    id: string
    content: string
    metadata?: unknown
    space?: string | null
  }

  export interface QuickList {
    status: "idle" | "loading" | "ready" | "error"
    memos: QuickMemo[]
  }

  export type QuickOpenView = "people" | "tasks" | "timeline" | "trash" | "goals"

  /** Data of the Today, Habits and Renewals widgets, loaded by the board itself. */
  export interface QuickLife {
    habits: {
      status: QuickList["status"]
      /** False when Habits is switched off in settings. */
      enabled: boolean
      items: import("../../lib/habits/habits").HabitDayItem[]
    }
    /** Tasks due today or overdue. */
    dueTasks: QuickList
    renewals: {
      status: QuickList["status"]
      rows: import("../../lib/money/spend").RenewalRow[]
    }
  }
</script>

<script lang="ts">
  import {
    DEEPSEEK_MODEL_PRICES,
    DEEPSEEK_PRICING_URL,
    formatCountdown,
    formatUsdPerMillion,
    getDeepSeekPriceSnapshot,
    VIETNAM_TIME_ZONE,
  } from "../../lib/deepseek/pricingSchedule"
  import { computeGoalProgressPercent, type GoalSummaryDto } from "../../lib/goals/goalHelpers"
  import { habitHue, type HabitDayItem, nextCheckinCount } from "../../lib/habits/habits"
  import { createTranslator, localeToDateLocale, type Locale } from "../../lib/i18n"
  import type { MessageKey } from "../../lib/i18n/messages"
  import { getDayLunarAlmanac, getUpcomingLunarMilestones } from "../../lib/lunar/vietnameseLunar"
  import { stripMarkdownForPreview } from "../../lib/notes/attachments"
  import {
    CALENDAR_EVENT_HUES,
    preferredEventColorIndex,
    sanitizeEventColor,
    scheduleColorIdentity,
  } from "../../lib/notes/calendarLayout"
  import type { SidebarStats } from "../../lib/notes/listing"
  import { addDaysToDateKey, resolveMemoTaskSummary } from "../../lib/notes/metadata"
  import {
    collapseQuickOccurrences,
    quickTaskTitle,
    type QuickWidgetSize,
    type QuickWidgetType,
  } from "../../lib/notes/quickWidgets"
  import { extractTaskTitle } from "../../lib/notes/taskTable"
  import type { ProjectedScheduleOccurrence } from "../../lib/relationships/scheduleResolver"
  import AnalogClock from "../AnalogClock.svelte"
  import HabitIcon from "../habits/HabitIcon.svelte"

  interface Props {
    type: QuickWidgetType
    size: QuickWidgetSize
    locale: Locale
    nowMs: number
    todayDateStr: string
    stats: SidebarStats
    upcoming: ProjectedScheduleOccurrence[]
    upcomingReady: boolean
    goals: GoalSummaryDto[]
    goalsReady: boolean
    tasks: QuickList
    pinned: QuickList
    life: QuickLife
    draft: string
    captureState: "idle" | "saving" | "saved" | "failed"
    onDraft: (value: string) => void
    onCapture: () => void
    onRetryLists: () => void
    onOpenLunar: () => void
    onOpenOccurrence: (occurrence: ProjectedScheduleOccurrence) => void
    onOpenView: (view: QuickOpenView) => void
    onOpenPinned: () => void
    onOpenSpace: (name: string) => void
    onOpenNote: (id: string) => void
    /** Sets today's count of a habit (0 undoes the check-in). */
    onCheckHabit: (habit: HabitDayItem, count: number) => void
    /** Opens the Habits or the Money view, optionally with its own URL parameters. */
    onOpenModule: (view: "habits" | "money", params?: Record<string, string>) => void
    onRetryLife: () => void
  }

  const {
    type,
    size,
    locale,
    nowMs,
    todayDateStr,
    stats,
    upcoming,
    upcomingReady,
    goals,
    goalsReady,
    tasks,
    pinned,
    life,
    draft,
    captureState,
    onDraft,
    onCapture,
    onRetryLists,
    onOpenLunar,
    onOpenOccurrence,
    onOpenView,
    onOpenPinned,
    onOpenSpace,
    onOpenNote,
    onCheckHabit,
    onOpenModule,
    onRetryLife,
  }: Props = $props()

  const t = $derived(createTranslator(locale).t)
  const dateLocale = $derived(localeToDateLocale(locale))
  const now = $derived(new Date(nowMs))
  const snapshot = $derived(getDeepSeekPriceSnapshot(now))
  const lunarDateStr = $derived(snapshot.vietnam.dateStr)
  const almanac = $derived(type === "lunar" ? getDayLunarAlmanac(lunarDateStr) : null)
  const nextMilestone = $derived(
    type === "lunar"
      ? (getUpcomingLunarMilestones(lunarDateStr, 3).find((item) => item.daysUntil > 0) ?? null)
      : null,
  )

  function formatNow(options: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat(dateLocale, { timeZone: VIETNAM_TIME_ZONE, ...options }).format(now)
  }

  const isPeak = $derived(snapshot.kind === "peak")
  const remaining = $derived(formatCountdown(snapshot.msUntilChange))
  const reason = $derived.by(() => {
    if (snapshot.reason === "peak-window") return t("quick.reasonPeak")
    if (snapshot.reason === "weekend") return t("quick.reasonWeekend")
    if (snapshot.reason === "holiday") {
      return snapshot.holidayId
        ? t("quick.reasonHoliday", {
            holiday: t(`quick.holiday.${snapshot.holidayId}` as MessageKey),
          })
        : t("quick.reasonHolidayGeneric")
    }
    return t("quick.reasonOutside")
  })
  const peakWindows = $derived(
    snapshot.todayPeakWindowsVietnam.map((window) => `${window.start}–${window.end}`).join(" · "),
  )

  /** 24-hour dial geometry: one arc per peak window, plus the hand for "now". */
  const dial = $derived.by(() => {
    const point = (minutes: number) => {
      const angle = (minutes / 1440) * Math.PI * 2 - Math.PI / 2
      return [60 + Math.cos(angle) * 46, 60 + Math.sin(angle) * 46] as const
    }
    const toMinutes = (label: string) => {
      const [hour, minute] = label.split(":").map(Number)
      return hour * 60 + minute
    }
    const { hour, minute } = snapshot.vietnam
    return {
      arcs: snapshot.todayPeakWindowsVietnam.map((window) => {
        const [x1, y1] = point(toMinutes(window.start))
        const [x2, y2] = point(toMinutes(window.end))
        return `M ${x1} ${y1} A 46 46 0 0 1 ${x2} ${y2}`
      }),
      hand: point(hour * 60 + minute),
    }
  })

  const prices = $derived(
    (["flash", "pro"] as const).map((model) => ({
      model,
      label: t(`quick.${model}`),
      cacheHit: DEEPSEEK_MODEL_PRICES[model].cacheHit[snapshot.kind],
      cacheMiss: DEEPSEEK_MODEL_PRICES[model].cacheMiss[snapshot.kind],
      output: DEEPSEEK_MODEL_PRICES[model].output[snapshot.kind],
    })),
  )

  const events = $derived(
    type === "upcoming" || type === "today" ? collapseQuickOccurrences(upcoming) : [],
  )

  function dayLabel(dateStr: string): string {
    if (dateStr <= todayDateStr) return t("quick.today")
    if (dateStr === addDaysToDateKey(todayDateStr, 1)) return t("quick.tomorrow")
    return shortDate(dateStr, true)
  }

  function shortDate(dateStr: string, withWeekday = false): string {
    return new Intl.DateTimeFormat(dateLocale, {
      timeZone: "UTC",
      day: "numeric",
      month: "short",
      ...(withWeekday ? { weekday: "short" as const } : {}),
    }).format(new Date(`${dateStr}T00:00:00Z`))
  }

  function eventWhen(event: ProjectedScheduleOccurrence): string {
    const day = dayLabel(event.occurrenceDateStr)
    if (event.startTime) return `${day} ${event.startTime}`
    if (event.spanEndDateStr > event.occurrenceDateStr) {
      return `${day} ${t("quick.until", { date: shortDate(event.spanEndDateStr) })}`
    }
    return day
  }

  function eventHue(occurrence: ProjectedScheduleOccurrence): number {
    const index =
      sanitizeEventColor(occurrence.color) ??
      preferredEventColorIndex(scheduleColorIdentity(occurrence))
    return CALENDAR_EVENT_HUES[index]
  }

  /** Today: habits that still ask for something come first, finished ones after. */
  const todayHabits = $derived(
    type === "today"
      ? [...life.habits.items].sort((a, b) => Number(a.done) - Number(b.done))
      : [],
  )
  const habitsDone = $derived(life.habits.items.filter((habit) => habit.done).length)
  /** Habits: longest current streak first. */
  const streakRows = $derived(
    type === "habits"
      ? [...life.habits.items].sort((a, b) => b.streak.current - a.streak.current)
      : [],
  )
  const renewalRows = $derived(
    type === "renewals" ? life.renewals.rows.slice(0, size === "wide" ? 3 : 6) : [],
  )

  function streakLabel(habit: HabitDayItem): string {
    return habit.streak.unit === "week"
      ? t("life.habits.streakWeeks", { count: habit.streak.current })
      : t("life.habits.streakDays", { count: habit.streak.current })
  }

  function habitAria(habit: HabitDayItem): string {
    const state = habit.done
      ? t("life.quick.habitDone", { name: habit.name })
      : habit.target > 1
        ? t("life.quick.habitCount", { name: habit.name, count: habit.count, target: habit.target })
        : t("life.quick.habitCheck", { name: habit.name })
    return state
  }

  function daysLabel(days: number): string {
    if (days === 0) return t("life.money.today")
    if (days === 1) return t("life.money.tomorrow")
    return t("life.money.inDays", { count: days })
  }

  const taskRows = $derived(
    type === "tasks" || type === "today"
      ? (type === "today" ? life.dueTasks : tasks).memos.map((memo) => {
          const summary = resolveMemoTaskSummary(memo)
          return {
            id: memo.id,
            title: quickTaskTitle(extractTaskTitle(memo.content)),
            due: summary.targetDateKey,
            overdue: summary.isOverdue,
            progress:
              summary.checklistTotal > 1
                ? `${summary.checklistCompleted}/${summary.checklistTotal}`
                : "",
          }
        })
      : [],
  )

  const activeGoals = $derived(
    goals
      .filter((goal) => goal.status === "on_track" || goal.status === "at_risk")
      .sort((a, b) => Number(b.status === "at_risk") - Number(a.status === "at_risk")),
  )

  const openSpaces = $derived(
    stats.spaces.filter((space) => !space.locked).sort((a, b) => b.count - a.count),
  )

  function noteTitle(memo: QuickMemo): string {
    const firstLine = memo.content.split("\n").find((line) => line.trim()) ?? ""
    return stripMarkdownForPreview(firstLine, 90) || stripMarkdownForPreview(memo.content, 90)
  }
</script>

{#snippet message(text: string)}
  <p class="empty">{text}</p>
{/snippet}

{#snippet listState(list: QuickList, emptyText: string)}
  {#if list.status === "error"}
    <p class="empty">
      {t("quick.loadFailed")}
      <button type="button" class="text-link" onclick={onRetryLists}>{t("quick.retry")}</button>
    </p>
  {:else if list.memos.length === 0}
    {@render message(list.status === "ready" ? emptyText : t("quick.loading"))}
  {/if}
{/snippet}

{#if type === "clock"}
  <div class="clock">
    <AnalogClock
      hour={snapshot.vietnam.hour}
      minute={snapshot.vietnam.minute}
      second={snapshot.vietnam.second}
    />
    <div class="clock-text">
      <p class="clock-time">
        {formatNow({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
      </p>
      <p class="muted">{formatNow({ weekday: "long" })}</p>
      <p class="muted">
        {formatNow({
          day: "numeric",
          month: "short",
          ...(size === "small" ? {} : { year: "numeric" as const }),
        })}
      </p>
    </div>
  </div>
{:else if type === "lunar"}
  {#if almanac}
    <button type="button" class="lunar" onclick={onOpenLunar} title={t("quick.openLunar")}>
      <span class="lunar-day">{almanac.lunarDay}</span>
      <span class="lunar-text">
        <strong>{almanac.lunarMonthLabel}</strong>
        <span class="muted">{almanac.canChiYear}</span>
        {#if almanac.lunarHoliday}
          <span class="lunar-holiday">{almanac.lunarHoliday}</span>
        {:else if nextMilestone}
          <span class="muted lunar-next">
            {nextMilestone.title}, {t("quick.inDays", { count: nextMilestone.daysUntil })}
          </span>
        {/if}
      </span>
      {#if size === "wide"}
        <span class="lunar-hours">
          <span class="muted">{t("quick.goodHours")}</span>
          <span>{almanac.hoangDaoHours.map((hour) => hour.chi).join(", ")}</span>
        </span>
      {/if}
    </button>
  {/if}
{:else if type === "deepseek"}
  <div class="rate" data-peak={isPeak ? "" : undefined}>
    <svg class="rate-dial" viewBox="0 0 120 120" aria-hidden="true">
      <circle class="rate-track" cx="60" cy="60" r="46" />
      {#each dial.arcs as arc (arc)}
        <path class="rate-arc" d={arc} />
      {/each}
      <line class="rate-hand" x1="60" y1="60" x2={dial.hand[0]} y2={dial.hand[1]} />
      <circle class="rate-hub" cx="60" cy="60" r="5" />
    </svg>
    <div class="rate-text">
      <p class="rate-status">{isPeak ? t("quick.peak") : t("quick.offpeak")}</p>
      <p>{isPeak ? t("quick.endsIn", { remaining }) : t("quick.startsIn", { remaining })}</p>
      {#if size !== "small"}
        <p class="muted">
          {peakWindows ? t("quick.todayWindows", { windows: peakWindows }) : t("quick.noPeakToday")}
        </p>
        {#if !snapshot.scheduleVerified}
          <p class="warn">{t("quick.unverified")}</p>
        {/if}
      {/if}
    </div>
  </div>
  {#if size === "large"}
    <p class="muted rate-reason">{reason} {t("quick.beijingNow", { time: snapshot.beijing.timeStr })}</p>
    <table class="rate-prices">
      <thead>
        <tr>
          <th scope="col">{t("quick.perMillion")}</th>
          {#each prices as price (price.model)}<th scope="col">{price.label}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each ["cacheHit", "cacheMiss", "output"] as const as row (row)}
          <tr>
            <th scope="row">{t(`quick.${row}`)}</th>
            {#each prices as price (price.model)}<td>{formatUsdPerMillion(price[row])}</td>{/each}
          </tr>
        {/each}
      </tbody>
    </table>
    <a class="text-link" href={DEEPSEEK_PRICING_URL} target="_blank" rel="noreferrer">
      {t("quick.pricingLink")}
    </a>
  {/if}
{:else if type === "upcoming"}
  {#if !upcomingReady}
    {@render message(t("quick.comingUpLoading"))}
  {:else if events.length === 0}
    {@render message(t("quick.comingUpEmpty"))}
  {:else}
    <ul class="rows">
      {#each events as event (event.occurrenceKey)}
        <li>
          <button type="button" class="row" onclick={() => onOpenOccurrence(event)}>
            {#if event.source === "birthday"}
              <span class="row-mark" aria-hidden="true">🎂</span>
            {:else}
              <span class="row-mark row-dot" style:--event-hue={eventHue(event)} aria-hidden="true"></span>
            {/if}
            <span class="row-title">{event.title}</span>
            <span class="row-meta">{eventWhen(event)}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
{:else if type === "capture"}
  <form
    class="capture"
    onsubmit={(event) => {
      event.preventDefault()
      onCapture()
    }}
  >
    <textarea
      value={draft}
      placeholder={t("quick.capturePlaceholder")}
      aria-label={t("quick.widget.capture")}
      oninput={(event) => onDraft(event.currentTarget.value)}
      onkeydown={(event) => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault()
          onCapture()
        }
      }}
    ></textarea>
    <div class="capture-foot">
      <span class={["muted", { warn: captureState === "failed" }]} role="status">
        {#if captureState === "saved"}
          {t("quick.captureSaved")}
        {:else if captureState === "failed"}
          {t("quick.captureFailed")}
        {/if}
      </span>
      <button
        type="submit"
        class="capture-save"
        disabled={!draft.trim() || captureState === "saving"}
        title="Ctrl+Enter"
      >
        {t("quick.captureSave")}
      </button>
    </div>
  </form>
{:else if type === "tasks"}
  {@render listState(tasks, t("quick.tasksEmpty"))}
  <ul class="rows">
    {#each taskRows as task (task.id)}
      <li>
        <button type="button" class="row" onclick={() => onOpenNote(task.id)}>
          <span class="row-mark row-box" aria-hidden="true"></span>
          <span class="row-title">{task.title}</span>
          <span class={["row-meta", { warn: task.overdue }]}>
            {task.progress}
            {task.due ? (task.overdue ? shortDate(task.due) : dayLabel(task.due)) : ""}
          </span>
        </button>
      </li>
    {/each}
  </ul>
{:else if type === "goals"}
  {#if activeGoals.length === 0}
    {@render message(goalsReady ? t("quick.goalsEmpty") : t("quick.loading"))}
  {:else}
    <ul class="rows">
      {#each activeGoals as goal (goal.id)}
        {@const percent = computeGoalProgressPercent(goal)}
        <li>
          <button type="button" class="row row--goal" onclick={() => onOpenView("goals")}>
            <span class="row-title">{goal.title}</span>
            <span class={["row-meta", { warn: goal.status === "at_risk" }]}>{percent}%</span>
            <span class="meter" aria-hidden="true">
              <span style:transform="scaleX({percent / 100})"></span>
            </span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
{:else if type === "pinned"}
  {@render listState(pinned, t("quick.pinnedEmpty"))}
  <ul class="rows">
    {#each pinned.memos as memo (memo.id)}
      <li>
        <button type="button" class="row row--plain" onclick={() => onOpenNote(memo.id)}>
          <span class="row-title">{noteTitle(memo)}</span>
          {#if memo.space}<span class="row-meta">{memo.space}</span>{/if}
        </button>
      </li>
    {/each}
  </ul>
{:else if type === "stats"}
  <div class="stats">
    <button type="button" onclick={() => onOpenView("timeline")}>
      <strong>{stats.total}</strong><span>{t("quick.notesTotal")}</span>
    </button>
    <button type="button" onclick={onOpenPinned}>
      <strong>{stats.pinnedCount}</strong><span>{t("quick.pinned")}</span>
    </button>
    <button type="button" onclick={() => onOpenView("tasks")}>
      <strong>{stats.tasksCount}</strong><span>{t("quick.tasks")}</span>
    </button>
    <button type="button" onclick={() => onOpenView("trash")}>
      <strong>{stats.trashCount ?? 0}</strong><span>{t("quick.trash")}</span>
    </button>
  </div>
{:else if type === "spaces"}
  {#if openSpaces.length === 0}
    {@render message(t("quick.spacesEmpty"))}
  {:else}
    <ul class="rows">
      {#each openSpaces as space (space.name)}
        <li>
          <button type="button" class="row row--plain" onclick={() => onOpenSpace(space.name)}>
            <span class="row-title">{space.name}</span>
            <span class="row-meta">{space.count}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
{:else if type === "today"}
  <div class="today">
    <section class="today-part" data-part="habits">
      <h4>
        {t("life.quick.todayHabits")}
        {#if life.habits.items.length > 0}
          <span class="muted">{habitsDone}/{life.habits.items.length}</span>
        {/if}
      </h4>
      {#if life.habits.status === "error"}
        <p class="empty">
          {t("quick.loadFailed")}
          <button type="button" class="text-link" onclick={onRetryLife}>{t("quick.retry")}</button>
        </p>
      {:else if !life.habits.enabled}
        {@render message(t("life.quick.habitsOff"))}
      {:else if life.habits.items.length === 0}
        {#if life.habits.status === "ready"}
          <p class="empty">
            {t("life.quick.habitsEmpty")}
            <button type="button" class="text-link" onclick={() => onOpenModule("habits")}>
              {t("life.quick.openHabits")}
            </button>
          </p>
        {:else}
          {@render message(t("quick.loading"))}
        {/if}
      {:else}
        <ul class="rows">
          {#each todayHabits as habit (habit.id)}
            <li>
              <button
                type="button"
                class="row habit-row"
                data-habit={habit.id}
                data-done={habit.done ? "" : undefined}
                style:--habit-hue={habitHue(habit)}
                aria-pressed={habit.done}
                aria-label={habitAria(habit)}
                onclick={() => onCheckHabit(habit, nextCheckinCount(habit.count, habit.target))}
              >
                <span class="habit-check" aria-hidden="true">
                  {#if habit.done}
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                  {:else if habit.count > 0}
                    {habit.count}
                  {/if}
                </span>
                <span class="row-title">{habit.name}</span>
                <span class="row-meta">
                  {#if habit.target > 1 && !habit.done}
                    {habit.count}/{habit.target}
                  {:else if habit.streak.current > 0}
                    {streakLabel(habit)}
                  {/if}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="today-part" data-part="tasks">
      <h4>
        {t("life.quick.todayTasks")}
        {#if taskRows.length > 0}<span class="muted">{taskRows.length}</span>{/if}
      </h4>
      {#if life.dueTasks.status === "error"}
        <p class="empty">
          {t("quick.loadFailed")}
          <button type="button" class="text-link" onclick={onRetryLife}>{t("quick.retry")}</button>
        </p>
      {:else if taskRows.length === 0}
        {@render message(
          life.dueTasks.status === "ready" ? t("life.quick.tasksEmpty") : t("quick.loading"),
        )}
      {:else}
        <ul class="rows">
          {#each taskRows as task (task.id)}
            <li>
              <button type="button" class="row" onclick={() => onOpenNote(task.id)}>
                <span class="row-mark row-box" aria-hidden="true"></span>
                <span class="row-title">{task.title}</span>
                <span class={["row-meta", { warn: task.overdue }]}>
                  {task.overdue && task.due ? shortDate(task.due) : task.progress}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="today-part" data-part="event">
      <h4>{t("life.quick.todayNext")}</h4>
      {#if !upcomingReady}
        {@render message(t("quick.comingUpLoading"))}
      {:else if events.length === 0}
        {@render message(t("life.quick.eventEmpty"))}
      {:else}
        {@const event = events[0]}
        <ul class="rows">
          <li>
            <button type="button" class="row" onclick={() => onOpenOccurrence(event)}>
              <span class="row-mark row-dot" style:--event-hue={eventHue(event)} aria-hidden="true"></span>
              <span class="row-title">{event.title}</span>
              <span class="row-meta">{eventWhen(event)}</span>
            </button>
          </li>
        </ul>
      {/if}
    </section>
  </div>
{:else if type === "habits"}
  {#if life.habits.status === "error"}
    <p class="empty">
      {t("quick.loadFailed")}
      <button type="button" class="text-link" onclick={onRetryLife}>{t("quick.retry")}</button>
    </p>
  {:else if !life.habits.enabled}
    {@render message(t("life.quick.habitsOff"))}
  {:else if streakRows.length === 0}
    {#if life.habits.status === "ready"}
      <p class="empty">
        {t("life.quick.habitsEmpty")}
        <button type="button" class="text-link" onclick={() => onOpenModule("habits")}>
          {t("life.quick.openHabits")}
        </button>
      </p>
    {:else}
      {@render message(t("quick.loading"))}
    {/if}
  {:else}
    <p class="muted streak-summary">
      {t("life.habits.todaySummary", { done: habitsDone, total: life.habits.items.length })}
    </p>
    <ul class="rows">
      {#each streakRows as habit (habit.id)}
        <li>
          <button
            type="button"
            class="row streak-row"
            data-streak-habit={habit.id}
            style:--habit-hue={habitHue(habit)}
            onclick={() => onOpenModule("habits", { habit: habit.id })}
          >
            <span class="streak-icon" data-done={habit.done ? "" : undefined} aria-hidden="true">
              <HabitIcon icon={habit.icon} size={13} />
            </span>
            <span class="row-title">{habit.name}</span>
            <span class="row-meta">
              {#if habit.streak.current > 0}
                {streakLabel(habit)}
              {:else if habit.cadence === "weekly"}
                {t("life.habits.weekCount", { done: habit.weekDone, target: habit.weekTarget })}
              {:else if habit.target > 1}
                {habit.count}/{habit.target}
              {/if}
            </span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
{:else if type === "renewals"}
  {#if life.renewals.status === "error"}
    <p class="empty">
      {t("quick.loadFailed")}
      <button type="button" class="text-link" onclick={onRetryLife}>{t("quick.retry")}</button>
    </p>
  {:else if renewalRows.length === 0}
    {@render message(
      life.renewals.status === "ready" ? t("life.quick.renewalsEmpty") : t("quick.loading"),
    )}
  {:else}
    <ul class="rows">
      {#each renewalRows as renewal (`${renewal.item.memoId}:${renewal.propertyKey}`)}
        <li>
          <button
            type="button"
            class="row row--plain"
            data-renewal={renewal.item.memoId}
            onclick={() => onOpenNote(renewal.item.memoId)}
          >
            <span class="row-title">{renewal.item.title || t("life.money.untitled")}</span>
            <span class={["row-meta", "renewal-days", { soon: renewal.days <= 7 }]}>
              {daysLabel(renewal.days)}
            </span>
          </button>
        </li>
      {/each}
      <li class="rows-more">
        <button type="button" class="text-link" onclick={() => onOpenModule("money")}>
          {t("life.quick.allRenewals")}
        </button>
      </li>
    </ul>
  {/if}
{/if}

<style>
  p {
    margin: 0;
  }

  .muted,
  .empty {
    color: var(--color-secondary);
  }

  .empty {
    font-size: 0.84rem;
  }

  .warn {
    color: var(--color-tertiary);
  }

  .text-link {
    align-self: flex-start;
    padding: 0;
    border: 0;
    background: none;
    color: var(--color-tertiary);
    font: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
  }

  button:focus-visible,
  a:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 1px;
  }

  /* Clock. The card is the size container, so the face follows the widget. */
  .clock {
    flex: 1;
    min-height: 0;
    display: flex;
    align-items: center;
    gap: 0.9rem;
  }
  .clock :global(.analog-clock) {
    flex-shrink: 0;
    width: min(46cqw, 62cqh);
    height: min(46cqw, 62cqh);
  }
  .clock-text {
    min-width: 0;
    font-size: 0.8rem;
    line-height: 1.4;
  }
  .clock-time {
    font-size: clamp(1.4rem, 11cqh, 3rem);
    font-weight: 650;
    line-height: 1.15;
    letter-spacing: -0.03em;
    font-variant-numeric: tabular-nums;
  }

  /* Lunar date */
  .lunar {
    flex: 1;
    min-height: 0;
    display: flex;
    align-items: center;
    gap: 0.85rem;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: inherit;
    font: inherit;
    font-size: 0.8rem;
    text-align: left;
    white-space: normal;
    cursor: pointer;
  }
  .lunar-day {
    font-size: clamp(2.6rem, 40cqh, 4.4rem);
    font-weight: 650;
    line-height: 1;
    letter-spacing: -0.05em;
    color: var(--color-tertiary);
    font-variant-numeric: tabular-nums;
  }
  .lunar-text,
  .lunar-hours {
    display: grid;
    gap: 0.12rem;
    min-width: 0;
    line-height: 1.35;
  }
  .lunar-text strong {
    font-size: 0.95rem;
    font-weight: 600;
  }
  .lunar-holiday {
    color: var(--color-tertiary);
    font-weight: 600;
  }
  .lunar-hours {
    flex: 1;
    margin-left: 0.6rem;
  }

  /* DeepSeek rate */
  .rate {
    flex: 1;
    min-height: 0;
    display: flex;
    align-items: center;
    gap: 0.9rem;
    font-size: 0.82rem;
    line-height: 1.4;
    --rate-color: var(--color-accent-teal);
  }
  .rate[data-peak] {
    --rate-color: var(--color-tertiary);
  }
  .rate-dial {
    flex-shrink: 0;
    width: min(38cqw, 60cqh, 128px);
    height: min(38cqw, 60cqh, 128px);
  }
  .rate-track,
  .rate-arc {
    fill: none;
    stroke-width: 11;
    stroke: var(--color-surface-active);
  }
  .rate-arc {
    stroke: var(--color-tertiary);
  }
  .rate-hand {
    stroke: var(--color-primary);
    stroke-width: 2.6;
    stroke-linecap: round;
  }
  .rate-hub {
    fill: var(--rate-color);
  }
  .rate-text {
    min-width: 0;
  }
  .rate-status {
    color: var(--rate-color);
    font-size: 1.3rem;
    font-weight: 650;
    letter-spacing: -0.02em;
    line-height: 1.2;
  }
  .rate-reason {
    font-size: 0.78rem;
  }
  .rate-prices {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.78rem;
    font-variant-numeric: tabular-nums;
  }
  .rate-prices th,
  .rate-prices td {
    padding: 0.22rem 0;
    font-weight: 500;
    text-align: right;
  }
  .rate-prices th:first-child {
    color: var(--color-secondary);
    text-align: left;
  }
  .rate-prices tbody tr {
    border-top: 1px solid var(--color-border);
  }

  /* Lists: upcoming, tasks, goals, pinned, spaces */
  .rows {
    list-style: none;
    margin: 0 -0.4rem;
    padding: 0;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
  }
  .rows:empty {
    display: none;
  }
  .row {
    display: grid;
    grid-template-columns: 0.95rem minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    min-height: 32px;
    padding: 0.25rem 0.4rem;
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: inherit;
    font: inherit;
    font-size: 0.85rem;
    text-align: left;
    cursor: pointer;
  }
  .row--plain,
  .row--goal {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .row:focus-visible {
    outline-offset: -2px;
  }
  .row-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .row-meta {
    font-size: 0.76rem;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .row-meta:not(.warn) {
    color: var(--color-secondary);
  }
  .row-mark {
    justify-self: center;
    font-size: 0.8rem;
  }
  .row-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: oklch(0.58 0.14 var(--event-hue));
  }
  .row-box {
    width: 13px;
    height: 13px;
    border: 1.5px solid var(--color-border-strong);
    border-radius: 4px;
  }
  .meter {
    grid-column: 1 / -1;
    height: 5px;
    overflow: hidden;
    border-radius: 99px;
    background: var(--color-surface-active);
  }
  .meter > span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--color-accent-teal);
    transform-origin: left;
  }

  /* Today: three short lists under small headings; the body scrolls when it is full. */
  .today {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    margin-right: -0.4rem;
    padding-right: 0.4rem;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
  }
  .today-part {
    display: grid;
    gap: 0.15rem;
    min-width: 0;
  }
  .today-part h4 {
    display: flex;
    align-items: baseline;
    gap: 0.35rem;
    margin: 0;
    color: var(--color-secondary);
    font-size: 0.72rem;
    font-weight: 650;
    letter-spacing: 0.02em;
  }
  .today-part h4 .muted {
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  .today .rows {
    overflow: visible;
  }

  /* Habit colours follow the calendar palette; lighter in dark mode. */
  .habit-row,
  .streak-row {
    --habit-mark: oklch(0.6 0.15 var(--habit-hue));
    --habit-ink: #fff;
    grid-template-columns: 1.35rem minmax(0, 1fr) auto;
  }
  .habit-check {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1.5px var(--habit-mark);
    color: var(--color-primary);
    font-size: 0.66rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    transition:
      background-color 160ms ease,
      transform 160ms var(--ease-out);
  }
  .habit-row[data-done] .habit-check {
    background: var(--habit-mark);
    box-shadow: none;
    color: var(--habit-ink);
  }
  .habit-row[data-done] .row-title {
    color: var(--color-secondary);
  }
  .habit-row:active .habit-check {
    transform: scale(0.88);
  }
  .streak-icon {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 6px;
    background: color-mix(in oklab, var(--habit-mark) 15%, var(--color-surface));
    color: var(--habit-mark);
  }
  .streak-icon[data-done] {
    background: var(--habit-mark);
    color: var(--habit-ink);
  }
  .streak-summary {
    font-size: 0.78rem;
  }
  .rows-more {
    padding: 0.2rem 0.4rem 0;
  }
  .renewal-days.soon {
    color: var(--color-tertiary);
    font-weight: 600;
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme="light"])) .habit-row,
    :global(:root:not([data-theme="light"])) .streak-row {
      --habit-mark: oklch(0.72 0.14 var(--habit-hue));
      --habit-ink: #161513;
    }
  }
  :global(:root[data-theme="dark"]) .habit-row,
  :global(:root[data-theme="dark"]) .streak-row {
    --habit-mark: oklch(0.72 0.14 var(--habit-hue));
    --habit-ink: #161513;
  }

  /* Quick note */
  .capture {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }
  .capture textarea {
    flex: 1;
    min-height: 0;
    width: 100%;
    padding: 0.5rem 0.6rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-subtle);
    color: inherit;
    font: inherit;
    font-size: 0.88rem;
    line-height: 1.45;
    resize: none;
  }
  .capture textarea:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: -1px;
  }
  .capture-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    font-size: 0.76rem;
  }
  .capture-save {
    flex-shrink: 0;
    margin-left: auto;
    padding: 0.36rem 0.75rem;
    border: 0;
    border-radius: var(--radius-md);
    background: var(--color-tertiary);
    color: #fff;
    font: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
    transition: transform 140ms var(--ease-out);
  }
  .capture-save:active:not(:disabled) {
    transform: scale(0.97);
  }
  .capture-save:disabled {
    background: var(--color-surface-active);
    color: var(--color-secondary);
    cursor: default;
  }

  /* Note counts: 2×2 when small, one row when wide */
  .stats {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.1rem;
    margin: 0 -0.4rem;
  }
  .stats button {
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 0.1rem 0.4rem;
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .stats strong {
    font-size: 1.3rem;
    font-weight: 650;
    line-height: 1.15;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }
  .stats span {
    overflow: hidden;
    color: var(--color-secondary);
    font-size: 0.76rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @container quick-card (min-width: 300px) {
    .stats {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
    .stats strong {
      font-size: 1.9rem;
    }
  }

  /* Phone-sized small widgets: stack, and drop what does not fit. */
  @container quick-card (max-width: 210px) {
    .clock,
    .rate {
      flex-direction: column;
      align-items: flex-start;
      justify-content: center;
      gap: 0.35rem;
    }
    .clock :global(.analog-clock),
    .rate-dial {
      width: 38cqh;
      height: 38cqh;
    }
    .clock-text .muted + .muted,
    .lunar-next {
      display: none;
    }
    .clock-time {
      font-size: 1.15rem;
    }
    .lunar {
      gap: 0.6rem;
    }
    .rate-status {
      font-size: 1.05rem;
    }
    .rate-text {
      font-size: 0.74rem;
    }
    .rows .row-meta {
      display: none;
    }
    .rows .row {
      grid-template-columns: 0.95rem minmax(0, 1fr);
    }
    .rows .row--plain,
    .rows .row--goal {
      grid-template-columns: minmax(0, 1fr);
    }
    .rows .habit-row,
    .rows .streak-row {
      grid-template-columns: 1.35rem minmax(0, 1fr);
    }
  }

  @media (hover: hover) and (pointer: fine) {
    .row:hover,
    .stats button:hover {
      background: var(--color-surface-hover);
    }
    .text-link:hover {
      text-decoration: underline;
    }
    .capture-save:hover:not(:disabled) {
      background: var(--color-tertiary-hover);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .habit-check {
      transition: none;
    }
  }

  @media (pointer: coarse) {
    .row {
      min-height: 40px;
    }
    .capture textarea {
      font-size: 16px;
    }
  }
</style>
