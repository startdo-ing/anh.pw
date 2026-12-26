<script lang="ts">
  import {
    SegmentedControl,
    SegmentedControlIndicator,
    SegmentedControlItem,
  } from "@ui-sdk/svelte/segmented-control"
  import {
    Slider,
    SliderControl,
    SliderIndicator,
    SliderThumb,
    SliderTrack,
  } from "@ui-sdk/svelte/slider"
  import { onMount } from "svelte"
  import {
    computeGoalProgressPercent,
    computeGoalStaleness,
    GOAL_KIND_META,
    GOAL_PILLAR_META,
    GOAL_PILLARS,
    GOAL_STATUS_META,
    GOAL_STATUSES,
    type GoalCheckinDto,
    type GoalHorizon,
    type GoalPillar,
    type GoalStatus,
    type GoalSummaryDto,
  } from "../lib/goals/goalHelpers"
  import {
    type JournalHorizon,
    periodKeyForDate,
    stepPeriodKey,
  } from "../lib/journal/periods"
  import type { GoalDetailDto } from "../lib/models/goals"
  import type { NotesViewMode } from "../lib/notes/urlState"
  import { toast } from "../lib/toast"
  import { copyToClipboard } from "../lib/ui/overlay"
  import VirtualWindow from "./VirtualWindow.svelte"

  interface Props {
    goals: GoalSummaryDto[]
    todayDateStr: string
    isLoading: boolean
    selectedGoalId: string | null
    layoutMode?: NotesViewMode
    hasUpperModalOpen?: boolean
    onSelectGoal: (goalId: string | null) => void
    onCreateGoal: (defaults?: { horizon?: GoalHorizon; periodKey?: string; pillar?: GoalPillar }) => void
    onEditGoal: (goal: GoalSummaryDto) => void
    onGoalUpdated: (goal: GoalSummaryDto) => void
    onDeleteGoal: (goal: GoalSummaryDto) => Promise<void> | void
    onCreateLinkedTask: (goal: GoalSummaryDto) => void
    onOpenMemo: (memoId: string) => void
    onOpenReflection: (horizon: JournalHorizon, periodKey: string) => void
  }

  const {
    goals,
    todayDateStr,
    isLoading,
    selectedGoalId,
    layoutMode = "auto",
    hasUpperModalOpen = false,
    onSelectGoal,
    onCreateGoal,
    onEditGoal,
    onGoalUpdated,
    onDeleteGoal,
    onCreateLinkedTask,
    onOpenMemo,
    onOpenReflection,
  }: Props = $props()

  type ScopeMode = "active_now" | "quarter" | "year" | "all"
  type StatusFilter = "active" | "achieved" | "all"

  let scopeMode = $state<ScopeMode>("active_now")
  let focusedQuarter = $state<string | null>(null)
  let focusedYear = $state<string | null>(null)
  let pillarFilter = $state<"all" | GoalPillar>("all")
  let statusFilter = $state<StatusFilter>("active")

  // Inline card check-in state
  let inlineCheckinGoalId = $state<string | null>(null)
  let inlineValue = $state(0)
  let inlineStatus = $state<GoalStatus>("on_track")
  let inlineNote = $state("")
  let isSubmittingCheckin = $state(false)

  // Right-Side Goal Story Drawer state
  let drawerLoading = $state(false)
  let drawerDetail = $state.raw<GoalDetailDto | null>(null)
  let drawerCheckinValue = $state(0)
  let drawerCheckinStatus = $state<GoalStatus>("on_track")
  let drawerCheckinNote = $state("")
  let drawerSeq = 0

  const currentQuarterKey = $derived(periodKeyForDate("quarter", todayDateStr) ?? "2026-Q4")
  const currentYearKey = $derived(periodKeyForDate("year", todayDateStr) ?? todayDateStr.slice(0, 4))
  const currentWeekKey = $derived(periodKeyForDate("week", todayDateStr) ?? todayDateStr)

  const activeQuarterKey = $derived(focusedQuarter ?? currentQuarterKey)
  const activeYearKey = $derived(focusedYear ?? currentYearKey)

  const goalsById = $derived(new Map(goals.map((g) => [g.id, g])))

  const scopedGoals = $derived.by(() => {
    return goals.filter((g) => {
      if (scopeMode === "active_now") {
        const overlapsToday = g.startDateStr <= todayDateStr && g.endDateStr >= todayDateStr
        if (!overlapsToday && g.periodKey !== currentQuarterKey && g.periodKey !== currentYearKey) {
          return false
        }
      } else if (scopeMode === "quarter") {
        if (g.horizon !== "quarter" || g.periodKey !== activeQuarterKey) return false
      } else if (scopeMode === "year") {
        if (g.horizon !== "year" || g.periodKey !== activeYearKey) return false
      }

      if (pillarFilter !== "all" && g.pillar !== pillarFilter) return false

      if (statusFilter === "active") {
        if (g.status === "achieved" || g.status === "dropped") return false
      } else if (statusFilter === "achieved") {
        if (g.status !== "achieved") return false
      }
      return true
    })
  })

  const groupedByPillar = $derived.by(() => {
    const groups: Array<{ pillar: GoalPillar; items: GoalSummaryDto[] }> = []
    for (const pillar of GOAL_PILLARS) {
      const items = scopedGoals.filter((g) => g.pillar === pillar)
      if (items.length > 0) groups.push({ pillar, items })
    }
    return groups
  })

  const scorecard = $derived.by(() => {
    const active = scopedGoals.filter((g) => g.status === "on_track" || g.status === "at_risk")
    const achieved = scopedGoals.filter((g) => g.status === "achieved").length
    const stale = active.filter((g) => computeGoalStaleness(g, todayDateStr).isStale).length
    const avgProgress =
      scopedGoals.length > 0
        ? Math.round(
            scopedGoals.reduce((sum, g) => sum + computeGoalProgressPercent(g), 0) /
              scopedGoals.length,
          )
        : 0
    return {
      total: scopedGoals.length,
      active: active.length,
      achieved,
      stale,
      avgProgress,
    }
  })

  const selectedGoal = $derived(selectedGoalId ? (goalsById.get(selectedGoalId) ?? null) : null)

  async function loadGoalDetail(goalId: string) {
    const seq = ++drawerSeq
    drawerLoading = true
    try {
      const res = await fetch(`/api/notes/goals/${goalId}`)
      const data = (await res.json()) as { ok?: boolean } & Partial<GoalDetailDto>
      if (seq !== drawerSeq) return
      if (res.ok && data.ok && data.goal) {
        drawerDetail = {
          goal: data.goal,
          checkins: data.checkins ?? [],
          childGoals: data.childGoals ?? [],
          linkedMemos: data.linkedMemos ?? [],
          linkedReflections: data.linkedReflections ?? [],
        }
        drawerCheckinValue = data.goal.currentValue
        drawerCheckinStatus = data.goal.status
        drawerCheckinNote = ""
      }
    } catch {
      // Keep summary data
    } finally {
      if (seq === drawerSeq) {
        drawerLoading = false
      }
    }
  }

  export function syncSelectedGoal(goalId: string | null) {
    if (!goalId) {
      drawerSeq += 1
      drawerLoading = false
      return
    }
    if (drawerDetail?.goal.id !== goalId) {
      const summary = goalsById.get(goalId)
      if (summary) {
        drawerCheckinValue = summary.currentValue
        drawerCheckinStatus = summary.status
        drawerCheckinNote = ""
      }
      void loadGoalDetail(goalId)
    }
  }

  export function removeDeletedMemo(memoId: string) {
    if (!drawerDetail) return
    const nextLinked = drawerDetail.linkedMemos.filter((m) => m.id !== memoId)
    if (nextLinked.length !== drawerDetail.linkedMemos.length) {
      drawerDetail = { ...drawerDetail, linkedMemos: nextLinked }
    }
  }

  function openGoalDrawer(goal: GoalSummaryDto) {
    drawerCheckinValue = goal.currentValue
    drawerCheckinStatus = goal.status
    drawerCheckinNote = ""
    onSelectGoal(goal.id)
    void loadGoalDetail(goal.id)
  }

  function closeGoalDrawer() {
    onSelectGoal(null)
  }

  onMount(() => {
    if (selectedGoalId) {
      void loadGoalDetail(selectedGoalId)
    }
  })

  function openInlineCheckin(goal: GoalSummaryDto) {
    if (inlineCheckinGoalId === goal.id) {
      inlineCheckinGoalId = null
      return
    }
    inlineCheckinGoalId = goal.id
    inlineValue = goal.currentValue
    inlineStatus = goal.status
    inlineNote = ""
  }

  async function submitCheckin(
    goal: GoalSummaryDto,
    value: number,
    status: GoalStatus,
    note: string,
    fromDrawer = false,
  ) {
    if (isSubmittingCheckin) return
    isSubmittingCheckin = true
    try {
      const res = await fetch(`/api/notes/goals/${goal.id}/checkins`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodKey: currentWeekKey,
          currentValue: value,
          status,
          note,
        }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        goal?: GoalSummaryDto
        checkin?: GoalCheckinDto
        message?: string
        error?: string
      }
      if (!res.ok || !data.ok || !data.goal) {
        toast.error(data.message ?? data.error ?? "Failed to record check-in")
        return
      }
      onGoalUpdated(data.goal)
      if (fromDrawer && drawerDetail && drawerDetail.goal.id === data.goal.id && data.checkin) {
        drawerDetail = {
          ...drawerDetail,
          goal: data.goal,
          checkins: [data.checkin, ...drawerDetail.checkins],
        }
        drawerCheckinNote = ""
      } else {
        inlineCheckinGoalId = null
      }
      toast.success(`Checked in on "${data.goal.title}"`)
    } catch {
      toast.error("Network error while saving check-in")
    } finally {
      isSubmittingCheckin = false
    }
  }

  async function toggleMilestone(goal: GoalSummaryDto, milestoneId: string) {
    const previousGoal = goal
    const nextMilestones = goal.milestones.map((m) =>
      m.id === milestoneId ? { ...m, done: !m.done } : m,
    )
    const doneCount = nextMilestones.filter((m) => m.done).length
    const nextValue =
      goal.unit === "%" && nextMilestones.length > 0
        ? Math.round((doneCount / nextMilestones.length) * 100)
        : goal.currentValue
    const optimisticGoal: GoalSummaryDto = {
      ...goal,
      milestones: nextMilestones,
      currentValue: nextValue,
    }

    onGoalUpdated(optimisticGoal)
    if (drawerDetail && drawerDetail.goal.id === goal.id) {
      drawerDetail = { ...drawerDetail, goal: optimisticGoal }
    }

    try {
      const res = await fetch(`/api/notes/goals/${goal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ milestones: nextMilestones, currentValue: nextValue }),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        goal?: GoalSummaryDto
        message?: string
        error?: string
      } | null
      if (!res.ok || !data?.ok || !data.goal) {
        onGoalUpdated(previousGoal)
        if (drawerDetail && drawerDetail.goal.id === previousGoal.id) {
          drawerDetail = { ...drawerDetail, goal: previousGoal }
        }
        toast.error(data?.message ?? data?.error ?? "Failed to update milestone")
        return
      }
      onGoalUpdated(data.goal)
      if (drawerDetail && drawerDetail.goal.id === data.goal.id) {
        drawerDetail = { ...drawerDetail, goal: data.goal }
      }
    } catch {
      onGoalUpdated(previousGoal)
      if (drawerDetail && drawerDetail.goal.id === previousGoal.id) {
        drawerDetail = { ...drawerDetail, goal: previousGoal }
      }
      toast.error("Failed to update milestone")
    }
  }

  async function copyGoalToken(slugKey: string) {
    const ok = await copyToClipboard(`^${slugKey}`)
    if (ok) toast.success(`Copied ^${slugKey}`)
  }

  function stepFocusedQuarter(delta: number) {
    const next = stepPeriodKey("quarter", activeQuarterKey, delta)
    if (next) focusedQuarter = next
  }

  function stepFocusedYear(delta: number) {
    const next = stepPeriodKey("year", activeYearKey, delta)
    if (next) focusedYear = next
  }

  function handleWindowKeydown(e: KeyboardEvent) {
    if (e.key === "Escape" && selectedGoalId && !hasUpperModalOpen) {
      e.preventDefault()
      closeGoalDrawer()
    }
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#snippet checkinProgressSlider(
  value: number,
  targetValue: number,
  unit: string,
  status: GoalStatus,
  onValueChange: (next: number) => void,
)}
  {@const sliderMax = targetValue > 0 ? targetValue : 100}
  {@const sliderPct = sliderMax > 0 ? Math.min(100, Math.max(0, Math.round((value / sliderMax) * 100))) : 0}
  <Slider
    class="ic-slider"
    min={0}
    max={sliderMax}
    step={Number.isInteger(sliderMax) ? 1 : 0.1}
    {value}
    onValueChange={(next) => {
      if (typeof next === "number") onValueChange(next)
    }}
  >
    <div class="ic-slider-head">
      <span class="ic-slider-label">Progress</span>
      <span class="ic-unit">
        <strong>{value}</strong> / {targetValue} {unit} ({sliderPct}%)
      </span>
    </div>
    <SliderControl class="ic-slider-control">
      <SliderTrack class="ic-slider-track">
        <SliderIndicator class="ic-slider-indicator" data-status={status} />
        <SliderThumb class="ic-slider-thumb" data-status={status} aria-label="New progress value" />
      </SliderTrack>
    </SliderControl>
  </Slider>
{/snippet}

<section class="goals-shell" aria-label="Personal Goals Compass">
  <!-- Top Bar -->
  <header class="goals-topbar">
    <div class="goals-scope-bar" role="tablist" aria-label="Goal horizon scope">
      <button
        type="button"
        role="tab"
        class="g-scope-btn"
        class:active={scopeMode === "active_now"}
        aria-selected={scopeMode === "active_now"}
        onclick={() => (scopeMode = "active_now")}
      >
        Active Now
      </button>
      <button
        type="button"
        role="tab"
        class="g-scope-btn"
        class:active={scopeMode === "quarter"}
        aria-selected={scopeMode === "quarter"}
        onclick={() => (scopeMode = "quarter")}
      >
        Quarter
      </button>
      <button
        type="button"
        role="tab"
        class="g-scope-btn"
        class:active={scopeMode === "year"}
        aria-selected={scopeMode === "year"}
        onclick={() => (scopeMode = "year")}
      >
        Year
      </button>
      <button
        type="button"
        role="tab"
        class="g-scope-btn"
        class:active={scopeMode === "all"}
        aria-selected={scopeMode === "all"}
        onclick={() => (scopeMode = "all")}
      >
        All ({goals.length})
      </button>
    </div>

    {#if scopeMode === "quarter"}
      <div class="g-period-stepper">
        <button type="button" class="g-step-btn" onclick={() => stepFocusedQuarter(-1)}>‹</button>
        <span class="g-step-label">{activeQuarterKey}</span>
        <button type="button" class="g-step-btn" onclick={() => stepFocusedQuarter(1)}>›</button>
      </div>
    {:else if scopeMode === "year"}
      <div class="g-period-stepper">
        <button type="button" class="g-step-btn" onclick={() => stepFocusedYear(-1)}>‹</button>
        <span class="g-step-label">{activeYearKey}</span>
        <button type="button" class="g-step-btn" onclick={() => stepFocusedYear(1)}>›</button>
      </div>
    {/if}

    <div class="goals-top-right">
      <div class="g-status-switch" role="tablist" aria-label="Goal status filter">
        <button
          type="button"
          role="tab"
          class="g-status-tab"
          class:active={statusFilter === "active"}
          aria-selected={statusFilter === "active"}
          onclick={() => (statusFilter = "active")}
        >
          In Progress
        </button>
        <button
          type="button"
          role="tab"
          class="g-status-tab"
          class:active={statusFilter === "achieved"}
          aria-selected={statusFilter === "achieved"}
          onclick={() => (statusFilter = "achieved")}
        >
          🏆 Achieved
        </button>
        <button
          type="button"
          role="tab"
          class="g-status-tab"
          class:active={statusFilter === "all"}
          aria-selected={statusFilter === "all"}
          onclick={() => (statusFilter = "all")}
        >
          All
        </button>
      </div>

      <button
        type="button"
        class="g-primary-btn"
        onclick={() =>
          onCreateGoal({
            horizon: scopeMode === "year" ? "year" : "quarter",
            periodKey: scopeMode === "year" ? activeYearKey : activeQuarterKey,
            pillar: pillarFilter === "all" ? "craft" : pillarFilter,
          })}
      >
        + New Goal
      </button>
    </div>
  </header>

  <div class="goals-body">
  <!-- Pillar Filter Pills & Scorecard -->
  <div class="goals-subbar">
    <div class="pillar-pills" role="tablist" aria-label="Filter by life pillar">
      <button
        type="button"
        role="tab"
        class="pillar-pill"
        class:active={pillarFilter === "all"}
        aria-selected={pillarFilter === "all"}
        onclick={() => (pillarFilter = "all")}
      >
        All Pillars
      </button>
      {#each GOAL_PILLARS as p (p)}
        <button
          type="button"
          role="tab"
          class="pillar-pill"
          class:active={pillarFilter === p}
          aria-selected={pillarFilter === p}
          onclick={() => (pillarFilter = p)}
        >
          {GOAL_PILLAR_META[p].icon} {GOAL_PILLAR_META[p].label}
        </button>
      {/each}
    </div>

    <div class="goals-scorecard">
      <span><strong>{scorecard.total}</strong> shown</span>
      <span>·</span>
      <span><strong>{scorecard.avgProgress}%</strong> avg</span>
      {#if scorecard.achieved > 0}
        <span>·</span>
        <span>🏆 <strong>{scorecard.achieved}</strong> achieved</span>
      {/if}
      {#if scorecard.stale > 0}
        <span>·</span>
        <span class="stale-count">⏳ <strong>{scorecard.stale}</strong> need check-in</span>
      {/if}
    </div>
  </div>

  <!-- Goals List Grouped by Pillar -->
  {#if isLoading && goals.length === 0}
    <div class="goals-empty">Loading personal goals…</div>
  {:else if groupedByPillar.length === 0}
    <div class="goals-empty">
      <p>No goals in this view yet. Anchor your quarter or year with a clear outcome or weekly rhythm, then link notes and tasks using <code>^slug</code>.</p>
      <button
        type="button"
        class="g-primary-btn"
        onclick={() =>
          onCreateGoal({
            horizon: scopeMode === "year" ? "year" : "quarter",
            periodKey: scopeMode === "year" ? activeYearKey : activeQuarterKey,
          })}
      >
        + Set Your First Goal
      </button>
    </div>
  {:else}
    <div class="pillars-stack">
      {#each groupedByPillar as group (group.pillar)}
        <section class="pillar-group">
          <h2 class="pillar-heading">
            <span>{GOAL_PILLAR_META[group.pillar].icon}</span>
            <span>{GOAL_PILLAR_META[group.pillar].label}</span>
            <span class="pillar-count">({group.items.length})</span>
          </h2>

          <VirtualWindow
            items={group.items}
            getKey={(goal) => goal.id}
            layout="grid"
            columnCount={layoutMode === "single" ? 1 : layoutMode === "2-col" ? 2 : layoutMode === "3-col" ? 3 : 0}
            minColumnWidth={330}
            estimateSize={240}
            gap={14}
            class="goal-cards-grid"
          >
            {#snippet item(goal)}
              {@const pct = computeGoalProgressPercent(goal)}
              {@const staleness = computeGoalStaleness(goal, todayDateStr)}
              {@const parentGoal = goal.parentGoalId ? goalsById.get(goal.parentGoalId) : null}
              {@const latestCheckin = goal.recentCheckins[0] ?? null}
              <article class="goal-card" class:selected={selectedGoalId === goal.id}>
                <div class="goal-card-top">
                  <div class="goal-card-badges">
                    <span class="g-period-badge">{goal.periodKey}</span>
                    <span class="g-status-badge" data-status={goal.status}>
                      {GOAL_STATUS_META[goal.status].icon} {GOAL_STATUS_META[goal.status].label}
                    </span>
                    <button
                      type="button"
                      class="g-token-badge"
                      title="Copy ^{goal.slugKey} to link notes, tasks, or reflections"
                      onclick={() => void copyGoalToken(goal.slugKey)}
                    >
                      ^{goal.slugKey}
                    </button>
                    {#if staleness.isStale && staleness.label}
                      <span class="g-stale-badge">⏳ {staleness.label}</span>
                    {/if}
                  </div>
                  <div class="goal-card-pct">{pct}%</div>
                </div>

                <button type="button" class="goal-title-btn" onclick={() => openGoalDrawer(goal)}>
                  {goal.title}
                </button>

                {#if goal.why}
                  <p class="goal-why">“{goal.why}”</p>
                {/if}

                {#if parentGoal}
                  <div class="goal-parent-ref">
                    ↳ Part of <strong>{parentGoal.periodKey}: {parentGoal.title}</strong>
                  </div>
                {/if}

                <!-- Flat Progress Bar -->
                <div class="goal-progress-wrap">
                  <div class="goal-progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                    <div class="goal-progress-fill" data-status={goal.status} style:width={`${pct}%`}></div>
                  </div>
                  <div class="goal-progress-meta">
                    <span>
                      <strong>{goal.currentValue}</strong> / {goal.targetValue} {goal.unit}
                    </span>
                    {#if goal.kind === "rhythm" && goal.rhythmTarget}
                      <span class="goal-rhythm-pill">🔁 {goal.rhythmTarget}</span>
                    {:else}
                      <span class="goal-kind-muted">{GOAL_KIND_META[goal.kind].icon} {GOAL_KIND_META[goal.kind].label}</span>
                    {/if}
                  </div>
                </div>

                {#if goal.milestones.length > 0}
                  <ul class="goal-milestones-list">
                    {#each goal.milestones.slice(0, 4) as ms (ms.id)}
                      <li>
                        <label class="goal-ms-label" class:done={ms.done}>
                          <input
                            type="checkbox"
                            checked={ms.done}
                            onchange={() => void toggleMilestone(goal, ms.id)}
                          />
                          <span>{ms.title}</span>
                        </label>
                      </li>
                    {/each}
                    {#if goal.milestones.length > 4}
                      <li class="goal-ms-more">+{goal.milestones.length - 4} more in Story</li>
                    {/if}
                  </ul>
                {/if}

                {#if latestCheckin}
                  <div class="goal-last-checkin">
                    <strong>{latestCheckin.periodKey}:</strong>
                    {latestCheckin.note || `Updated to ${latestCheckin.valueSnapshot} ${goal.unit}`}
                  </div>
                {/if}

                {#if inlineCheckinGoalId === goal.id}
                  <div class="inline-checkin-box">
                    {@render checkinProgressSlider(
                      inlineValue,
                      goal.targetValue,
                      goal.unit,
                      inlineStatus,
                      (next) => {
                        inlineValue = next
                      },
                    )}
                    <SegmentedControl
                      class="ic-seg-control"
                      aria-label="Goal status"
                      value={inlineStatus}
                      onValueChange={(next) => {
                        if (next) inlineStatus = next as GoalStatus
                      }}
                    >
                      <SegmentedControlIndicator class="ic-seg-indicator" />
                      {#each GOAL_STATUSES as st (st)}
                        <SegmentedControlItem class="ic-seg-item" value={st}>
                          {GOAL_STATUS_META[st].label}
                        </SegmentedControlItem>
                      {/each}
                    </SegmentedControl>
                    <input
                      type="text"
                      class="ic-note"
                      bind:value={inlineNote}
                      placeholder="1-line check-in note (what moved forward or blocked you?)"
                    />
                    <div class="ic-actions">
                      <button
                        type="button"
                        class="g-sec-btn"
                        onclick={() => (inlineCheckinGoalId = null)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        class="g-primary-btn sm"
                        disabled={isSubmittingCheckin}
                        onclick={() => void submitCheckin(goal, inlineValue, inlineStatus, inlineNote)}
                      >
                        {isSubmittingCheckin ? "Saving…" : "Save Check-in"}
                      </button>
                    </div>
                  </div>
                {/if}

                <div class="goal-card-footer">
                  <button
                    type="button"
                    class="g-card-action accent"
                    onclick={() => openInlineCheckin(goal)}
                  >
                    + Check-in
                  </button>
                  <button
                    type="button"
                    class="g-card-action"
                    onclick={() => onCreateLinkedTask(goal)}
                  >
                    + Task
                  </button>
                  <button type="button" class="g-card-action" onclick={() => onEditGoal(goal)}>
                    Edit
                  </button>
                  <button type="button" class="g-card-action" onclick={() => openGoalDrawer(goal)}>
                    Story ↗
                  </button>
                </div>
              </article>
            {/snippet}
          </VirtualWindow>
        </section>
      {/each}
    </div>
  {/if}
  </div>
</section>

<!-- Right-Side Goal Story & Backlinks Drawer -->
{#if selectedGoal}
  {@const activeDetail = drawerDetail?.goal.id === selectedGoal.id ? drawerDetail : null}
  {@const displayGoal = activeDetail?.goal ?? selectedGoal}
  {@const pct = computeGoalProgressPercent(displayGoal)}
  <div
    class="gdrawer-backdrop"
    role="presentation"
    inert={hasUpperModalOpen}
    onclick={(e) => {
      if (e.target === e.currentTarget) closeGoalDrawer()
    }}
  >
    <aside class="gdrawer" role="dialog" aria-modal="true" aria-label="{displayGoal.title} details">
      <header class="gdrawer-header">
        <div class="gdrawer-head-main">
          <div class="goal-card-badges">
            <span class="g-period-badge">{displayGoal.periodKey}</span>
            <span class="g-status-badge" data-status={displayGoal.status}>
              {GOAL_STATUS_META[displayGoal.status].icon} {GOAL_STATUS_META[displayGoal.status].label}
            </span>
            <button
              type="button"
              class="g-token-badge"
              onclick={() => void copyGoalToken(displayGoal.slugKey)}
            >
              ^{displayGoal.slugKey}
            </button>
          </div>
          <h2 class="gdrawer-title">{displayGoal.title}</h2>
          {#if displayGoal.why}
            <p class="gdrawer-why">“{displayGoal.why}”</p>
          {/if}
        </div>
        <button type="button" class="gdrawer-close" aria-label="Close goal drawer" onclick={closeGoalDrawer}>
          ✕
        </button>
      </header>

      <div class="gdrawer-actions">
        <button type="button" class="g-sec-btn" onclick={() => onCreateLinkedTask(displayGoal)}>
          ☑️ + Linked Task
        </button>
        <button type="button" class="g-sec-btn" onclick={() => onEditGoal(displayGoal)}>
          Edit
        </button>
        <button
          type="button"
          class="gdrawer-delete"
          onclick={() => void onDeleteGoal(displayGoal)}
        >
          Delete
        </button>
      </div>

      <div class="gdrawer-body">
        <!-- Progress + Quick Check-in -->
        <section class="gdrawer-section">
          <div class="goal-progress-wrap">
            <div class="goal-progress-track">
              <div class="goal-progress-fill" data-status={displayGoal.status} style:width={`${pct}%`}></div>
            </div>
            <div class="goal-progress-meta">
              <span><strong>{displayGoal.currentValue}</strong> / {displayGoal.targetValue} {displayGoal.unit} ({pct}%)</span>
              {#if displayGoal.rhythmTarget}
                <span class="goal-rhythm-pill">🔁 {displayGoal.rhythmTarget}</span>
              {/if}
            </div>
          </div>

          <div class="inline-checkin-box">
            <div class="gdrawer-subhead">Log Progress Check-in ({currentWeekKey})</div>
            {@render checkinProgressSlider(
              drawerCheckinValue,
              displayGoal.targetValue,
              displayGoal.unit,
              drawerCheckinStatus,
              (next) => {
                drawerCheckinValue = next
              },
            )}
            <SegmentedControl
              class="ic-seg-control"
              aria-label="Goal status"
              value={drawerCheckinStatus}
              onValueChange={(next) => {
                if (next) drawerCheckinStatus = next as GoalStatus
              }}
            >
              <SegmentedControlIndicator class="ic-seg-indicator" />
              {#each GOAL_STATUSES as st (st)}
                <SegmentedControlItem class="ic-seg-item" value={st}>
                  {GOAL_STATUS_META[st].label}
                </SegmentedControlItem>
              {/each}
            </SegmentedControl>
            <input
              type="text"
              class="ic-note"
              bind:value={drawerCheckinNote}
              placeholder="What progressed, what did you learn?"
            />
            <div class="ic-actions">
              <button
                type="button"
                class="g-primary-btn sm"
                disabled={isSubmittingCheckin}
                onclick={() =>
                  void submitCheckin(
                    displayGoal,
                    drawerCheckinValue,
                    drawerCheckinStatus,
                    drawerCheckinNote,
                    true,
                  )}
              >
                {isSubmittingCheckin ? "Saving…" : "Record Check-in"}
              </button>
            </div>
          </div>
        </section>

        {#if displayGoal.milestones.length > 0}
          <section class="gdrawer-section">
            <h3 class="gdrawer-subhead">Milestones</h3>
            <ul class="goal-milestones-list">
              {#each displayGoal.milestones as ms (ms.id)}
                <li>
                  <label class="goal-ms-label" class:done={ms.done}>
                    <input
                      type="checkbox"
                      checked={ms.done}
                      onchange={() => void toggleMilestone(displayGoal, ms.id)}
                    />
                    <span>{ms.title}</span>
                  </label>
                </li>
              {/each}
            </ul>
          </section>
        {/if}

        {#if displayGoal.notes}
          <section class="gdrawer-section">
            <h3 class="gdrawer-subhead">Notes & Strategy</h3>
            <p class="gdrawer-notes">{displayGoal.notes}</p>
          </section>
        {/if}

        <!-- Goal Story Timeline -->
        <section class="gdrawer-section">
          <h3 class="gdrawer-subhead">
            Goal Story ({activeDetail?.checkins.length ?? displayGoal.recentCheckins.length})
          </h3>
          {#if drawerLoading && !activeDetail}
            <p class="gdrawer-muted">Loading check-in history…</p>
          {:else if (activeDetail?.checkins ?? displayGoal.recentCheckins).length === 0}
            <p class="gdrawer-muted">No check-ins recorded yet. Check in weekly to build your goal story.</p>
          {:else}
            <div class="story-list">
              {#each activeDetail?.checkins ?? displayGoal.recentCheckins as ci (ci.id)}
                <div class="story-row">
                  <div class="story-top">
                    <strong>{ci.periodKey}</strong>
                    <span class="g-status-badge" data-status={ci.status}>
                      {GOAL_STATUS_META[ci.status].label}
                    </span>
                    <span class="story-val">{ci.valueSnapshot} {displayGoal.unit}</span>
                  </div>
                  {#if ci.note}
                    <div class="story-note">{ci.note}</div>
                  {/if}
                </div>
              {/each}
            </div>
          {/if}
        </section>

        <!-- Linked Reflections -->
        {#if activeDetail && activeDetail.linkedReflections.length > 0}
          <section class="gdrawer-section">
            <h3 class="gdrawer-subhead">📔 Linked Reflections ({activeDetail.linkedReflections.length})</h3>
            <div class="backlink-list">
              {#each activeDetail.linkedReflections as ref (ref.id)}
                <button
                  type="button"
                  class="backlink-row"
                  onclick={() => {
                    closeGoalDrawer()
                    onOpenReflection(ref.horizon, ref.periodKey)
                  }}
                >
                  <strong>{ref.periodKey}</strong>
                  <span>{ref.headline || "Open reflection"}</span>
                </button>
              {/each}
            </div>
          </section>
        {/if}

        <!-- Linked Notes & Tasks -->
        <section class="gdrawer-section">
          <h3 class="gdrawer-subhead">
            📝 Linked Tasks & Notes ({activeDetail?.linkedMemos.length ?? 0})
          </h3>
          {#if !activeDetail || activeDetail.linkedMemos.length === 0}
            <p class="gdrawer-muted">
              Tag any note or task with <code>^{displayGoal.slugKey}</code> to link it here automatically.
            </p>
          {:else}
            <div class="backlink-list">
              {#each activeDetail.linkedMemos as memo (memo.id)}
                <button type="button" class="backlink-row" onclick={() => onOpenMemo(memo.id)}>
                  <strong>{new Date(memo.createdAt).toLocaleDateString("en-CA")}</strong>
                  <span>{memo.preview}</span>
                </button>
              {/each}
            </div>
          {/if}
        </section>
      </div>
    </aside>
  </div>
{/if}

<style>
  .goals-shell {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0;
    width: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .goals-body {
    flex: 1;
    min-height: 0;
    width: 100%;
    max-width: 1280px;
    margin: 0 auto;
    padding: 0.9rem 1.25rem 3rem;
    box-sizing: border-box;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .goals-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.7rem;
    flex-wrap: wrap;
    flex-shrink: 0;
    padding: 0.65rem 1rem;
    border: none;
    border-bottom: 1px solid var(--color-border);
    border-radius: 0;
    background: var(--color-surface);
  }

  :global(html[data-theme="dark"]) .goals-topbar,
  :global(html.dark) .goals-topbar {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.09);
  }

  .goals-scope-bar,
  .g-status-switch {
    display: inline-flex;
    padding: 0.2rem;
    border-radius: 6px;
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
  }

  :global(html[data-theme="dark"]) .goals-scope-bar,
  :global(html[data-theme="dark"]) .g-status-switch,
  :global(html.dark) .goals-scope-bar,
  :global(html.dark) .g-status-switch {
    background: #27272a;
    border-color: rgba(255, 255, 255, 0.1);
  }

  .g-scope-btn,
  .g-status-tab {
    border: none;
    border-radius: 6px;
    padding: 0.34rem 0.65rem;
    font-size: 0.78rem;
    font-weight: 600;
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
  }

  .g-scope-btn.active,
  .g-status-tab.active {
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }

  :global(html[data-theme="dark"]) .g-scope-btn.active,
  :global(html[data-theme="dark"]) .g-status-tab.active,
  :global(html.dark) .g-scope-btn.active,
  :global(html.dark) .g-status-tab.active {
    background: #18181b;
    color: #f8fafc;
  }

  .g-period-stepper {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
  }

  .g-step-btn {
    width: 30px;
    height: 30px;
    border-radius: 5px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    cursor: pointer;
    font-size: 1rem;
  }

  .g-step-label {
    font-size: 0.88rem;
    font-weight: 700;
    min-width: 72px;
    text-align: center;
  }

  .goals-top-right {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .g-primary-btn,
  .g-sec-btn {
    height: 34px;
    padding: 0 0.85rem;
    border-radius: 5px;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
  }

  .g-primary-btn {
    border: none;
    background: var(--color-tertiary);
    color: var(--color-on-primary, #ffffff);
  }

  .g-primary-btn.sm {
    height: 30px;
    padding: 0 0.7rem;
    font-size: 0.76rem;
  }

  .g-sec-btn {
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface);
    color: var(--color-primary);
  }

  .goals-subbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  .pillar-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .pillar-pill {
    padding: 0.28rem 0.62rem;
    border-radius: 4px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-secondary);
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
  }

  .pillar-pill.active {
    background: var(--color-primary);
    color: var(--color-on-primary);
    border-color: var(--color-primary);
  }

  :global(html[data-theme="dark"]) .pillar-pill,
  :global(html.dark) .pillar-pill {
    background: #1f1f23;
    border-color: rgba(255, 255, 255, 0.1);
  }

  :global(html[data-theme="dark"]) .pillar-pill.active,
  :global(html.dark) .pillar-pill.active {
    background: var(--color-tertiary);
    border-color: var(--color-tertiary);
    color: #ffffff;
  }

  .goals-scorecard {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.78rem;
    color: var(--color-secondary);
  }

  .stale-count {
    color: var(--color-tertiary);
  }

  .pillars-stack {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .pillar-group {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .pillar-heading {
    margin: 0;
    font-size: 0.84rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary);
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .pillar-count {
    opacity: 0.7;
  }

  :global(.goal-cards-grid) {
    display: grid;
    gap: 0.85rem;
  }

  .goal-card {
    position: relative;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    background: var(--color-surface);
    padding: 0.9rem 1rem 0;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    overflow: hidden;
    cursor: pointer;
  }

  .goal-card.selected,
  .goal-card:hover {
    border-color: color-mix(in srgb, var(--color-tertiary) 45%, var(--color-border));
  }

  :global(html[data-theme="dark"]) .goal-card,
  :global(html.dark) .goal-card {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.09);
  }

  .goal-card-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .goal-card-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .g-period-badge,
  .g-status-badge,
  .g-token-badge,
  .g-stale-badge,
  .goal-rhythm-pill {
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.1rem 0.45rem;
    border-radius: 4px;
    background: color-mix(in srgb, var(--color-secondary) 12%, transparent);
    color: var(--color-secondary);
  }

  .g-status-badge[data-status="on_track"],
  .g-status-badge[data-status="achieved"] {
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }

  .g-status-badge[data-status="at_risk"],
  .g-stale-badge {
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  .g-token-badge {
    position: relative;
    z-index: 1;
    border: 1px solid var(--color-border);
    background: transparent;
    cursor: pointer;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  .g-token-badge:hover {
    color: var(--color-tertiary);
    border-color: var(--color-tertiary);
  }

  .goal-card-pct {
    font-size: 0.95rem;
    font-weight: 800;
    color: var(--color-primary);
    font-variant-numeric: tabular-nums;
  }

  .goal-title-btn {
    border: none;
    background: transparent;
    padding: 0;
    text-align: left;
    font-size: 1rem;
    font-weight: 700;
    color: var(--color-primary);
    cursor: pointer;
    line-height: 1.3;
  }

  .goal-title-btn::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 0;
  }

  .goal-card:hover .goal-title-btn,
  .goal-title-btn:hover {
    color: var(--color-tertiary);
  }

  .goal-why {
    margin: 0;
    font-size: 0.81rem;
    color: var(--color-secondary);
    font-style: italic;
  }

  .goal-parent-ref {
    font-size: 0.74rem;
    color: var(--color-secondary);
  }

  .goal-progress-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .goal-progress-track {
    width: 100%;
    height: 8px;
    border-radius: 9999px;
    background: color-mix(in srgb, var(--color-secondary) 16%, var(--color-surface));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-secondary) 12%, transparent);
    overflow: hidden;
  }

  :global(html[data-theme="dark"]) .goal-progress-track,
  :global(html.dark) .goal-progress-track {
    background: rgba(255, 255, 255, 0.1);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
  }

  .goal-progress-fill {
    height: 100%;
    border-radius: 9999px;
    background: var(--color-tertiary);
    transition: width 220ms ease, background-color 140ms ease;
  }

  .goal-progress-fill[data-status="achieved"] {
    background: var(--color-accent-emerald);
  }

  .goal-progress-fill[data-status="at_risk"] {
    background: var(--color-accent-amber);
  }

  .goal-progress-fill[data-status="paused"],
  .goal-progress-fill[data-status="dropped"] {
    background: var(--color-secondary);
  }

  .goal-progress-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    font-size: 0.75rem;
    color: var(--color-secondary);
    flex-wrap: wrap;
  }

  .goal-kind-muted {
    opacity: 0.8;
  }

  .goal-milestones-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .goal-ms-label {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.8rem;
    cursor: pointer;
  }

  .goal-ms-label.done span {
    text-decoration: line-through;
    color: var(--color-secondary);
  }

  .goal-ms-more {
    font-size: 0.72rem;
    color: var(--color-secondary);
    padding-left: 1.35rem;
  }

  .goal-last-checkin {
    font-size: 0.76rem;
    color: var(--color-secondary);
    padding: 0.38rem 0.55rem;
    border-radius: 5px;
    background: var(--color-surface-subtle, #faf8f4);
  }

  :global(html[data-theme="dark"]) .goal-last-checkin,
  :global(html.dark) .goal-last-checkin {
    background: #222226;
  }

  .inline-checkin-box {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding: 0.6rem 0.7rem;
    border-radius: 6px;
    border: 1px solid color-mix(in srgb, var(--color-tertiary) 35%, var(--color-border));
    background: var(--color-surface-subtle, #faf8f4);
  }

  :global(html[data-theme="dark"]) .inline-checkin-box,
  :global(html.dark) .inline-checkin-box {
    background: #222226;
  }

  .ic-note {
    padding: 0.32rem 0.5rem;
    border-radius: 6px;
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.8rem;
    font-family: inherit;
  }

  :global(html[data-theme="dark"]) .ic-note,
  :global(html.dark) .ic-note {
    background: #18181b;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.14);
  }

  :global(.ic-slider) {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    width: 100%;
  }

  .ic-slider-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .ic-slider-label {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--color-secondary);
  }

  :global(.ic-slider-control) {
    position: relative;
    display: flex;
    align-items: center;
    width: 100%;
    height: 24px;
    padding-inline: 9px;
    box-sizing: border-box;
    cursor: pointer;
    touch-action: none;
    user-select: none;
  }

  :global(.ic-slider-track) {
    position: relative;
    width: 100%;
    height: 8px;
    border-radius: 9999px;
    background: color-mix(in srgb, var(--color-secondary) 18%, var(--color-surface));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-secondary) 14%, transparent);
  }

  :global(html[data-theme="dark"]) :global(.ic-slider-track),
  :global(html.dark) :global(.ic-slider-track) {
    background: rgba(255, 255, 255, 0.12);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
  }

  :global(.ic-slider-indicator) {
    top: 0;
    bottom: 0;
    height: 100%;
    border-radius: 4px;
    background: var(--color-tertiary);
    transition: background-color 140ms ease;
  }

  :global(.ic-slider-indicator[data-status="achieved"]) {
    background: var(--color-accent-emerald);
  }

  :global(.ic-slider-indicator[data-status="at_risk"]) {
    background: var(--color-accent-amber);
  }

  :global(.ic-slider-indicator[data-status="paused"]),
  :global(.ic-slider-indicator[data-status="dropped"]) {
    background: var(--color-secondary);
  }

  :global(.ic-slider-thumb) {
    width: 18px;
    height: 18px;
    border-radius: 9999px;
    background: var(--color-surface, #ffffff);
    border: 2.5px solid var(--color-tertiary);
    box-shadow:
      0 1px 3px rgba(28, 25, 23, 0.22),
      0 0 0 1px rgba(28, 25, 23, 0.06);
    cursor: grab;
    transition:
      transform 140ms var(--ease-out, ease),
      box-shadow 140ms ease,
      border-color 140ms ease;
  }

  :global(.ic-slider-thumb[data-status="achieved"]) {
    border-color: var(--color-accent-emerald);
  }

  :global(.ic-slider-thumb[data-status="at_risk"]) {
    border-color: var(--color-accent-amber);
  }

  :global(.ic-slider-thumb[data-status="paused"]),
  :global(.ic-slider-thumb[data-status="dropped"]) {
    border-color: var(--color-secondary);
  }

  :global(.ic-slider-thumb:hover) {
    transform: scale(1.1);
    box-shadow:
      0 2px 6px rgba(28, 25, 23, 0.24),
      0 0 0 4px color-mix(in srgb, var(--color-tertiary) 14%, transparent);
  }

  :global(.ic-slider-thumb[data-dragging]) {
    cursor: grabbing;
    transform: scale(1.16);
    box-shadow:
      0 3px 8px rgba(28, 25, 23, 0.28),
      0 0 0 5px color-mix(in srgb, var(--color-tertiary) 18%, transparent);
  }

  :global(.ic-slider-thumb:has(:focus-visible)) {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  :global(html[data-theme="dark"]) :global(.ic-slider-thumb),
  :global(html.dark) :global(.ic-slider-thumb) {
    background: #18181b;
    box-shadow:
      0 1px 4px rgba(0, 0, 0, 0.45),
      0 0 0 1px rgba(255, 255, 255, 0.12);
  }

  :global(.ic-seg-control) {
    position: relative;
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    padding: 3px;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle, rgba(0, 0, 0, 0.04));
    isolation: isolate;
    max-width: 100%;
    align-self: flex-start;
  }

  :global(html[data-theme="dark"]) :global(.ic-seg-control),
  :global(html.dark) :global(.ic-seg-control) {
    background: rgba(255, 255, 255, 0.06);
  }

  :global(.ic-seg-item) {
    position: relative;
    z-index: 1;
    border: none;
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.76rem;
    font-weight: 600;
    padding: 0.28rem 0.55rem;
    border-radius: 6px;
    cursor: pointer;
    white-space: nowrap;
    transition: color 140ms ease;
  }

  :global(.ic-seg-item:hover) {
    color: var(--color-primary);
  }

  :global(.ic-seg-item[data-checked]) {
    color: var(--color-primary);
  }

  :global(html[data-theme="dark"]) :global(.ic-seg-item[data-checked]),
  :global(html.dark) :global(.ic-seg-item[data-checked]) {
    color: #f4f4f5;
  }

  :global(.ic-seg-indicator) {
    position: absolute;
    z-index: 0;
    top: var(--segmented-control-indicator-top);
    left: var(--segmented-control-indicator-left);
    width: var(--segmented-control-indicator-width);
    height: var(--segmented-control-indicator-height);
    border-radius: 6px;
    background: var(--color-surface, #ffffff);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08), inset 0 0 0 1px var(--color-border);
    pointer-events: none;
    transition-property: top, left, width, height;
    transition-duration: 160ms;
    transition-timing-function: cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  :global(html[data-theme="dark"]) :global(.ic-seg-indicator),
  :global(html.dark) :global(.ic-seg-indicator) {
    background: #27272a;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25), inset 0 0 0 1px rgba(255, 255, 255, 0.12);
  }

  :global(.ic-seg-indicator:not([data-visible])) {
    opacity: 0;
  }

  :global(.ic-seg-indicator[data-activation-direction="none"]) {
    transition: none;
  }

  .ic-unit {
    font-size: 0.76rem;
    font-variant-numeric: tabular-nums;
    color: var(--color-secondary);
  }

  .ic-note {
    width: 100%;
    box-sizing: border-box;
  }

  .ic-actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.4rem;
  }

  .goal-card-footer {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    margin: auto -1rem 0;
    border-top: 1px solid var(--color-border);
    background: color-mix(in srgb, var(--color-secondary) 5%, var(--color-surface));
    overflow: hidden;
  }

  .g-card-action {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    margin: 0;
    border: none;
    border-right: 1px solid var(--color-border);
    border-radius: 0;
    background: transparent;
    color: var(--color-secondary);
    padding: 0.48rem 0.3rem;
    font-family: inherit;
    font-size: 0.74rem;
    font-weight: 600;
    line-height: 1.2;
    text-align: center;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color 0.15s ease,
      color 0.15s ease;
  }

  .g-card-action:last-child {
    border-right: none;
  }

  .g-card-action.accent {
    color: var(--color-tertiary);
  }

  .g-card-action:hover,
  .g-card-action:active,
  button.g-card-action:hover,
  button.g-card-action:active {
    transform: none;
    filter: none;
    opacity: 1;
    background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
    color: var(--color-primary);
  }

  .g-card-action.accent:hover,
  .g-card-action.accent:active,
  button.g-card-action.accent:hover,
  button.g-card-action.accent:active {
    background: color-mix(in srgb, var(--color-tertiary) 12%, transparent);
    color: var(--color-tertiary);
  }

  .goals-empty {
    text-align: center;
    padding: 2.5rem 1rem;
    border: 1px dashed var(--color-border-strong);
    border-radius: 8px;
    color: var(--color-secondary);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.85rem;
  }

  .goals-empty p {
    margin: 0;
    max-width: 480px;
  }

  /* Right Drawer */
  .gdrawer-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(25, 25, 24, 0.4);
    z-index: 1185;
    display: flex;
    justify-content: flex-end;
  }

  .gdrawer {
    width: min(520px, 100%);
    height: 100%;
    background: var(--color-surface);
    color: var(--color-primary);
    border-left: 1px solid var(--color-border-strong);
    box-shadow: var(--shadow-modal);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  :global(html[data-theme="dark"]) .gdrawer,
  :global(html.dark) .gdrawer {
    background: #18181b;
    color: #f4f4f5;
    border-left-color: rgba(255, 255, 255, 0.12);
  }

  .gdrawer-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 1rem 1.15rem;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
  }

  :global(html[data-theme="dark"]) .gdrawer-header,
  :global(html.dark) .gdrawer-header {
    background: #1f1f23;
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }

  .gdrawer-head-main {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    min-width: 0;
  }

  .gdrawer-title {
    margin: 0;
    font-size: 1.1rem;
    font-weight: 800;
  }

  .gdrawer-why {
    margin: 0;
    font-size: 0.82rem;
    color: var(--color-secondary);
    font-style: italic;
  }

  .gdrawer-close {
    width: 32px;
    height: 32px;
    border-radius: 5px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
    flex-shrink: 0;
  }

  .gdrawer-actions {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.65rem 1.15rem;
    border-bottom: 1px solid var(--color-border);
  }

  .gdrawer-delete {
    margin-left: auto;
    height: 34px;
    padding: 0 0.7rem;
    border-radius: 5px;
    border: 1px solid color-mix(in srgb, var(--color-accent-rose) 35%, transparent);
    background: transparent;
    color: var(--color-accent-rose);
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
  }

  .gdrawer-body {
    flex: 1;
    overflow-y: auto;
    padding: 1rem 1.15rem 2rem;
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
  }

  .gdrawer-section {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .gdrawer-subhead {
    margin: 0;
    font-size: 0.73rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary);
  }

  .gdrawer-notes {
    margin: 0;
    font-size: 0.84rem;
    line-height: 1.55;
    white-space: pre-wrap;
  }

  .gdrawer-muted {
    margin: 0;
    font-size: 0.8rem;
    color: var(--color-secondary);
  }

  .story-list,
  .backlink-list {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .story-row,
  .backlink-row {
    padding: 0.5rem 0.65rem;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle, #faf8f4);
  }

  :global(html[data-theme="dark"]) .story-row,
  :global(html[data-theme="dark"]) .backlink-row,
  :global(html.dark) .story-row,
  :global(html.dark) .backlink-row {
    background: #222226;
    border-color: rgba(255, 255, 255, 0.08);
  }

  .story-top {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.76rem;
    flex-wrap: wrap;
  }

  .story-val {
    margin-left: auto;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .story-note {
    margin-top: 0.25rem;
    font-size: 0.81rem;
    line-height: 1.4;
  }

  .backlink-row {
    display: flex;
    flex-direction: column;
    gap: 0.12rem;
    text-align: left;
    color: inherit;
    font-size: 0.8rem;
    cursor: pointer;
  }

  .backlink-row:hover {
    border-color: var(--color-tertiary);
  }
</style>
