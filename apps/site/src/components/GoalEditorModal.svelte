<script lang="ts">
  import {
    buildGoalSlugKey,
    GOAL_HORIZONS,
    GOAL_KIND_META,
    GOAL_KINDS,
    GOAL_PILLAR_META,
    GOAL_PILLARS,
    GOAL_STATUS_META,
    GOAL_STATUSES,
    type GoalHorizon,
    type GoalKind,
    type GoalMilestone,
    type GoalPillar,
    type GoalStatus,
    type GoalSummaryDto,
  } from "../lib/goals/goalHelpers"
  import { periodKeyForDate, stepPeriodKey } from "../lib/journal/periods"
  import { toast } from "../lib/toast"
  import { createResizableDialog } from "../lib/ui/resizableDialog.svelte"
  import DialogMaximizeButton from "./DialogMaximizeButton.svelte"
  import DialogResizeHandles from "./DialogResizeHandles.svelte"

  interface Props {
    open: boolean
    allGoals: GoalSummaryDto[]
    todayDateStr: string
    onClose: () => void
    onSaved: (goal: GoalSummaryDto, isNew: boolean) => void
  }

  const { open, allGoals, todayDateStr, onClose, onSaved }: Props = $props()

  const dialog = createResizableDialog({
    storageKey: "anh.goalEditor.dialogSize",
    defaultW: 680,
    defaultH: 0,
    minW: 440,
    minH: 320,
  })

  let editingId = $state<string | null>(null)
  let title = $state("")
  let slugKey = $state("")
  let slugTouched = $state(false)
  let why = $state("")
  let pillar = $state<GoalPillar>("craft")
  let kind = $state<GoalKind>("outcome")
  let horizon = $state<GoalHorizon>("quarter")
  let periodKey = $state("")
  let parentGoalId = $state("")
  let status = $state<GoalStatus>("on_track")
  let currentValue = $state(0)
  let targetValue = $state(100)
  let unit = $state("%")
  let rhythmTarget = $state("")
  let milestones = $state<GoalMilestone[]>([])
  let notes = $state("")

  let isSaving = $state(false)
  let errorMsg = $state<string | null>(null)

  const parentYearGoals = $derived(
    allGoals.filter((g) => g.horizon === "year" && g.id !== editingId && g.status !== "dropped"),
  )

  const periodPresets = $derived.by(() => {
    const base = periodKeyForDate(horizon, todayDateStr) ?? todayDateStr.slice(0, 4)
    const keys: string[] = []
    for (let delta = -1; delta <= 4; delta += 1) {
      const k = delta === 0 ? base : stepPeriodKey(horizon, base, delta)
      if (k && !keys.includes(k)) keys.push(k)
    }
    if (periodKey && !keys.includes(periodKey)) {
      keys.unshift(periodKey)
    }
    return keys
  })

  export function openForCreate(defaults?: {
    horizon?: GoalHorizon
    periodKey?: string
    pillar?: GoalPillar
  }) {
    const nextHorizon = defaults?.horizon ?? "quarter"
    editingId = null
    title = ""
    slugKey = ""
    slugTouched = false
    why = ""
    pillar = defaults?.pillar ?? "craft"
    kind = "outcome"
    horizon = nextHorizon
    periodKey =
      defaults?.periodKey ?? periodKeyForDate(nextHorizon, todayDateStr) ?? todayDateStr.slice(0, 4)
    parentGoalId = ""
    status = "on_track"
    currentValue = 0
    targetValue = 100
    unit = "%"
    rhythmTarget = ""
    milestones = []
    notes = ""
    errorMsg = null
  }

  export function openForEdit(goal: GoalSummaryDto) {
    editingId = goal.id
    title = goal.title
    slugKey = goal.slugKey
    slugTouched = true
    why = goal.why
    pillar = goal.pillar
    kind = goal.kind
    horizon = goal.horizon
    periodKey = goal.periodKey
    parentGoalId = goal.parentGoalId ?? ""
    status = goal.status
    currentValue = goal.currentValue
    targetValue = goal.targetValue
    unit = goal.unit
    rhythmTarget = goal.rhythmTarget ?? ""
    milestones = goal.milestones.map((m) => ({ ...m }))
    notes = goal.notes
    errorMsg = null
  }

  function handleHorizonChange(nextHorizon: GoalHorizon) {
    horizon = nextHorizon
    periodKey = periodKeyForDate(nextHorizon, todayDateStr) ?? todayDateStr.slice(0, 4)
  }

  function focusOnMount(node: HTMLElement) {
    queueMicrotask(() => node.focus())
  }

  function addMilestone() {
    milestones = [...milestones, { id: crypto.randomUUID().slice(0, 8), title: "", done: false }]
  }

  function removeMilestone(id: string) {
    milestones = milestones.filter((m) => m.id !== id)
  }

  async function handleSubmit(e: SubmitEvent) {
    e.preventDefault()
    if (isSaving) return
    const cleanTitle = title.trim()
    if (!cleanTitle) {
      errorMsg = "Goal title is required."
      return
    }

    isSaving = true
    errorMsg = null
    const payload = {
      title: cleanTitle,
      slugKey: buildGoalSlugKey(slugKey.trim() || cleanTitle),
      why: why.trim(),
      pillar,
      kind,
      horizon,
      periodKey: periodKey.trim(),
      parentGoalId: horizon !== "year" && parentGoalId ? parentGoalId : null,
      status,
      currentValue: Number(currentValue) || 0,
      targetValue: Math.max(0, Number(targetValue) || 0),
      unit: unit.trim() || "%",
      rhythmTarget: kind === "rhythm" ? rhythmTarget.trim() || null : null,
      milestones: milestones
        .map((m) => ({ id: m.id, title: m.title.trim(), done: m.done }))
        .filter((m) => m.title.length > 0),
      notes: notes.trim(),
    }

    try {
      const isNew = editingId === null
      const url = isNew ? "/api/notes/goals" : `/api/notes/goals/${editingId}`
      const res = await fetch(url, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = (await res.json()) as {
        ok?: boolean
        goal?: GoalSummaryDto
        message?: string
        error?: string
      }
      if (!res.ok || !data.ok || !data.goal) {
        errorMsg = data.message ?? data.error ?? "Failed to save goal."
        return
      }
      toast.success(isNew ? `Created goal ^${data.goal.slugKey}` : "Goal updated")
      onSaved(data.goal, isNew)
      onClose()
    } catch (err: unknown) {
      errorMsg = err instanceof Error ? err.message : "Network error while saving."
    } finally {
      isSaving = false
    }
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (open && e.key === "Escape" && !isSaving) {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
  }}
/>

{#if open}
  <div
    class="gm-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget && !isSaving) onClose()
    }}
  >
    <form
      class="gm-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="goal-editor-title"
      data-full={dialog.full}
      data-resizing={dialog.resizing}
      style:--dialog-w="{dialog.w}px"
      style:--dialog-h={dialog.hCss}
      onsubmit={handleSubmit}
      onkeydown={(e) => {
        if (e.key === "Escape" && !isSaving) {
          e.preventDefault()
          e.stopPropagation()
          onClose()
          return
        }
        e.stopPropagation()
      }}
    >
      <header class="gm-header" ondblclick={dialog.handleHeaderDblClick}>
        <h2 id="goal-editor-title" class="gm-title">
          {editingId ? "🎯 Edit Personal Goal" : "🎯 New Personal Goal"}
        </h2>
        <div class="gm-header-actions">
          <DialogMaximizeButton full={dialog.full} onclick={dialog.toggleFull} />
          <button type="button" class="gm-close-btn" aria-label="Close goal editor" onclick={onClose}>
            ✕
          </button>
        </div>
      </header>

      <div class="gm-body">
        {#if errorMsg}
          <div class="gm-error" role="alert">{errorMsg}</div>
        {/if}

        <div class="gm-grid-title">
          <label class="gm-field">
            <span>Goal Title *</span>
            <input
              type="text"
              required
              use:focusOnMount
              value={title}
              oninput={(e) => {
                const val = (e.currentTarget as HTMLInputElement).value
                title = val
                if (!slugTouched) {
                  slugKey = buildGoalSlugKey(val)
                }
              }}
              placeholder="e.g. Run sub-55m 10K, Read 12 books, Ship Personal OS"
            />
          </label>
          <label class="gm-field">
            <span>Inline Token (^handle)</span>
            <input
              type="text"
              value={slugKey}
              oninput={(e) => {
                slugTouched = true
                slugKey = (e.currentTarget as HTMLInputElement).value
              }}
              placeholder="run-10k"
            />
          </label>
        </div>

        <label class="gm-field">
          <span>Why This Matters (motivation anchor)</span>
          <input
            type="text"
            bind:value={why}
            placeholder="e.g. Build baseline stamina and clear my head after work"
          />
        </label>

        <div class="gm-grid-3">
          <label class="gm-field">
            <span>Life Pillar</span>
            <select bind:value={pillar}>
              {#each GOAL_PILLARS as p (p)}
                <option value={p}>{GOAL_PILLAR_META[p].icon} {GOAL_PILLAR_META[p].label}</option>
              {/each}
            </select>
          </label>
          <label class="gm-field">
            <span>Goal Type</span>
            <select bind:value={kind}>
              {#each GOAL_KINDS as k (k)}
                <option value={k}>{GOAL_KIND_META[k].icon} {GOAL_KIND_META[k].label}</option>
              {/each}
            </select>
          </label>
          <label class="gm-field">
            <span>Status</span>
            <select bind:value={status}>
              {#each GOAL_STATUSES as st (st)}
                <option value={st}>{GOAL_STATUS_META[st].icon} {GOAL_STATUS_META[st].label}</option>
              {/each}
            </select>
          </label>
        </div>

        <div class="gm-grid-3">
          <label class="gm-field">
            <span>Horizon</span>
            <select
              value={horizon}
              onchange={(e) =>
                handleHorizonChange((e.currentTarget as HTMLSelectElement).value as GoalHorizon)}
            >
              {#each GOAL_HORIZONS as h (h)}
                <option value={h}>{h === "year" ? "Yearly" : h === "quarter" ? "Quarterly" : "Monthly"}</option>
              {/each}
            </select>
          </label>
          <label class="gm-field">
            <span>Period</span>
            <select bind:value={periodKey}>
              {#each periodPresets as pk (pk)}
                <option value={pk}>{pk}</option>
              {/each}
            </select>
          </label>
          {#if horizon !== "year"}
            <label class="gm-field">
              <span>Parent Yearly Goal</span>
              <select bind:value={parentGoalId}>
                <option value="">— Standalone —</option>
                {#each parentYearGoals as pg (pg.id)}
                  <option value={pg.id}>{pg.periodKey}: {pg.title}</option>
                {/each}
              </select>
            </label>
          {/if}
        </div>

        <div class="gm-grid-3">
          <label class="gm-field">
            <span>Current Progress</span>
            <input type="number" min="0" bind:value={currentValue} />
          </label>
          <label class="gm-field">
            <span>Target Value</span>
            <input type="number" min="0" bind:value={targetValue} />
          </label>
          <label class="gm-field">
            <span>Unit</span>
            <input type="text" bind:value={unit} placeholder="%, books, weeks, km..." />
          </label>
        </div>

        {#if kind === "rhythm"}
          <label class="gm-field">
            <span>🔁 Weekly / Monthly Rhythm Commitment</span>
            <input
              type="text"
              bind:value={rhythmTarget}
              placeholder="e.g. 3 workouts / week, 1 meaningful friend catch-up / week"
            />
          </label>
        {/if}

        <!-- Sub-Milestones -->
        <div class="gm-milestones">
          <div class="gm-milestones-head">
            <span>Milestones ({milestones.length})</span>
            <button type="button" class="gm-mini-btn" onclick={addMilestone}>+ Add Milestone</button>
          </div>
          {#each milestones as ms (ms.id)}
            <div class="gm-milestone-row">
              <input type="checkbox" bind:checked={ms.done} aria-label="Milestone completed" />
              <input type="text" bind:value={ms.title} placeholder="Milestone step..." />
              <button
                type="button"
                class="gm-remove-btn"
                aria-label="Remove milestone"
                onclick={() => removeMilestone(ms.id)}
              >
                ✕
              </button>
            </div>
          {/each}
        </div>

        <label class="gm-field">
          <span>Plan & Notes</span>
          <textarea
            rows="3"
            bind:value={notes}
            placeholder="Strategy, constraints, definition of done..."
          ></textarea>
        </label>
      </div>

      <DialogResizeHandles
        full={dialog.full}
        onResizeStart={dialog.startResize}
        onResetSize={dialog.resetSize}
      />

      <footer class="gm-footer">
        <button type="button" class="gm-cancel-btn" disabled={isSaving} onclick={onClose}>
          Cancel
        </button>
        <button type="submit" class="gm-save-btn" disabled={isSaving}>
          {isSaving ? "Saving…" : editingId ? "Save Changes" : "Create Goal"}
        </button>
      </footer>
    </form>
  </div>
{/if}

<style>
  .gm-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(25, 25, 24, 0.5);
    backdrop-filter: blur(3px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    z-index: 1270;
  }

  .gm-modal {
    position: relative;
    width: var(--dialog-w, 680px);
    max-width: calc(100vw - 16px);
    height: var(--dialog-h, auto);
    max-height: calc(100dvh - 16px);
    display: flex;
    flex-direction: column;
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #191918);
    border: 1px solid var(--color-border-strong);
    border-radius: 14px;
    box-shadow: var(--shadow-modal);
    overflow: hidden;
  }

  .gm-modal[data-full="true"] {
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    border-radius: 10px;
  }

  .gm-modal[data-resizing="true"] {
    transition: none;
    user-select: none;
  }

  .gm-backdrop:has(.gm-modal[data-full="true"]) {
    padding: 0.5rem;
  }

  .gm-header-actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  :global(html[data-theme="dark"]) .gm-modal,
  :global(html.dark) .gm-modal {
    background: #18181b;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .gm-header,
  .gm-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.85rem 1.2rem;
    background: var(--color-surface-subtle, #faf8f4);
  }

  .gm-header {
    border-bottom: 1px solid var(--color-border);
  }

  .gm-footer {
    border-top: 1px solid var(--color-border);
    justify-content: flex-end;
  }

  :global(html[data-theme="dark"]) .gm-header,
  :global(html[data-theme="dark"]) .gm-footer,
  :global(html.dark) .gm-header,
  :global(html.dark) .gm-footer {
    background: #1f1f23;
    border-color: rgba(255, 255, 255, 0.08);
  }

  .gm-title {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
  }

  .gm-close-btn {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 30px;
    height: 30px;
    padding: 0;
    border-radius: 7px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-secondary);
    line-height: 1;
    cursor: pointer;
  }

  .gm-body {
    flex: 1;
    overflow-y: auto;
    padding: 1rem 1.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }

  .gm-error {
    padding: 0.55rem 0.75rem;
    border-radius: 8px;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-size: 0.82rem;
    font-weight: 600;
  }

  .gm-grid-title {
    display: grid;
    grid-template-columns: 1.7fr 1fr;
    gap: 0.65rem;
  }

  .gm-grid-3 {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.65rem;
  }

  .gm-field {
    display: flex;
    flex-direction: column;
    gap: 0.26rem;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--color-secondary);
    min-width: 0;
  }

  .gm-field input,
  .gm-field select,
  .gm-field textarea,
  .gm-milestone-row input[type="text"] {
    width: 100%;
    box-sizing: border-box;
    padding: 0.45rem 0.65rem;
    border-radius: 7px;
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.84rem;
    font-family: inherit;
  }

  :global(html[data-theme="dark"]) .gm-field input,
  :global(html[data-theme="dark"]) .gm-field select,
  :global(html[data-theme="dark"]) .gm-field textarea,
  :global(html[data-theme="dark"]) .gm-milestone-row input[type="text"],
  :global(html.dark) .gm-field input,
  :global(html.dark) .gm-field select,
  :global(html.dark) .gm-field textarea,
  :global(html.dark) .gm-milestone-row input[type="text"] {
    background: #27272a;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.14);
  }

  .gm-milestones {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .gm-milestones-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--color-secondary);
  }

  .gm-mini-btn {
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    border-radius: 6px;
    padding: 0.2rem 0.55rem;
    font-size: 0.74rem;
    font-weight: 600;
    cursor: pointer;
  }

  .gm-milestone-row {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 0.5rem;
    align-items: center;
  }

  .gm-remove-btn {
    width: 30px;
    height: 32px;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
  }

  .gm-cancel-btn,
  .gm-save-btn {
    height: 36px;
    padding: 0 0.95rem;
    border-radius: 7px;
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;
  }

  .gm-cancel-btn {
    border: 1px solid var(--color-border-strong);
    background: transparent;
    color: var(--color-primary);
  }

  .gm-save-btn {
    border: none;
    background: var(--color-tertiary);
    color: var(--color-on-primary, #ffffff);
  }

  .gm-save-btn:hover:not(:disabled) {
    background: var(--color-tertiary-hover);
  }

  @media (max-width: 640px) {
    .gm-grid-title,
    .gm-grid-3 {
      grid-template-columns: 1fr;
    }
  }
</style>
