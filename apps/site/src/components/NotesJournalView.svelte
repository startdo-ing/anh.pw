<script lang="ts">
  import { onDestroy, onMount, untrack } from "svelte"
  import {
    Popover,
    PopoverContent,
    PopoverTitle,
    PopoverTrigger,
  } from "@ui-sdk/svelte/popover"
  import JournalRewriteModal from "./JournalRewriteModal.svelte"
  import {
    computeGoalProgressPercent,
    GOAL_STATUS_META,
    GOAL_STATUSES,
    type GoalStatus,
    type GoalSummaryDto,
  } from "../lib/goals/goalHelpers"
  import {
    convertHorizonPreservingContext,
    getMoodMeta,
    JOURNAL_HORIZON_META,
    JOURNAL_HORIZONS,
    JOURNAL_TEMPLATES,
    type JournalHorizon,
    MOOD_OPTIONS,
    periodKeyForDate,
    resolveJournalPeriod,
    stepPeriodKey,
  } from "../lib/journal/periods"
  import { getDayLunarAlmanac } from "../lib/lunar/vietnameseLunar"
  import {
    createSitePreviewRenderer,
    editorAttachmentAdapter,
    fullEditorSanitizer,
    notifyEditorNotice,
  } from "../lib/markdown/client"
  import { FULL_EDITOR_FEATURES, SITE_EMBED_PROVIDERS } from "../lib/markdown/config"
  import type { JournalEntryDto, JournalWorkspaceDto } from "../lib/models/journal"
  import {
    buildPersonMentionHtml,
    enrichUnlinkedPersonMentionsHtml,
  } from "../lib/relationships/mentions"
  import {
    getInitials,
    MR_STATUS_META,
    normalizeSearchFold,
    type PersonSummaryDto,
  } from "../lib/relationships/peopleHelpers"
  import { toast } from "../lib/toast"
  import MentionInput from "./MentionInput.svelte"

  interface Props {
    horizon: JournalHorizon
    periodKey: string
    todayDateStr: string
    locale?: string
    people?: PersonSummaryDto[]
    initialWorkspace?: JournalWorkspaceDto | null
    initialRecentEntries?: JournalEntryDto[]
    refreshOnMount?: boolean
    onNavigate: (nextHorizon: JournalHorizon, nextPeriodKey: string) => void
    onOpenMemo: (memoId: string) => void
    onOpenPerson: (personId: string) => void
    onOpenGoal?: (goalId: string) => void
    onGoalCheckedIn?: (goal: GoalSummaryDto) => void
    onDirtyChange?: (dirty: boolean) => void
    onWorkspaceSynced?: (payload: {
      workspace: JournalWorkspaceDto
      recentEntries: JournalEntryDto[]
      dailyEntryDates?: string[]
    }) => void
  }

  const {
    horizon,
    periodKey,
    todayDateStr,
    locale,
    people = [],
    initialWorkspace = null,
    initialRecentEntries = [],
    refreshOnMount = false,
    onNavigate,
    onOpenMemo,
    onOpenPerson,
    onOpenGoal,
    onGoalCheckedIn,
    onDirtyChange,
    onWorkspaceSynced,
  }: Props = $props()

  let activeHorizon = $state<JournalHorizon>(untrack(() => horizon))
  let activePeriodKey = $state<string>(untrack(() => periodKey))
  let workspace = $state.raw<JournalWorkspaceDto | null>(untrack(() => initialWorkspace))
  let recentEntries = $state.raw<JournalEntryDto[]>(untrack(() => initialRecentEntries))

  let draftHeadline = $state(untrack(() => initialWorkspace?.entry?.headline ?? ""))
  let headlineMentionedIds = $state<string[]>([])
  let draftMood = $state<number | null>(untrack(() => initialWorkspace?.entry?.mood ?? null))
  let moodPickerOpen = $state(false)
  const selectedMood = $derived(MOOD_OPTIONS.find((m) => m.value === draftMood) ?? null)
  let draftBody = $state(untrack(() => initialWorkspace?.entry?.body ?? ""))
  let savedSnapshot = $state(
    untrack(() =>
      JSON.stringify({
        headline: initialWorkspace?.entry?.headline ?? "",
        mood: initialWorkspace?.entry?.mood ?? null,
        body: initialWorkspace?.entry?.body ?? "",
      }),
    ),
  )

  let isEditing = $state(false)
  let renderedBodyHtml = $state("")
  let isRenderingPreview = $state(false)
  let renderSeq = 0

  let EditorComponent = $state.raw<any>(null)
  let journalEditor = $state<any>(null)
  let journalEditorHost = $state<HTMLDivElement | null>(null)
  const journalPreviewRenderer = createSitePreviewRenderer({
    locale: () => locale,
    personMentions: true,
  })

  function renderHeadlineHtml(headline: string): string {
    const raw = headline.normalize("NFC")
    const escapePlain = (s: string) =>
      s
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")

    if (!raw.includes("@")) return escapePlain(raw)

    const sorted = [...people]
      .filter((p) => !p.isArchived && p.name.trim())
      .map((p) => ({
        id: p.id,
        name: p.name.trim().normalize("NFC"),
        fold: normalizeSearchFold(p.name.trim().normalize("NFC")),
      }))
      .sort((a, b) => b.name.length - a.name.length)

    let out = ""
    let cursor = 0
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] !== "@") continue
      const prev = i > 0 ? (raw[i - 1] ?? "") : ""
      if (prev && /[\p{L}\p{N}._+-]/u.test(prev)) continue

      let matched: { id: string; name: string; len: number } | null = null
      for (const p of sorted) {
        const candidate = raw.slice(i + 1, i + 1 + p.name.length)
        if (candidate.length !== p.name.length) continue
        if (normalizeSearchFold(candidate) !== p.fold) continue
        const after = raw[i + 1 + p.name.length] ?? ""
        if (after && /[\p{L}\p{N}_]/u.test(after)) continue
        matched = { id: p.id, name: p.name, len: p.name.length }
        break
      }

      if (matched) {
        out += enrichUnlinkedPersonMentionsHtml(escapePlain(raw.slice(cursor, i)))
        out += buildPersonMentionHtml(matched.id, matched.name)
        i += matched.len
        cursor = i + 1
      }
    }

    if (cursor < raw.length) {
      out += enrichUnlinkedPersonMentionsHtml(escapePlain(raw.slice(cursor)))
    }
    return out
  }

  function loadEditor() {
    if (EditorComponent) return
    void import("./MarkdownEditor.svelte").then((m) => {
      EditorComponent = m.default
    })
  }

  function enterEditMode() {
    loadEditor()
    isEditing = true
  }

  async function exitEditMode() {
    if (isDirty) {
      const ok = await saveCurrentEntry()
      if (!ok) return
    }
    isEditing = false
  }

  function discardDraft() {
    if (isSaving || !isDirty) return
    const hadEntry = Boolean(workspace?.entry)
    moodPickerOpen = false
    void journalEditor?.discardPendingAttachmentChanges?.()
    applyLoadedEntry(workspace?.entry ?? null)
    isEditing = false
    toast.info(hadEntry ? "Changes discarded" : "New diary draft discarded")
  }

  let showEvidencePane = $state(true)
  let collapsedSections = $state<Record<string, boolean>>({})
  let isLoading = $state(false)
  let isSaving = $state(false)
  let lastSavedLabel = $state<string | null>(null)
  let loadSeq = 0

  // AI Reflection Coach state
  let isCoachLoading = $state(false)
  let coachPatterns = $state.raw<string[]>([])
  let coachQuestions = $state.raw<string[]>([])
  let coachError = $state<string | null>(null)
  /** The coach was refused because AI may not read private notes: offer the setting. */
  let coachNeedsConsent = $state(false)

  // AI Rewrite modal state
  let rewriteModalOpen = $state(false)
  const canAiRewrite = $derived(Boolean(draftBody.trim() || draftHeadline.trim()))

  function openRewriteModal() {
    if (!canAiRewrite) return
    rewriteModalOpen = true
  }

  async function handleApplyRewrite(
    rewritten: { headline?: string; body: string },
    options: { saveImmediately: boolean },
  ) {
    draftBody = rewritten.body
    if (typeof rewritten.headline === "string") {
      draftHeadline = rewritten.headline
    }
    notifyDirtyChange()
    if (options.saveImmediately) {
      await saveCurrentEntry()
    } else if (!isEditing) {
      enterEditMode()
    }
  }

  // Live Goal Check-in Widget state (inside Evidence Pane)
  let activeCheckinGoalId = $state<string | null>(null)
  let checkinValue = $state(0)
  let checkinStatus = $state<GoalStatus>("on_track")
  let checkinNote = $state("")
  let isSavingGoalCheckin = $state(false)

  const resolvedPeriod = $derived(
    workspace?.period ?? resolveJournalPeriod(activeHorizon, activePeriodKey),
  )

  const currentPeriodKeyForToday = $derived(
    periodKeyForDate(activeHorizon, todayDateStr) ?? todayDateStr,
  )

  const isViewingCurrentPeriod = $derived(activePeriodKey === currentPeriodKeyForToday)

  const isDirty = $derived(
    JSON.stringify({ headline: draftHeadline, mood: draftMood, body: draftBody }) !== savedSnapshot,
  )

  const dayLunarAlmanac = $derived(
    activeHorizon === "day" ? getDayLunarAlmanac(activePeriodKey) : null,
  )

  const horizonMeta = $derived(JOURNAL_HORIZON_META[activeHorizon])

  function notifyDirtyChange() {
    onDirtyChange?.(isDirty)
  }

  $effect(() => {
    onDirtyChange?.(isDirty)
  })

  $effect(() => {
    if (isEditing) return
    const markdown = draftBody
    const _locale = locale
    const seq = ++renderSeq
    if (!markdown.trim()) {
      renderedBodyHtml = ""
      isRenderingPreview = false
      return
    }
    isRenderingPreview = true
    void journalPreviewRenderer(markdown)
      .then((html) => {
        if (seq === renderSeq) {
          renderedBodyHtml = html
          isRenderingPreview = false
        }
      })
      .catch(() => {
        if (seq === renderSeq) {
          renderedBodyHtml = ""
          isRenderingPreview = false
        }
      })
  })

  function applyLoadedEntry(entry: JournalEntryDto | null) {
    draftHeadline = entry?.headline ?? ""
    headlineMentionedIds = []
    draftMood = entry?.mood ?? null
    draftBody = entry?.body ?? ""
    savedSnapshot = JSON.stringify({
      headline: draftHeadline,
      mood: draftMood,
      body: draftBody,
    })
    lastSavedLabel = entry?.updatedAt ? `Saved` : null
    onDirtyChange?.(false)
  }

  async function loadWorkspace(
    targetHorizon: JournalHorizon,
    targetPeriodKey: string,
    options: { silent?: boolean } = {},
  ) {
    const seq = ++loadSeq
    const silent = Boolean(options.silent)
    if (!silent) {
      isLoading = true
      coachPatterns = []
      coachQuestions = []
      coachError = null
    }

    try {
      const qs = new URLSearchParams({ horizon: targetHorizon, period: targetPeriodKey })
      const res = await fetch(`/api/notes/journal?${qs.toString()}`)
      const data = (await res.json()) as {
        ok?: boolean
        workspace?: JournalWorkspaceDto
        recentEntries?: JournalEntryDto[]
        dailyEntryDates?: string[]
        message?: string
        error?: string
      }
      if (seq !== loadSeq) return
      if (!res.ok || !data.ok || !data.workspace) {
        if (!silent) {
          toast.error(data.message ?? data.error ?? "Failed to load journal entry")
        }
        return
      }
      activeHorizon = data.workspace.period.horizon
      activePeriodKey = data.workspace.period.periodKey
      workspace = data.workspace
      recentEntries = data.recentEntries ?? []
      if (!silent || !isDirty) {
        applyLoadedEntry(data.workspace.entry)
      }
      onWorkspaceSynced?.({
        workspace: data.workspace,
        recentEntries: data.recentEntries ?? [],
        dailyEntryDates: Array.isArray(data.dailyEntryDates) ? data.dailyEntryDates : undefined,
      })
    } catch {
      if (seq === loadSeq && !silent) {
        toast.error("Failed to load journal workspace")
      }
    } finally {
      if (seq === loadSeq && !silent) {
        isLoading = false
      }
    }
  }

  async function saveCurrentEntry(options: { silent?: boolean } = {}): Promise<boolean> {
    if (isSaving) return false
    const hasContent = Boolean(draftHeadline.trim() || draftBody.trim() || draftMood !== null)
    if (!hasContent && !workspace?.entry) {
      return true
    }

    isSaving = true
    try {
      const res = await fetch("/api/notes/journal", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          horizon: activeHorizon,
          periodKey: activePeriodKey,
          headline: draftHeadline,
          mood: draftMood,
          body: draftBody,
          mentionedPersonIds: headlineMentionedIds,
        }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        entry?: JournalEntryDto
        message?: string
        error?: string
      }
      if (!res.ok || !data.ok || !data.entry) {
        if (!options.silent) toast.error(data.message ?? data.error ?? "Failed to save entry")
        return false
      }

      const saved = data.entry
      await journalEditor?.commitAttachmentChanges?.()
      savedSnapshot = JSON.stringify({
        headline: saved.headline,
        mood: saved.mood,
        body: saved.body,
      })
      if (workspace) {
        workspace = { ...workspace, entry: saved }
      }
      const nextRecent = [
        saved,
        ...recentEntries.filter(
          (r) => !(r.horizon === saved.horizon && r.periodKey === saved.periodKey),
        ),
      ]
        .sort((a, b) => b.startDateStr.localeCompare(a.startDateStr))
        .slice(0, 14)
      recentEntries = nextRecent
      lastSavedLabel = "Saved"
      onDirtyChange?.(false)
      if (workspace) {
        onWorkspaceSynced?.({ workspace, recentEntries: nextRecent })
      }
      if (!options.silent) {
        toast.success(`${horizonMeta.label} saved`)
      }
      return true
    } catch {
      if (!options.silent) toast.error("Network error while saving journal entry")
      return false
    } finally {
      isSaving = false
    }
  }

  export function hasUnsavedChanges(): boolean {
    return isDirty
  }

  export async function flushPendingSave(): Promise<boolean> {
    if (!isDirty) return true
    return saveCurrentEntry({ silent: true })
  }

  export async function reload(options: { silent?: boolean } = {}): Promise<void> {
    await loadWorkspace(activeHorizon, activePeriodKey, options)
  }

  export function removeMemoFromEvidence(memoId: string): void {
    if (!workspace) return
    const prevSummary = workspace.notesSummary
    const nextCaptured = prevSummary.capturedNotes.filter((n) => n.id !== memoId)
    const nextCompleted = prevSummary.completedTasks.filter((t) => t.id !== memoId)
    const removedCaptured = prevSummary.capturedNotes.length - nextCaptured.length
    const removedCompleted = prevSummary.completedTasks.length - nextCompleted.length
    if (removedCaptured === 0 && removedCompleted === 0) {
      return
    }
    const nextWorkspace: JournalWorkspaceDto = {
      ...workspace,
      notesSummary: {
        ...prevSummary,
        totalCount: Math.max(0, prevSummary.totalCount - removedCaptured - removedCompleted),
        completedTasksCount: Math.max(0, prevSummary.completedTasksCount - removedCompleted),
        capturedNotes: nextCaptured,
        completedTasks: nextCompleted,
      },
    }
    workspace = nextWorkspace
    onWorkspaceSynced?.({ workspace: nextWorkspace, recentEntries })
  }

  /** Imperative navigation entry point used both internally and from parent NotesApp (popstate / Calendar). */
  export async function navigateTo(
    targetHorizon: JournalHorizon,
    targetPeriodKey: string,
    options: { skipParentNotify?: boolean } = {},
  ) {
    if (targetHorizon === activeHorizon && targetPeriodKey === activePeriodKey && workspace) {
      return
    }
    if (isDirty) {
      await saveCurrentEntry({ silent: true })
    }
    isEditing = false
    activeHorizon = targetHorizon
    activePeriodKey = targetPeriodKey
    if (!options.skipParentNotify) {
      onNavigate(targetHorizon, targetPeriodKey)
    }
    await loadWorkspace(targetHorizon, targetPeriodKey)
  }

  function setEvidenceDrawerOpen(open: boolean) {
    showEvidencePane = open
    try {
      localStorage.setItem("notes_journal_reference_drawer_collapsed", String(!open))
    } catch {
      // ignore storage errors
    }
  }

  function toggleEvidenceSection(sectionKey: string) {
    collapsedSections = {
      ...collapsedSections,
      [sectionKey]: !collapsedSections[sectionKey],
    }
  }

  onMount(() => {
    try {
      const saved = localStorage.getItem("notes_journal_reference_drawer_collapsed")
      if (saved === "true") {
        showEvidencePane = false
      } else if (saved === "false") {
        showEvidencePane = true
      } else if (typeof window !== "undefined" && window.innerWidth <= 960) {
        showEvidencePane = false
      }
    } catch {
      // ignore storage errors
    }
    const matchesInitial =
      workspace &&
      workspace.period.horizon === activeHorizon &&
      workspace.period.periodKey === activePeriodKey
    if (!matchesInitial) {
      void loadWorkspace(activeHorizon, activePeriodKey)
    } else if (refreshOnMount) {
      void loadWorkspace(activeHorizon, activePeriodKey, { silent: true })
    }
  })

  onDestroy(() => {
    onDirtyChange?.(false)
  })

  function handleHorizonClick(nextHorizon: JournalHorizon) {
    if (nextHorizon === activeHorizon) return
    const current = resolvedPeriod
    const nextKey = current
      ? convertHorizonPreservingContext(nextHorizon, current, todayDateStr)
      : (periodKeyForDate(nextHorizon, todayDateStr) ?? todayDateStr)
    void navigateTo(nextHorizon, nextKey)
  }

  function handleStepPeriod(delta: number) {
    const next = stepPeriodKey(activeHorizon, activePeriodKey, delta)
    if (next) void navigateTo(activeHorizon, next)
  }

  function handleJumpCurrent() {
    void navigateTo(activeHorizon, currentPeriodKeyForToday)
  }

  function insertGuidedTemplate() {
    const template = JOURNAL_TEMPLATES[activeHorizon]
    if (!draftBody.trim()) {
      draftBody = template
    } else {
      draftBody = `${draftBody.trimEnd()}\n\n${template}`
    }
    notifyDirtyChange()
  }

  function quoteChildHighlight(entry: JournalEntryDto) {
    const text = entry.headline.trim() || entry.body.trim().slice(0, 140)
    if (!text) return
    const moodMeta = getMoodMeta(entry.mood)
    const moodPart = moodMeta ? ` ${moodMeta.icon}` : ""
    const quoteLine = `> **${entry.periodKey}${moodPart}**: ${text}`
    draftBody = draftBody.trim() ? `${draftBody.trimEnd()}\n\n${quoteLine}\n` : `${quoteLine}\n`
    notifyDirtyChange()
    enterEditMode()
    toast.success(`Quoted ${entry.periodKey}`)
  }

  function insertCoachQuestion(question: string) {
    const block = `### ${question}\n`
    draftBody = draftBody.trim() ? `${draftBody.trimEnd()}\n\n${block}` : block
    notifyDirtyChange()
    enterEditMode()
  }

  function insertGoalToken(slugKey: string) {
    draftBody = draftBody.trim() ? `${draftBody.trimEnd()} ^${slugKey}` : `^${slugKey} `
    notifyDirtyChange()
    enterEditMode()
  }

  function toggleGoalCheckin(goal: GoalSummaryDto) {
    if (activeCheckinGoalId === goal.id) {
      activeCheckinGoalId = null
      return
    }
    activeCheckinGoalId = goal.id
    checkinValue = goal.currentValue
    checkinStatus = goal.status
    checkinNote = ""
  }

  async function saveReflectionGoalCheckin(goal: GoalSummaryDto) {
    if (isSavingGoalCheckin) return
    isSavingGoalCheckin = true
    try {
      const res = await fetch(`/api/notes/goals/${goal.id}/checkins`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodKey: activePeriodKey,
          currentValue: checkinValue,
          status: checkinStatus,
          note: checkinNote,
        }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        goal?: GoalSummaryDto
        message?: string
        error?: string
      }
      if (!res.ok || !data.ok || !data.goal) {
        toast.error(data.message ?? data.error ?? "Failed to record goal check-in")
        return
      }
      const updated = data.goal
      if (workspace) {
        workspace = {
          ...workspace,
          activeGoals: workspace.activeGoals.map((g) => (g.id === updated.id ? updated : g)),
        }
        onWorkspaceSynced?.({ workspace, recentEntries })
      }
      onGoalCheckedIn?.(updated)
      const noteSuffix = checkinNote.trim() ? ` — ${checkinNote.trim()}` : ""
      const line = `- 🎯 **${updated.title}** (^${updated.slugKey}): ${updated.currentValue}/${updated.targetValue} ${updated.unit} (${GOAL_STATUS_META[updated.status].label})${noteSuffix}`
      draftBody = draftBody.trim() ? `${draftBody.trimEnd()}\n${line}` : line
      notifyDirtyChange()
      activeCheckinGoalId = null
      toast.success(`Checked in on "${updated.title}"`)
    } catch {
      toast.error("Network error while checking in")
    } finally {
      isSavingGoalCheckin = false
    }
  }

  async function handleAskCoach() {
    if (isCoachLoading) return
    isCoachLoading = true
    coachError = null
    coachNeedsConsent = false
    try {
      const res = await fetch("/api/notes/journal/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          horizon: activeHorizon,
          periodKey: activePeriodKey,
          draftHeadline,
          draftBody,
        }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        patterns?: string[]
        questions?: string[]
        message?: string
        error?: string
        code?: string
      }
      if (!res.ok || !data.ok) {
        if (data.code === "ai_consent") {
          coachNeedsConsent = true
          coachError =
            "The coach sends your diary and tasks for this period to the AI provider. Switch on “Allow AI to read my private notes” first."
          return
        }
        coachError = data.message ?? data.error ?? "AI Reflection Coach is unavailable right now."
        return
      }
      coachPatterns = data.patterns ?? []
      coachQuestions = data.questions ?? []
      if (coachPatterns.length === 0 && coachQuestions.length === 0) {
        coachError = "Not enough context yet — add a few highlights or notes and try again."
      }
    } catch {
      coachError = "Failed to reach AI Reflection Coach."
    } finally {
      isCoachLoading = false
    }
  }

  function handleWindowKeydown(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault()
      void saveCurrentEntry()
    }
  }
  function handleBeforeUnload(e: BeforeUnloadEvent) {
    if (isDirty) {
      e.preventDefault()
      e.returnValue = ""
    }
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} onbeforeunload={handleBeforeUnload} />

<section class="journal-shell" aria-label="Diary and Self-Reflection Workspace">
  <!-- Top Horizon & Period Header -->
  <header class="journal-topbar">
    <div class="journal-horizons" role="tablist" aria-label="Reflection horizon">
      {#each JOURNAL_HORIZONS as h (h)}
        <button
          type="button"
          role="tab"
          class="j-horizon-btn"
          class:active={activeHorizon === h}
          aria-selected={activeHorizon === h}
          onclick={() => handleHorizonClick(h)}
        >
          {JOURNAL_HORIZON_META[h].shortLabel}
        </button>
      {/each}
    </div>

    <div class="journal-period-nav">
      <button
        type="button"
        class="j-nav-icon-btn"
        aria-label="Previous {activeHorizon}"
        title="Previous {activeHorizon}"
        onclick={() => handleStepPeriod(-1)}
      >
        ‹
      </button>
      <div class="j-period-title-block">
        <span class="j-period-title">{resolvedPeriod?.title ?? activePeriodKey}</span>
        {#if resolvedPeriod?.subtitle}
          <span class="j-period-sub">{resolvedPeriod.subtitle}</span>
        {/if}
      </div>
      <button
        type="button"
        class="j-nav-icon-btn"
        aria-label="Next {activeHorizon}"
        title="Next {activeHorizon}"
        onclick={() => handleStepPeriod(1)}
      >
        ›
      </button>
      <button
        type="button"
        class="j-nav-pill-btn"
        disabled={isViewingCurrentPeriod}
        onclick={handleJumpCurrent}
      >
        {activeHorizon === "day" ? "Today" : "Current"}
      </button>
      {#if resolvedPeriod?.parentHorizon && resolvedPeriod.parentPeriodKey}
        <button
          type="button"
          class="j-nav-pill-btn zoom-out"
          title="Zoom out to {resolvedPeriod.parentHorizon} reflection ({resolvedPeriod.parentPeriodKey})"
          onclick={() =>
            void navigateTo(resolvedPeriod.parentHorizon!, resolvedPeriod.parentPeriodKey!)}
        >
          ↗ {resolvedPeriod.parentShortLabel}
        </button>
      {/if}
    </div>

    <div class="journal-actions">
      <span class="j-save-state" data-dirty={isDirty || undefined}>
        {#if isSaving}
          Saving…
        {:else if isDirty}
          Unsaved
        {:else if lastSavedLabel}
          ✓ {lastSavedLabel}
        {/if}
      </span>
      <button
        type="button"
        class="j-sec-btn j-drawer-toggle-btn"
        class:active={showEvidencePane}
        aria-expanded={showEvidencePane}
        aria-controls="journal-reference-drawer"
        title={showEvidencePane ? "Collapse reference drawer" : "Expand reference drawer"}
        onclick={() => setEvidenceDrawerOpen(!showEvidencePane)}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
          <line x1="15" y1="3" x2="15" y2="21"></line>
        </svg>
        <span>{showEvidencePane ? "Hide Reference" : "Reference"}</span>
      </button>
      {#if isEditing}
        <button
          type="button"
          class="j-sec-btn j-discard-btn"
          disabled={isSaving || !isDirty}
          title={workspace?.entry ? "Discard unsaved changes" : "Discard new diary draft"}
          onclick={discardDraft}
        >
          Discard
        </button>
        <button
          type="button"
          class="j-sec-btn"
          disabled={isSaving}
          title={isDirty ? "Save and switch to view mode" : "Switch to view mode"}
          onclick={() => void exitEditMode()}
        >
          View
        </button>
        <button
          type="button"
          class="j-primary-btn"
          disabled={isSaving || (!isDirty && Boolean(workspace?.entry))}
          title="Save entry (Ctrl+S / ⌘S)"
          onclick={() => void saveCurrentEntry()}
        >
          {isSaving ? "Saving…" : "Save"}
        </button>
      {:else}
        <button
          type="button"
          class="j-primary-btn"
          title="Edit reflection"
          onclick={enterEditMode}
        >
          Edit
        </button>
      {/if}
    </div>
  </header>

  <!-- Main Workspace: Center Editorial Writing Space + Collapsible Right Reference Drawer -->
  <div class="journal-workspace">
    <!-- Left/Center Pane: Editorial Writing Space -->
    <div class="journal-main-col">
      <div class="journal-editor-col">
      <div class="journal-editor-card">
        {#if dayLunarAlmanac}
          <div class="j-lunar-strip">
            <span>
              🌙 <strong>{dayLunarAlmanac.lunarShortLabel} ÂL</strong> · {dayLunarAlmanac.lunarMonthLabel} ({dayLunarAlmanac.monthLengthLabel}) · Năm {dayLunarAlmanac.canChiYear} · Ngày {dayLunarAlmanac.canChiDay} · Tiết {dayLunarAlmanac.tietKhi}
            </span>
            {#if dayLunarAlmanac.lunarHoliday}
              <span class="j-lunar-holiday">🏮 {dayLunarAlmanac.lunarHoliday}</span>
            {/if}
          </div>
        {/if}

        {#if isLoading && !workspace}
          <div class="j-loading-box">Loading {horizonMeta.label.toLowerCase()}…</div>
        {:else if !isEditing}
          {#if draftHeadline.trim() || selectedMood || draftBody.trim()}
            <div class="j-view-header">
              <div class="j-view-title-group">
                {#if selectedMood}
                  <span
                    class="j-view-mood"
                    title="{selectedMood.label} ({selectedMood.value}/5)"
                    aria-label="Mood: {selectedMood.label}"
                  >
                    {selectedMood.icon}
                  </span>
                {/if}
                {#if draftHeadline.trim()}
                  <h2 class="j-view-headline">{@html renderHeadlineHtml(draftHeadline)}</h2>
                {:else}
                  <span class="j-view-headline-muted">{horizonMeta.label} Reflection</span>
                {/if}
              </div>
              <div class="j-view-header-actions">
                <button
                  type="button"
                  class="j-template-btn j-ai-rewrite-btn"
                  disabled={!canAiRewrite}
                  title="Rewrite journal with AI"
                  onclick={openRewriteModal}
                >
                  ✨ AI Rewrite
                </button>
                <button
                  type="button"
                  class="j-template-btn"
                  onclick={enterEditMode}
                >
                  Edit
                </button>
              </div>
            </div>
          {/if}

          {#if !draftHeadline.trim() && !draftBody.trim() && selectedMood === null}
            <div class="j-empty-view">
              <p class="j-empty-view-text">
                No reflection recorded for this {horizonMeta.label.toLowerCase()} yet.
              </p>
              <div class="j-empty-view-actions">
                <button type="button" class="j-primary-btn" onclick={enterEditMode}>
                  Write Reflection
                </button>
                <button
                  type="button"
                  class="j-sec-btn"
                  onclick={() => {
                    insertGuidedTemplate()
                    enterEditMode()
                  }}
                >
                  + Guided Prompts
                </button>
              </div>
            </div>
          {:else if draftBody.trim()}
            {#if isRenderingPreview && !renderedBodyHtml}
              <div class="j-loading-box">Rendering…</div>
            {:else}
              <div class="j-view-body prose">
                {@html renderedBodyHtml}
              </div>
            {/if}
          {:else}
            <p class="j-empty-body-note">No reflection notes written yet.</p>
          {/if}
        {:else}
          <div class="j-meta-row">
            <MentionInput
              class="j-headline-input"
              bind:value={draftHeadline}
              bind:mentionedPersonIds={headlineMentionedIds}
              {people}
              oninput={() => notifyDirtyChange()}
              placeholder={horizonMeta.headlinePlaceholder}
              ariaLabel="Period headline or highlight"
            />

            <Popover bind:open={moodPickerOpen}>
              <PopoverTrigger
                class="j-mood-trigger"
                aria-label={selectedMood
                  ? `Energy and mood: ${selectedMood.label}. Change mood`
                  : "Select energy and mood"}
                title={selectedMood
                  ? `${selectedMood.label} (${selectedMood.value}/5)`
                  : "Select energy and mood"}
              >
                {#if selectedMood}
                  <span aria-hidden="true">{selectedMood.icon}</span>
                {:else}
                  <span class="j-mood-placeholder" aria-hidden="true">＋</span>
                {/if}
              </PopoverTrigger>
              <PopoverContent
                class="j-mood-popover"
                side="bottom"
                align="end"
                sideOffset={6}
                collisionPadding={12}
              >
                <PopoverTitle class="j-mood-popover-title">Energy &amp; mood</PopoverTitle>
                <div class="j-mood-options" role="group" aria-label="Energy and mood level">
                  {#each MOOD_OPTIONS as m (m.value)}
                    <button
                      type="button"
                      class="j-mood-option"
                      class:active={draftMood === m.value}
                      aria-pressed={draftMood === m.value}
                      aria-label="{m.label} ({m.value}/5)"
                      title="{m.label} ({m.value}/5)"
                      onclick={() => {
                        draftMood = m.value
                        moodPickerOpen = false
                        notifyDirtyChange()
                      }}
                    >
                      <span aria-hidden="true">{m.icon}</span>
                    </button>
                  {/each}
                </div>
                {#if draftMood !== null}
                  <button
                    type="button"
                    class="j-mood-clear"
                    onclick={() => {
                      draftMood = null
                      moodPickerOpen = false
                      notifyDirtyChange()
                    }}
                  >
                    Clear mood
                  </button>
                {/if}
              </PopoverContent>
            </Popover>
          </div>

          <div class="j-editor-toolbar">
            <span class="j-editor-hint">{horizonMeta.label} Reflection</span>
            <div class="j-editor-toolbar-actions">
              <button
                type="button"
                class="j-template-btn j-ai-rewrite-btn"
                disabled={!canAiRewrite}
                title="Rewrite journal with AI"
                onclick={openRewriteModal}
              >
                ✨ AI Rewrite
              </button>
              <button
                type="button"
                class="j-template-btn"
                title="Insert guided reflection prompts for {horizonMeta.label}"
                onclick={insertGuidedTemplate}
              >
                + Guided Prompts
              </button>
            </div>
          </div>

          {#if EditorComponent}
            <div class="j-markdown-editor-host" bind:this={journalEditorHost}>
              <EditorComponent
                bind:this={journalEditor}
                bind:value={draftBody}
                placeholder={horizonMeta.editorPlaceholder}
                minHeight="400px"
                features={FULL_EDITOR_FEATURES}
                adapter={editorAttachmentAdapter}
                render={journalPreviewRenderer}
                sanitize={fullEditorSanitizer}
                embedProviders={SITE_EMBED_PROVIDERS}
                onNotice={notifyEditorNotice}
                deferCleanup={true}
                {people}
                onMentionSelect={() => notifyDirtyChange()}
              />
            </div>
          {:else}
            <div class="j-loading-box">Loading editor…</div>
          {/if}
        {/if}
      </div>

      <!-- Recent Entries Archive Bar -->
      {#if recentEntries.length > 0}
        <section class="j-recent-card" aria-label="Recent {horizonMeta.label} entries">
          <h3 class="j-section-eyebrow">Recent {horizonMeta.label} Entries</h3>
          <div class="j-recent-chips">
            {#each recentEntries as item (item.id)}
              {@const moodMeta = getMoodMeta(item.mood)}
              <button
                type="button"
                class="j-recent-chip"
                class:active={item.periodKey === activePeriodKey && item.horizon === activeHorizon}
                onclick={() => void navigateTo(item.horizon, item.periodKey)}
              >
                <span class="j-recent-key">{item.periodKey}</span>
                {#if moodMeta}
                  <span aria-hidden="true">{moodMeta.icon}</span>
                {/if}
                {#if item.headline}
                  <span class="j-recent-hl">{item.headline}</span>
                {/if}
              </button>
            {/each}
          </div>
        </section>
      {/if}
      </div>
    </div>

    {#if showEvidencePane}
      <button
        type="button"
        class="jdrawer-backdrop"
        aria-label="Close reference drawer"
        onclick={() => setEvidenceDrawerOpen(false)}
      ></button>
    {/if}

    <!-- Right Drawer: Collapsible Reference & Period Evidence -->
    <aside
      id="journal-reference-drawer"
      class="journal-right-drawer"
      class:collapsed={!showEvidencePane}
      aria-label="Reference and period evidence"
      aria-hidden={!showEvidencePane}
    >
      <div class="jdrawer-header">
        <div class="jdrawer-title-group">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
            <line x1="15" y1="3" x2="15" y2="21"></line>
          </svg>
          <span class="jdrawer-title">Reference</span>
        </div>
        <button
          type="button"
          class="jdrawer-collapse-btn"
          title="Collapse reference drawer"
          aria-label="Collapse reference drawer"
          onclick={() => setEvidenceDrawerOpen(false)}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="13 17 18 12 13 7"></polyline>
            <polyline points="6 17 11 12 6 7"></polyline>
          </svg>
        </button>
      </div>

      <div class="jdrawer-body">
        {#snippet evChevron(collapsed: boolean)}
          <svg
            class="ev-chevron"
            data-collapsed={collapsed ? "true" : undefined}
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <polyline points="18 15 12 9 6 15"></polyline>
          </svg>
        {/snippet}

        <!-- Past Echoes ("On This Period") -->
        {#if workspace && workspace.pastEchoes.length > 0}
          <section class="ev-card ev-echo-card">
            <div class="ev-group-header">
              <h3 class="ev-group-heading">
                <button
                  type="button"
                  class="ev-section-toggle"
                  aria-expanded={!collapsedSections.echoes}
                  onclick={() => toggleEvidenceSection("echoes")}
                >
                  <span class="j-section-eyebrow">🕰️ On This Period</span>
                  {@render evChevron(!!collapsedSections.echoes)}
                </button>
              </h3>
            </div>
            {#if !collapsedSections.echoes}
              <div class="ev-group-body">
                {#each workspace.pastEchoes as echo (echo.entry.id)}
                  <div class="ev-echo-item">
                    <div class="ev-echo-head">
                      <span class="ev-echo-label">{echo.label} · {echo.entry.periodKey}</span>
                      <button
                        type="button"
                        class="ev-mini-link"
                        onclick={() => void navigateTo(echo.entry.horizon, echo.entry.periodKey)}
                      >
                        Open ↗
                      </button>
                    </div>
                    {#if echo.entry.headline}
                      <div class="ev-echo-hl">“{echo.entry.headline}”</div>
                    {/if}
                    {#if echo.entry.body}
                      <p class="ev-echo-snippet">{echo.entry.body.slice(0, 160)}{echo.entry.body.length > 160 ? "…" : ""}</p>
                    {/if}
                  </div>
                {/each}
              </div>
            {/if}
          </section>
        {/if}

        <!-- Child Reflections Rollup (Telescoping) -->
        {#if resolvedPeriod?.childHorizon}
          <section class="ev-card">
            <div class="ev-group-header">
              <h3 class="ev-group-heading">
                <button
                  type="button"
                  class="ev-section-toggle"
                  aria-expanded={!collapsedSections.rollup}
                  onclick={() => toggleEvidenceSection("rollup")}
                >
                  <span class="j-section-eyebrow">
                    {JOURNAL_HORIZON_META[resolvedPeriod.childHorizon].label} Rollup
                    ({workspace?.childEntries.length ?? 0})
                  </span>
                  {@render evChevron(!!collapsedSections.rollup)}
                </button>
              </h3>
              {#if workspace && workspace.moodSummary.averageMood !== null}
                <span class="ev-mood-avg">
                  Avg Energy: {workspace.moodSummary.averageMood}/5 ({workspace.moodSummary.count}d)
                </span>
              {/if}
            </div>

            {#if !collapsedSections.rollup}
              <div class="ev-group-body">
                {#if !workspace || workspace.childEntries.length === 0}
                  <p class="ev-empty">
                    No {JOURNAL_HORIZON_META[resolvedPeriod.childHorizon].label.toLowerCase()} entries recorded in this period yet.
                  </p>
                {:else}
                  <div class="ev-list">
                    {#each workspace.childEntries as child (child.id)}
                      {@const moodMeta = getMoodMeta(child.mood)}
                      <div class="ev-child-row">
                        <button
                          type="button"
                          class="ev-child-main"
                          onclick={() => void navigateTo(child.horizon, child.periodKey)}
                        >
                          <span class="ev-child-top">
                            <strong>{child.periodKey}</strong>
                            {#if moodMeta}
                              <span title={moodMeta.label}>{moodMeta.icon}</span>
                            {/if}
                          </span>
                          <span class="ev-child-text">
                            {child.headline || child.body.slice(0, 100) || "(empty)"}
                          </span>
                        </button>
                        <button
                          type="button"
                          class="ev-quote-btn"
                          title="Quote highlight into current reflection"
                          onclick={() => quoteChildHighlight(child)}
                        >
                          + Quote
                        </button>
                      </div>
                    {/each}
                  </div>
                {/if}

                {#if workspace && workspace.secondaryChildEntries.length > 0}
                  <div class="ev-secondary-block">
                    <span class="ev-sub-heading">
                      {activeHorizon === "month" ? "Daily Highlights" : "Monthly Highlights"} ({workspace.secondaryChildEntries.length})
                    </span>
                    <div class="ev-secondary-chips">
                      {#each workspace.secondaryChildEntries.slice(0, 12) as sec (sec.id)}
                        <button
                          type="button"
                          class="ev-sec-chip"
                          onclick={() => void navigateTo(sec.horizon, sec.periodKey)}
                        >
                          <strong>{sec.periodKey.slice(5)}</strong>
                          {#if sec.headline}
                            <span>{sec.headline}</span>
                          {/if}
                        </button>
                      {/each}
                    </div>
                  </div>
                {/if}
              </div>
            {/if}
          </section>
        {/if}

        <!-- Active Goals Check-in Compass -->
        {#if workspace && workspace.activeGoals.length > 0}
          <section class="ev-card">
            <div class="ev-group-header">
              <h3 class="ev-group-heading">
                <button
                  type="button"
                  class="ev-section-toggle"
                  aria-expanded={!collapsedSections.goals}
                  onclick={() => toggleEvidenceSection("goals")}
                >
                  <span class="j-section-eyebrow">
                    🎯 Active Goals Check-in ({workspace.activeGoals.length})
                  </span>
                  {@render evChevron(!!collapsedSections.goals)}
                </button>
              </h3>
            </div>
            {#if !collapsedSections.goals}
              <div class="ev-group-body">
                <div class="ev-list">
                  {#each workspace.activeGoals as goal (goal.id)}
                    {@const pct = computeGoalProgressPercent(goal)}
                    <div class="ev-goal-card">
                      <div class="ev-goal-top">
                        <button
                          type="button"
                          class="ev-goal-title"
                          onclick={() => onOpenGoal?.(goal.id)}
                        >
                          {goal.title}
                        </button>
                        <span class="ev-goal-pct">{pct}%</span>
                      </div>
                      <div class="ev-goal-bar">
                        <div class="ev-goal-bar-fill" style:width={`${pct}%`}></div>
                      </div>
                      <div class="ev-goal-bottom">
                        <span class="ev-plain-sub">
                          {goal.currentValue}/{goal.targetValue} {goal.unit} · {GOAL_STATUS_META[goal.status].label}
                        </span>
                        <div class="ev-goal-btns">
                          <button
                            type="button"
                            class="ev-quote-btn"
                            onclick={() => insertGoalToken(goal.slugKey)}
                          >
                            + ^{goal.slugKey}
                          </button>
                          <button
                            type="button"
                            class="ev-quote-btn accent"
                            onclick={() => toggleGoalCheckin(goal)}
                          >
                            Check-in
                          </button>
                        </div>
                      </div>

                      {#if activeCheckinGoalId === goal.id}
                        <div class="ev-goal-checkin-form">
                          <div class="ev-gc-row">
                            <input type="number" min="0" class="ev-gc-num" bind:value={checkinValue} />
                            <span class="ev-plain-sub">/ {goal.targetValue} {goal.unit}</span>
                            <select class="ev-gc-select" bind:value={checkinStatus}>
                              {#each GOAL_STATUSES as st (st)}
                                <option value={st}>{GOAL_STATUS_META[st].label}</option>
                              {/each}
                            </select>
                          </div>
                          <input
                            type="text"
                            class="ev-gc-note"
                            bind:value={checkinNote}
                            placeholder="1-line progress note (also logs into this reflection)"
                          />
                          <div class="ev-gc-actions">
                            <button
                              type="button"
                              class="ev-quote-btn"
                              onclick={() => (activeCheckinGoalId = null)}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              class="ev-coach-btn"
                              disabled={isSavingGoalCheckin}
                              onclick={() => void saveReflectionGoalCheckin(goal)}
                            >
                              {isSavingGoalCheckin ? "Saving…" : "Save Check-in"}
                            </button>
                          </div>
                        </div>
                      {/if}
                    </div>
                  {/each}
                </div>
              </div>
            {/if}
          </section>
        {/if}

        <!-- Relationships & Meetings -->
        <section class="ev-card">
          <div class="ev-group-header">
            <h3 class="ev-group-heading">
              <button
                type="button"
                class="ev-section-toggle"
                aria-expanded={!collapsedSections.people}
                onclick={() => toggleEvidenceSection("people")}
              >
                <span class="j-section-eyebrow">
                  👥 People & Schedule ({workspace?.relationshipsSummary.mrs.length ?? 0} MRs · {workspace?.relationshipsSummary.events.length ?? 0} Events)
                </span>
                {@render evChevron(!!collapsedSections.people)}
              </button>
            </h3>
          </div>

          {#if !collapsedSections.people}
            <div class="ev-group-body">
              {#if workspace && workspace.relationshipsSummary.peopleMet.length > 0}
                <div class="ev-people-pills">
                  {#each workspace.relationshipsSummary.peopleMet as person (person.id)}
                    <button
                      type="button"
                      class="ev-person-pill"
                      onclick={() => onOpenPerson(person.id)}
                    >
                      <span class="ev-avatar-xs">
                        {#if person.avatarUrl}
                          <img src={person.avatarUrl} alt={person.name} />
                        {:else}
                          {getInitials(person.name)}
                        {/if}
                      </span>
                      <span>{person.name}</span>
                    </button>
                  {/each}
                </div>
              {/if}

              {#if workspace && (workspace.relationshipsSummary.mrs.length > 0 || workspace.relationshipsSummary.events.length > 0)}
                <div class="ev-list">
                  {#each workspace.relationshipsSummary.mrs.slice(0, 8) as mr (mr.id)}
                    <div class="ev-plain-row">
                      <span>🤝</span>
                      <span class="ev-plain-text">
                        <strong>{mr.title}</strong>
                        <span class="ev-plain-sub">
                          {mr.dateStr}{mr.startTime ? ` · ${mr.startTime}` : ""} · {MR_STATUS_META[mr.mrStatus].label}
                        </span>
                      </span>
                    </div>
                  {/each}
                  {#each workspace.relationshipsSummary.events.slice(0, 6) as ev (`${ev.source}-${ev.dateStr}-${ev.title}`)}
                    <div class="ev-plain-row">
                      <span>{ev.source === "birthday" ? "🎂" : "📅"}</span>
                      <span class="ev-plain-text">
                        <strong>{ev.title}</strong>
                        <span class="ev-plain-sub">
                          {ev.dateStr}{ev.lunarBadge ? ` · 🌙 ${ev.lunarBadge}` : ""}
                        </span>
                      </span>
                    </div>
                  {/each}
                </div>
              {:else}
                <p class="ev-empty">No MRs, events, or birthdays logged in this period.</p>
              {/if}
            </div>
          {/if}
        </section>

        <!-- Completed Tasks & Notes Captured -->
        <section class="ev-card">
          <div class="ev-group-header">
            <h3 class="ev-group-heading">
              <button
                type="button"
                class="ev-section-toggle"
                aria-expanded={!collapsedSections.tasks}
                onclick={() => toggleEvidenceSection("tasks")}
              >
                <span class="j-section-eyebrow">
                  ☑️ Tasks & Notes ({workspace?.notesSummary.completedTasksCount ?? 0} done · {workspace?.notesSummary.capturedNotes.length ?? 0} notes)
                </span>
                {@render evChevron(!!collapsedSections.tasks)}
              </button>
            </h3>
          </div>

          {#if !collapsedSections.tasks}
            <div class="ev-group-body">
              {#if workspace && workspace.notesSummary.completedTasks.length > 0}
                <div class="ev-sub-heading">Completed Tasks</div>
                <div class="ev-list">
                  {#each workspace.notesSummary.completedTasks.slice(0, 8) as task (task.id)}
                    <button type="button" class="ev-memo-row" onclick={() => onOpenMemo(task.id)}>
                      <span>✓</span>
                      <span class="ev-memo-text">{task.preview}</span>
                    </button>
                  {/each}
                </div>
              {/if}

              {#if workspace && workspace.notesSummary.capturedNotes.length > 0}
                <div class="ev-sub-heading">Notes Captured</div>
                <div class="ev-list">
                  {#each workspace.notesSummary.capturedNotes.slice(0, 8) as note (note.id)}
                    <button type="button" class="ev-memo-row" onclick={() => onOpenMemo(note.id)}>
                      <span>{note.isPinned ? "📌" : "📝"}</span>
                      <span class="ev-memo-text">{note.preview}</span>
                    </button>
                  {/each}
                </div>
              {:else if !workspace || workspace.notesSummary.completedTasks.length === 0}
                <p class="ev-empty">No notes or completed tasks in this window.</p>
              {/if}
            </div>
          {/if}
        </section>

        <!-- AI Reflection Coach -->
        <section class="ev-card ev-coach-card">
          <div class="ev-group-header">
            <h3 class="ev-group-heading">
              <button
                type="button"
                class="ev-section-toggle"
                aria-expanded={!collapsedSections.coach}
                onclick={() => toggleEvidenceSection("coach")}
              >
                <span class="j-section-eyebrow">✨ AI Reflection Coach</span>
                {@render evChevron(!!collapsedSections.coach)}
              </button>
            </h3>
            <button
              type="button"
              class="ev-coach-btn"
              disabled={isCoachLoading}
              onclick={() => void handleAskCoach()}
            >
              {isCoachLoading ? "Thinking…" : "Ask 3 Questions"}
            </button>
          </div>

          {#if !collapsedSections.coach}
            <div class="ev-group-body">
              {#if coachError}
                <p class="ev-coach-error" role="status">{coachError}</p>
                {#if coachNeedsConsent}
                  <a class="ev-coach-settings" href="/notes/settings?section=ai">Open AI settings</a>
                {/if}
              {:else if coachPatterns.length > 0 || coachQuestions.length > 0}
                {#if coachPatterns.length > 0}
                  <ul class="ev-coach-patterns">
                    {#each coachPatterns as pat (pat)}
                      <li>{pat}</li>
                    {/each}
                  </ul>
                {/if}
                {#if coachQuestions.length > 0}
                  <div class="ev-coach-questions">
                    {#each coachQuestions as q (q)}
                      <div class="ev-coach-q-row">
                        <span>{q}</span>
                        <button
                          type="button"
                          class="ev-quote-btn"
                          onclick={() => insertCoachQuestion(q)}
                        >
                          + Answer
                        </button>
                      </div>
                    {/each}
                  </div>
                {/if}
              {:else}
                <p class="ev-empty">
                  Spots patterns across your highlights, meetings, and tasks — and suggests 3 reflection questions without writing for you.
                </p>
              {/if}
            </div>
          {/if}
        </section>
      </div>
    </aside>
  </div>
</section>

{#if rewriteModalOpen}
  <JournalRewriteModal
    horizon={activeHorizon}
    periodKey={activePeriodKey}
    currentHeadline={draftHeadline}
    currentBody={draftBody}
    {isEditing}
    onclose={() => {
      rewriteModalOpen = false
    }}
    onapply={handleApplyRewrite}
  />
{/if}

<style>
  .journal-shell {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .journal-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    flex-shrink: 0;
    padding: 0.65rem 1rem;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface);
    z-index: 10;
  }

  :global(html[data-theme="dark"]) .journal-topbar,
  :global(html.dark) .journal-topbar {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.09);
  }

  .journal-horizons {
    display: inline-flex;
    padding: 0.2rem;
    border-radius: 6px;
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
  }

  :global(html[data-theme="dark"]) .journal-horizons,
  :global(html.dark) .journal-horizons {
    background: #27272a;
    border-color: rgba(255, 255, 255, 0.1);
  }

  .j-horizon-btn {
    border: none;
    border-radius: 6px;
    padding: 0.34rem 0.65rem;
    font-size: 0.78rem;
    font-weight: 600;
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
  }

  .j-horizon-btn.active {
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }

  :global(html[data-theme="dark"]) .j-horizon-btn.active,
  :global(html.dark) .j-horizon-btn.active {
    background: #18181b;
    color: #f8fafc;
  }

  .journal-period-nav {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .j-period-title-block {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 170px;
    text-align: center;
  }

  .j-period-title {
    font-size: 0.92rem;
    font-weight: 700;
    line-height: 1.2;
  }

  .j-period-sub {
    font-size: 0.72rem;
    color: var(--color-secondary);
  }

  .j-nav-icon-btn,
  .j-nav-pill-btn,
  .j-sec-btn,
  .j-primary-btn {
    height: 32px;
    border-radius: 5px;
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
  }

  .j-nav-icon-btn {
    width: 32px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 1.05rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .j-nav-pill-btn,
  .j-sec-btn {
    padding: 0 0.65rem;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
  }

  .j-nav-pill-btn.zoom-out {
    border-color: color-mix(in srgb, var(--color-tertiary) 40%, transparent);
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  .j-nav-pill-btn:disabled,
  .j-sec-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .j-discard-btn:hover:not(:disabled) {
    color: #dc2626;
    border-color: color-mix(in srgb, #dc2626 40%, var(--color-border));
  }

  :global(html[data-theme="dark"]) .j-discard-btn:hover:not(:disabled),
  :global(html.dark) .j-discard-btn:hover:not(:disabled) {
    color: #f87171;
    border-color: color-mix(in srgb, #f87171 45%, rgba(255, 255, 255, 0.12));
  }

  :global(html[data-theme="dark"]) .j-nav-icon-btn,
  :global(html[data-theme="dark"]) .j-nav-pill-btn,
  :global(html[data-theme="dark"]) .j-sec-btn,
  :global(html.dark) .j-nav-icon-btn,
  :global(html.dark) .j-nav-pill-btn,
  :global(html.dark) .j-sec-btn {
    background: #27272a;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .j-primary-btn {
    padding: 0 0.9rem;
    border: none;
    background: var(--color-tertiary);
    color: var(--color-on-primary, #ffffff);
  }

  .j-primary-btn:hover:not(:disabled) {
    background: var(--color-tertiary-hover);
  }

  .j-primary-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .journal-actions {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .j-save-state {
    font-size: 0.74rem;
    font-weight: 600;
    color: var(--color-secondary);
  }

  .j-save-state[data-dirty="true"] {
    color: var(--color-tertiary);
  }

  .j-drawer-toggle-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .j-drawer-toggle-btn.active {
    color: var(--color-tertiary);
    border-color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
  }

  /* Split Workspace: Center Editor + Collapsible Right Reference Drawer */
  .journal-workspace {
    display: flex;
    flex: 1;
    min-height: 0;
    width: 100%;
    position: relative;
    overflow: hidden;
  }

  .journal-main-col {
    flex: 1;
    min-width: 0;
    height: 100%;
    overflow-y: auto;
    scrollbar-width: thin;
    padding: 1rem 1.25rem 3.5rem;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .journal-editor-col {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    width: 100%;
    max-width: 860px;
    min-width: 0;
  }

  .jdrawer-backdrop {
    display: none;
  }

  .journal-right-drawer {
    width: 400px;
    flex-shrink: 0;
    height: 100%;
    border-left: 1px solid var(--color-border);
    background: var(--color-surface);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-sizing: border-box;
    z-index: 20;
    transition:
      width 0.25s cubic-bezier(0.16, 1, 0.3, 1),
      opacity 0.2s ease,
      transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
  }

  .journal-right-drawer.collapsed {
    width: 0 !important;
    min-width: 0 !important;
    border-left: none !important;
    overflow: hidden !important;
    opacity: 0 !important;
    pointer-events: none !important;
    visibility: hidden !important;
  }

  :global(html[data-theme="dark"]) .journal-right-drawer,
  :global(html.dark) .journal-right-drawer {
    background: #18181b;
    border-left-color: rgba(255, 255, 255, 0.09);
  }

  .jdrawer-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.65rem 0.9rem;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface);
    flex-shrink: 0;
  }

  :global(html[data-theme="dark"]) .jdrawer-header,
  :global(html.dark) .jdrawer-header {
    background: #18181b;
    border-bottom-color: rgba(255, 255, 255, 0.09);
  }

  .jdrawer-title-group {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--color-primary);
  }

  .jdrawer-title {
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }

  .jdrawer-collapse-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border-radius: 5px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .jdrawer-collapse-btn:hover {
    background: var(--color-surface-hover);
    color: var(--color-primary);
  }

  .jdrawer-body {
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: thin;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0;
  }

  .ev-group-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    background: var(--color-surface-subtle, #faf8f4);
    transition: background-color 0.15s ease;
  }

  .ev-group-header:has(.ev-section-toggle:hover) {
    background: var(--color-surface-hover);
  }

  :global(html[data-theme="dark"]) .ev-group-header,
  :global(html.dark) .ev-group-header {
    background: #1f1f24;
  }

  :global(html[data-theme="dark"]) .ev-group-header:has(.ev-section-toggle:hover),
  :global(html.dark) .ev-group-header:has(.ev-section-toggle:hover) {
    background: #27272d;
  }

  .ev-group-header > :not(.ev-group-heading) {
    margin-right: 0.75rem;
    flex-shrink: 0;
  }

  .ev-group-heading {
    margin: 0;
    flex: 1;
    min-width: 0;
    display: flex;
  }

  .ev-section-toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    width: 100%;
    min-width: 0;
    padding: 0.6rem 0.85rem;
    border: none;
    background: transparent;
    color: inherit;
    text-align: left;
    white-space: normal;
    cursor: pointer;
  }

  .ev-section-toggle .j-section-eyebrow {
    color: var(--color-primary);
    font-weight: 700;
  }

  .ev-section-toggle:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: -2px;
  }

  .ev-chevron {
    color: var(--color-secondary);
    transition: transform 0.18s ease, color 0.15s ease;
    flex-shrink: 0;
  }

  .ev-section-toggle:hover .ev-chevron {
    color: var(--color-primary);
  }

  .ev-chevron[data-collapsed="true"] {
    transform: rotate(180deg);
  }

  @media (prefers-reduced-motion: reduce) {
    .ev-chevron {
      transition: none;
    }
  }

  .journal-editor-card,
  .j-recent-card {
    min-width: 0;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    background: var(--color-surface);
    padding: 1rem 1.1rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  :global(html[data-theme="dark"]) .journal-editor-card,
  :global(html[data-theme="dark"]) .j-recent-card,
  :global(html.dark) .journal-editor-card,
  :global(html.dark) .j-recent-card {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.09);
  }

  .j-lunar-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
    font-size: 0.76rem;
    color: var(--color-secondary);
    padding: 0.45rem 0.65rem;
    border-radius: 6px;
    background: var(--color-surface-subtle, #faf8f4);
  }

  :global(html[data-theme="dark"]) .j-lunar-strip,
  :global(html.dark) .j-lunar-strip {
    background: #222226;
  }

  .j-lunar-holiday {
    font-weight: 700;
    color: var(--color-tertiary);
  }

  .j-meta-row {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  :global(.j-headline-input) {
    flex: 1;
    min-width: 220px;
    height: 40px;
    padding: 0 0.75rem;
    border-radius: 6px;
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface-subtle, #faf8f4);
    color: var(--color-primary);
    font-size: 0.94rem;
    font-weight: 600;
    font-family: inherit;
  }

  :global(html[data-theme="dark"] .j-headline-input),
  :global(html.dark .j-headline-input) {
    background: #222226;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.14);
  }

  :global(.j-mood-trigger) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    width: 34px;
    height: 34px;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 1rem;
    line-height: 1;
    cursor: pointer;
  }

  :global(.j-mood-trigger:hover),
  :global(.j-mood-trigger:active) {
    transform: none;
    filter: none;
    opacity: 1;
    border-color: var(--color-border-strong);
    background: var(--color-surface-hover);
  }

  :global(.j-mood-trigger[aria-expanded="true"]) {
    border-color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
  }

  .j-mood-placeholder {
    color: var(--color-secondary);
    font-size: 1.1rem;
  }

  :global(.j-mood-popover) {
    width: max-content;
    padding: 0.65rem;
    border-radius: 8px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: var(--shadow-modal);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  :global(.j-mood-popover-title) {
    margin: 0;
    font-size: 0.78rem;
    font-weight: 700;
  }

  .j-mood-options {
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }

  .j-mood-option {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 38px;
    height: 38px;
    padding: 0;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    color: var(--color-primary);
    font-size: 1.05rem;
    line-height: 1;
    cursor: pointer;
  }

  .j-mood-option:hover,
  .j-mood-option:active,
  button.j-mood-option:hover,
  button.j-mood-option:active {
    transform: none;
    filter: none;
    opacity: 1;
    border-color: var(--color-border-strong);
    background: var(--color-surface-hover);
  }

  .j-mood-option.active {
    border-color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
  }

  .j-mood-clear {
    align-self: flex-start;
    padding: 0;
    border: none;
    background: none;
    color: var(--color-secondary);
    font-size: 0.72rem;
    text-decoration: underline;
    cursor: pointer;
  }

  .j-mood-clear:hover,
  .j-mood-clear:active,
  button.j-mood-clear:hover,
  button.j-mood-clear:active {
    transform: none;
    filter: none;
    opacity: 1;
    color: var(--color-primary);
    background: none;
  }

  .j-editor-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .j-editor-hint {
    font-size: 0.75rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary);
  }

  .j-template-btn {
    padding: 0.28rem 0.6rem;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-primary);
    font-size: 0.77rem;
    font-weight: 600;
    cursor: pointer;
  }

  .j-template-btn:hover {
    background: var(--color-surface-hover);
  }

  .j-template-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .j-view-header-actions,
  .j-editor-toolbar-actions {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    flex-shrink: 0;
  }

  .j-ai-rewrite-btn {
    border-color: color-mix(in srgb, var(--color-accent) 45%, var(--color-border));
    color: var(--color-accent);
  }

  .j-ai-rewrite-btn:hover:not(:disabled) {
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  }

  .j-markdown-editor-host {
    min-width: 0;
  }

  .j-view-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--color-border);
  }

  .j-view-title-group {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
    flex: 1;
  }

  .j-view-mood {
    font-size: 1.25rem;
    line-height: 1;
    flex-shrink: 0;
  }

  .j-view-headline {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 700;
    line-height: 1.35;
    color: var(--color-primary);
  }

  .j-view-headline-muted {
    font-size: 0.92rem;
    font-weight: 600;
    color: var(--color-secondary);
  }

  .j-view-body {
    min-width: 0;
    padding: 0.25rem 0;
    font-size: 0.95rem;
  }

  .j-empty-view {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 0.85rem;
    padding: 3rem 1rem;
  }

  .j-empty-view-text {
    margin: 0;
    font-size: 0.9rem;
    color: var(--color-secondary);
  }

  .j-empty-view-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    justify-content: center;
  }

  .j-empty-body-note {
    margin: 0;
    padding: 1rem 0;
    font-size: 0.88rem;
    color: var(--color-secondary);
    font-style: italic;
  }

  .j-loading-box {
    color: var(--color-secondary);
    font-size: 0.86rem;
    padding: 1rem 0;
  }

  /* Recent Entries */
  .j-section-eyebrow {
    margin: 0;
    font-size: 0.73rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary);
  }

  .j-recent-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .j-recent-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    max-width: 240px;
    padding: 0.28rem 0.6rem;
    border-radius: 4px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle, #faf8f4);
    color: var(--color-primary);
    font-size: 0.75rem;
    cursor: pointer;
  }

  .j-recent-chip.active {
    border-color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  :global(html[data-theme="dark"]) .j-recent-chip,
  :global(html.dark) .j-recent-chip {
    background: #222226;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.1);
  }

  .j-recent-key {
    font-weight: 700;
    flex-shrink: 0;
  }

  .j-recent-hl {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    opacity: 0.85;
  }

  /* Evidence Sections (flush edge-to-edge) */
  .ev-card {
    min-width: 0;
    display: flex;
    flex-direction: column;
    border-bottom: 1px solid var(--color-border);
    background: transparent;
  }

  :global(html[data-theme="dark"]) .ev-card,
  :global(html.dark) .ev-card {
    border-bottom-color: rgba(255, 255, 255, 0.09);
  }

  .ev-group-body {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.65rem 0.85rem 0.75rem;
    border-top: 1px solid var(--color-border);
  }

  :global(html[data-theme="dark"]) .ev-group-body,
  :global(html.dark) .ev-group-body {
    border-top-color: rgba(255, 255, 255, 0.08);
  }

  .ev-mood-avg {
    font-size: 0.72rem;
    font-weight: 700;
    padding: 0.1rem 0.48rem;
    border-radius: 4px;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  .ev-empty {
    margin: 0;
    font-size: 0.79rem;
    color: var(--color-secondary);
    line-height: 1.45;
  }

  .ev-list {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    min-width: 0;
  }

  .ev-child-row {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
    padding: 0.45rem 0.55rem;
    border-radius: 6px;
    background: var(--color-surface-subtle, #faf8f4);
    border: 1px solid var(--color-border);
  }

  :global(html[data-theme="dark"]) .ev-child-row,
  :global(html.dark) .ev-child-row {
    background: #222226;
    border-color: rgba(255, 255, 255, 0.08);
  }

  .ev-child-main {
    flex: 1;
    min-width: 0;
    border: none;
    background: transparent;
    color: inherit;
    text-align: left;
    white-space: normal;
    padding: 0;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .ev-child-top {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.75rem;
  }

  .ev-child-text {
    font-size: 0.79rem;
    color: var(--color-secondary);
    line-height: 1.35;
    overflow-wrap: anywhere;
    word-break: break-word;
  }

  .ev-quote-btn {
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-secondary);
    border-radius: 6px;
    padding: 0.18rem 0.45rem;
    font-size: 0.7rem;
    font-weight: 600;
    cursor: pointer;
    flex-shrink: 0;
  }

  .ev-quote-btn:hover,
  .ev-quote-btn.accent {
    color: var(--color-tertiary);
    border-color: var(--color-tertiary);
  }

  .ev-goal-card {
    padding: 0.5rem 0.6rem;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle, #faf8f4);
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  :global(html[data-theme="dark"]) .ev-goal-card,
  :global(html.dark) .ev-goal-card {
    background: #222226;
    border-color: rgba(255, 255, 255, 0.08);
  }

  .ev-goal-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
  }

  .ev-goal-title {
    flex: 1;
    min-width: 0;
    border: none;
    background: transparent;
    padding: 0;
    color: var(--color-primary);
    font-size: 0.81rem;
    font-weight: 700;
    text-align: left;
    white-space: normal;
    overflow-wrap: anywhere;
    cursor: pointer;
  }

  .ev-goal-title:hover {
    color: var(--color-tertiary);
  }

  .ev-goal-pct {
    font-size: 0.74rem;
    font-weight: 800;
    color: var(--color-tertiary);
    flex-shrink: 0;
  }

  .ev-goal-bar {
    height: 5px;
    border-radius: 9999px;
    background: var(--color-neutral);
    overflow: hidden;
  }

  .ev-goal-bar-fill {
    height: 100%;
    border-radius: 9999px;
    background: var(--color-tertiary);
  }

  .ev-goal-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .ev-goal-btns {
    display: inline-flex;
    gap: 0.25rem;
  }

  .ev-goal-checkin-form {
    padding-top: 0.4rem;
    border-top: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .ev-gc-row {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
  }

  .ev-gc-num,
  .ev-gc-select,
  .ev-gc-note {
    padding: 0.24rem 0.45rem;
    border-radius: 6px;
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.76rem;
    font-family: inherit;
  }

  .ev-gc-num {
    width: 68px;
  }

  .ev-gc-note {
    width: 100%;
    box-sizing: border-box;
  }

  .ev-gc-actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.35rem;
  }

  .ev-secondary-block {
    padding-top: 0.35rem;
    border-top: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .ev-sub-heading {
    font-size: 0.71rem;
    font-weight: 700;
    color: var(--color-secondary);
  }

  .ev-secondary-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .ev-sec-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    max-width: 100%;
    padding: 0.18rem 0.45rem;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-primary);
    font-size: 0.72rem;
    cursor: pointer;
  }

  .ev-sec-chip span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 160px;
  }

  .ev-echo-card .ev-group-header {
    background: color-mix(in srgb, var(--color-tertiary) 7%, var(--color-surface-subtle, #faf8f4));
  }

  :global(html[data-theme="dark"]) .ev-echo-card .ev-group-header,
  :global(html.dark) .ev-echo-card .ev-group-header {
    background: color-mix(in srgb, var(--color-tertiary) 10%, #1f1f24);
  }

  .ev-echo-item {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .ev-echo-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.74rem;
    font-weight: 700;
    color: var(--color-tertiary);
  }

  .ev-mini-link {
    border: none;
    background: transparent;
    color: var(--color-tertiary);
    font-size: 0.73rem;
    font-weight: 600;
    cursor: pointer;
    padding: 0;
  }

  .ev-echo-hl {
    font-size: 0.84rem;
    font-weight: 700;
  }

  .ev-echo-snippet {
    margin: 0;
    font-size: 0.78rem;
    color: var(--color-secondary);
    line-height: 1.4;
  }

  .ev-people-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .ev-person-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.2rem 0.55rem 0.2rem 0.25rem;
    border-radius: 4px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle, #faf8f4);
    color: var(--color-primary);
    font-size: 0.76rem;
    font-weight: 600;
    cursor: pointer;
  }

  .ev-avatar-xs {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    overflow: hidden;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.62rem;
    font-weight: 700;
    background: var(--color-neutral);
    color: var(--color-secondary);
  }

  .ev-avatar-xs img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .ev-plain-row {
    display: flex;
    align-items: flex-start;
    gap: 0.45rem;
    font-size: 0.78rem;
  }

  .ev-plain-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .ev-plain-sub {
    font-size: 0.71rem;
    color: var(--color-secondary);
  }

  .ev-memo-row {
    display: flex;
    align-items: flex-start;
    gap: 0.45rem;
    width: 100%;
    min-width: 0;
    padding: 0.35rem 0.45rem;
    border-radius: 5px;
    border: 1px solid transparent;
    background: transparent;
    color: inherit;
    text-align: left;
    white-space: normal;
    font-size: 0.78rem;
    cursor: pointer;
  }

  .ev-memo-row:hover {
    background: var(--color-surface-hover);
    border-color: var(--color-border);
  }

  .ev-memo-text {
    flex: 1;
    min-width: 0;
    line-height: 1.35;
    white-space: normal;
    overflow-wrap: anywhere;
    word-break: break-word;
  }

  .ev-coach-btn {
    padding: 0.28rem 0.65rem;
    border-radius: 5px;
    border: 1px solid color-mix(in srgb, var(--color-tertiary) 45%, transparent);
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-size: 0.74rem;
    font-weight: 700;
    cursor: pointer;
  }

  .ev-coach-error {
    margin: 0;
    font-size: 0.78rem;
    color: var(--color-tertiary);
  }

  .ev-coach-settings {
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    font-size: 0.82rem;
    font-weight: 700;
    color: var(--color-tertiary);
  }

  .ev-coach-patterns {
    margin: 0;
    padding-left: 1.1rem;
    font-size: 0.79rem;
    color: var(--color-secondary);
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .ev-coach-questions {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .ev-coach-q-row {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.45rem 0.55rem;
    border-radius: 6px;
    background: var(--color-surface-subtle, #faf8f4);
    border: 1px solid var(--color-border);
    font-size: 0.8rem;
    font-weight: 600;
    line-height: 1.35;
  }

  :global(html[data-theme="dark"]) .ev-coach-q-row,
  :global(html.dark) .ev-coach-q-row {
    background: #222226;
    border-color: rgba(255, 255, 255, 0.08);
  }

  @media (max-width: 960px) {
    .journal-main-col {
      padding: 0.75rem 0.75rem max(3rem, env(safe-area-inset-bottom, 0px));
    }

    .jdrawer-backdrop {
      display: block;
      position: absolute;
      inset: 0;
      background: rgba(0, 0, 0, 0.4);
      z-index: 40;
      border: none;
      cursor: pointer;
    }

    .journal-right-drawer {
      position: absolute;
      top: 0;
      right: 0;
      bottom: 0;
      width: min(390px, 90vw);
      z-index: 45;
      box-shadow: -4px 0 24px rgba(0, 0, 0, 0.18);
      transform: translateX(0);
    }

    .journal-right-drawer.collapsed {
      width: min(390px, 90vw) !important;
      transform: translateX(100%);
      opacity: 0;
      pointer-events: none;
      visibility: hidden;
    }
  }
</style>
