<script lang="ts">
  import { onMount } from "svelte"
  import { diffDaysIso } from "../lib/lunar/vietnameseLunar"
  import type { MemoItem } from "../lib/models/memos"
  import { stripMarkdownForPreview } from "../lib/notes/attachments"
  import type { NotesViewMode } from "../lib/notes/urlState"
  import {
    computePersonWarmth,
    filterPeopleByContext,
    formatBirthdayLabel,
    getInitials,
    MR_STATUS_META,
    PERSON_CIRCLE_META,
    PERSON_CIRCLES,
    PERSON_GENDER_META,
    type PersonCircle,
    type PersonSummaryDto,
    type ScheduleItemDto,
  } from "../lib/relationships/peopleHelpers"
  import {
    buildMrInviteText,
    type ProjectedScheduleOccurrence,
  } from "../lib/relationships/scheduleResolver"
  import { toast } from "../lib/toast"
  import { copyToClipboard } from "../lib/ui/overlay"
  import VirtualWindow from "./VirtualWindow.svelte"

  interface Props {
    people: PersonSummaryDto[]
    scheduleItems: ScheduleItemDto[]
    upcomingOccurrences: ProjectedScheduleOccurrence[]
    todayDateStr: string
    isLoading: boolean
    selectedPersonId: string | null
    layoutMode?: NotesViewMode
    hasUpperModalOpen?: boolean
    onSelectPerson: (personId: string | null) => void
    onCreatePerson: () => void
    onEditPerson: (person: PersonSummaryDto) => void
    onDeletePerson: (person: PersonSummaryDto) => Promise<void> | void
    onTouchContact: (person: PersonSummaryDto) => Promise<void> | void
    onTogglePin?: (person: PersonSummaryDto) => Promise<void> | void
    onCreateMr: (defaults?: { dateStr?: string; personIds?: string[] }) => void
    onCreateEvent: (defaults?: { dateStr?: string; personIds?: string[] }) => void
    onEditScheduleItem: (item: ScheduleItemDto) => void
    onQuickMarkMrDone: (item: ScheduleItemDto) => Promise<void> | void
    onOpenMemo: (memoId: string) => void
    onOpenScopedSearch?: (person: PersonSummaryDto) => void
  }

  const {
    people,
    scheduleItems,
    upcomingOccurrences,
    todayDateStr,
    isLoading,
    selectedPersonId,
    layoutMode = "auto",
    hasUpperModalOpen = false,
    onSelectPerson,
    onCreatePerson,
    onEditPerson,
    onDeletePerson,
    onTouchContact,
    onTogglePin,
    onCreateMr,
    onCreateEvent,
    onEditScheduleItem,
    onQuickMarkMrDone,
    onOpenMemo,
    onOpenScopedSearch,
  }: Props = $props()

  type PeopleDisplayMode = "cards" | "list" | "flashcards"
  type PeopleSortMode = "name" | "catchup" | "recent" | "upcoming"
  type CircleFilter = "all" | "drifting" | PersonCircle

  let searchText = $state("")
  let displayMode = $state<PeopleDisplayMode>("cards")
  let sortMode = $state<PeopleSortMode>("name")
  let circleFilter = $state<CircleFilter>("all")
  let tagFilter = $state<string | null>(null)
  let showPulseSection = $state(true)

  // Flashcards state
  let flashcardOrderIds = $state<string[] | null>(null)
  let flashcardIndex = $state(0)
  let flashcardRevealed = $state(false)

  const peopleById = $derived(new Map<string, PersonSummaryDto>(people.map((p) => [p.id, p])))
  const scheduleById = $derived(
    new Map<string, ScheduleItemDto>(scheduleItems.map((item) => [item.id, item])),
  )

  const activePeople = $derived(people.filter((p) => !p.isArchived))

  const warmthById = $derived.by(() => {
    const map = new Map<string, ReturnType<typeof computePersonWarmth>>()
    for (const p of activePeople) {
      map.set(p.id, computePersonWarmth(p, todayDateStr))
    }
    return map
  })

  const nextOccurrenceByPersonId = $derived.by(() => {
    const map = new Map<string, ProjectedScheduleOccurrence>()
    for (const occ of upcomingOccurrences) {
      if (occ.personId && !map.has(occ.personId)) {
        map.set(occ.personId, occ)
      }
      if (occ.scheduleItemId) {
        const linked = scheduleById.get(occ.scheduleItemId)
        if (linked) {
          for (const attendee of linked.attendees) {
            if (!map.has(attendee.id)) {
              map.set(attendee.id, occ)
            }
          }
        }
      }
    }
    return map
  })

  const driftingPeople = $derived(
    activePeople
      .filter((p) => warmthById.get(p.id)?.status === "drifting")
      .sort(
        (a, b) =>
          (warmthById.get(b.id)?.daysSinceContact ?? 9999) -
          (warmthById.get(a.id)?.daysSinceContact ?? 9999),
      ),
  )

  const allTags = $derived.by(() => {
    const counts = new Map<string, number>()
    for (const p of activePeople) {
      for (const tag of p.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1)
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }))
  })

  const filteredPeople = $derived.by(() => {
    let list = filterPeopleByContext(activePeople, searchText, peopleById)
    if (circleFilter === "drifting") {
      list = list.filter((p) => warmthById.get(p.id)?.status === "drifting")
    } else if (circleFilter !== "all") {
      list = list.filter((p) => p.circle === circleFilter)
    }
    if (tagFilter) {
      list = list.filter((p) => p.tags.includes(tagFilter!))
    }

    const statusRank: Record<string, number> = {
      drifting: 0,
      due_soon: 1,
      fresh: 2,
      untracked: 3,
    }

    return [...list].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1
      if (sortMode === "catchup") {
        const wa = warmthById.get(a.id)
        const wb = warmthById.get(b.id)
        const ra = statusRank[wa?.status ?? "untracked"] ?? 3
        const rb = statusRank[wb?.status ?? "untracked"] ?? 3
        if (ra !== rb) return ra - rb
        const da = wa?.daysSinceContact ?? (wa?.status === "drifting" ? 99999 : -1)
        const db = wb?.daysSinceContact ?? (wb?.status === "drifting" ? 99999 : -1)
        if (da !== db) return db - da
      } else if (sortMode === "recent") {
        const ta = a.lastContactedAt ? Date.parse(a.lastContactedAt) : -1
        const tb = b.lastContactedAt ? Date.parse(b.lastContactedAt) : -1
        if (ta !== tb) return tb - ta
      } else if (sortMode === "upcoming") {
        const oa = nextOccurrenceByPersonId.get(a.id)
        const ob = nextOccurrenceByPersonId.get(b.id)
        if (oa && !ob) return -1
        if (!oa && ob) return 1
        if (oa && ob && oa.occurrenceDateStr !== ob.occurrenceDateStr) {
          return oa.occurrenceDateStr.localeCompare(ob.occurrenceDateStr)
        }
      }
      return a.name.localeCompare(b.name)
    })
  })

  const flashcardDeck = $derived.by(() => {
    if (!flashcardOrderIds) return filteredPeople
    const allowed = new Map(filteredPeople.map((p) => [p.id, p]))
    const ordered: PersonSummaryDto[] = []
    const seen = new Set<string>()
    for (const id of flashcardOrderIds) {
      const p = allowed.get(id)
      if (p) {
        ordered.push(p)
        seen.add(id)
      }
    }
    for (const p of filteredPeople) {
      if (!seen.has(p.id)) ordered.push(p)
    }
    return ordered
  })

  const currentFlashcard = $derived.by(() => {
    if (flashcardDeck.length === 0) return null
    const safeIdx = ((flashcardIndex % flashcardDeck.length) + flashcardDeck.length) % flashcardDeck.length
    return flashcardDeck[safeIdx] ?? null
  })

  export function syncSelectedPerson(_personId: string | null) {
    // Handled by shared PersonDossierDrawer at NotesApp root
  }

  function openDossier(personId: string) {
    onSelectPerson(personId)
  }

  function triggerScopedSearch(person: PersonSummaryDto) {
    if (onOpenScopedSearch) {
      onOpenScopedSearch(person)
      return
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("anh:open-command-panel", {
          detail: { scope: "all", person: { id: person.id, name: person.name } },
        }),
      )
    }
  }

  function stepFlashcard(delta: number) {
    if (flashcardDeck.length === 0) return
    flashcardIndex = (flashcardIndex + delta + flashcardDeck.length) % flashcardDeck.length
    flashcardRevealed = false
  }

  function shuffleFlashcards() {
    const ids = filteredPeople.map((p) => p.id)
    for (let i = ids.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1))
      const tmp = ids[i]
      ids[i] = ids[j]!
      ids[j] = tmp!
    }
    flashcardOrderIds = ids
    flashcardIndex = 0
    flashcardRevealed = false
  }

  async function copyInviteForItem(item: ScheduleItemDto) {
    const ok = await copyToClipboard(buildMrInviteText(item))
    if (ok) toast.success("Copied appointment invite!")
    else toast.error("Failed to copy invite")
  }

  function formatCountdown(dateStr: string): string {
    const diff = diffDaysIso(dateStr, todayDateStr)
    if (diff === null) return dateStr
    if (diff === 0) return "Today"
    if (diff === 1) return "Tomorrow"
    if (diff < 0) return `${Math.abs(diff)}d ago`
    return `in ${diff}d`
  }

  function handleWindowKeydown(e: KeyboardEvent) {
    if (hasUpperModalOpen) return
    const activeEl = document.activeElement
    const isInput =
      activeEl &&
      (activeEl.tagName === "INPUT" ||
        activeEl.tagName === "TEXTAREA" ||
        activeEl.tagName === "SELECT")

    if (displayMode === "flashcards" && !selectedPersonId && !isInput && currentFlashcard) {
      if (e.key === " ") {
        e.preventDefault()
        flashcardRevealed = !flashcardRevealed
      } else if (e.key === "ArrowRight") {
        e.preventDefault()
        stepFlashcard(1)
      } else if (e.key === "ArrowLeft") {
        e.preventDefault()
        stepFlashcard(-1)
      }
    }
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<section class="people-shell" aria-label="Relationship Management">
  <!-- Top Toolbar -->
  <div class="people-toolbar">
    <div class="people-search-wrap">
      <input
        type="text"
        class="people-search-input"
        bind:value={searchText}
        placeholder="Search name, visual cue, where met, @tag, org, introduced by..."
        aria-label="Search contacts by name or memory context"
      />
      {#if searchText}
        <button
          type="button"
          class="people-search-clear"
          aria-label="Clear people search"
          onclick={() => (searchText = "")}
        >
          ✕
        </button>
      {/if}
    </div>

    <div class="people-toolbar-right">
      <select
        class="people-sort-select"
        bind:value={sortMode}
        aria-label="Sort contacts"
        title="Sort contacts"
      >
        <option value="name">Sort: A–Z</option>
        <option value="catchup">Sort: Needs catch-up</option>
        <option value="recent">Sort: Recently met</option>
        <option value="upcoming">Sort: Upcoming</option>
      </select>

      <div class="people-mode-switch" role="tablist" aria-label="People display mode">
        <button
          type="button"
          role="tab"
          class="pmode-btn"
          class:active={displayMode === "cards"}
          aria-selected={displayMode === "cards"}
          onclick={() => (displayMode = "cards")}
        >
          Cards
        </button>
        <button
          type="button"
          role="tab"
          class="pmode-btn"
          class:active={displayMode === "list"}
          aria-selected={displayMode === "list"}
          onclick={() => (displayMode = "list")}
        >
          List
        </button>
        <button
          type="button"
          role="tab"
          class="pmode-btn"
          class:active={displayMode === "flashcards"}
          aria-selected={displayMode === "flashcards"}
          title="Practice recalling names from faces and visual cues"
          onclick={() => {
            displayMode = "flashcards"
            flashcardIndex = 0
            flashcardRevealed = false
          }}
        >
          🧠 Flashcards
        </button>
      </div>

      <button type="button" class="people-sec-btn" onclick={() => onCreateMr()}>
        + MR
      </button>
      <button type="button" class="people-sec-btn" onclick={() => onCreateEvent()}>
        + Event
      </button>
      <button type="button" class="people-primary-btn" onclick={onCreatePerson}>
        + Person
      </button>
    </div>
  </div>

  <div class="people-body">
  <!-- Coming Up (14 Days) & Keep-in-Touch Pulse -->
  {#if upcomingOccurrences.length > 0 || driftingPeople.length > 0}
    <section class="pulse-card" aria-label="Upcoming schedule and keep-in-touch nudges">
      <div class="pulse-header">
        <button
          type="button"
          class="pulse-toggle"
          aria-expanded={showPulseSection}
          onclick={() => (showPulseSection = !showPulseSection)}
        >
          <span>{showPulseSection ? "▾" : "▸"}</span>
          <span>
            Coming Up (Next 14 Days) · {upcomingOccurrences.length} item{upcomingOccurrences.length === 1 ? "" : "s"}
            {#if driftingPeople.length > 0}
              · {driftingPeople.length} to catch up
            {/if}
          </span>
        </button>
      </div>

      {#if showPulseSection}
        <div class="pulse-grid">
          {#if upcomingOccurrences.length > 0}
            <div class="pulse-col">
              <div class="pulse-col-title">📅 MRs, Events & Birthdays</div>
              <div class="pulse-items">
                {#each upcomingOccurrences.slice(0, 8) as occ (occ.occurrenceKey)}
                  {@const linkedItem = occ.scheduleItemId ? scheduleById.get(occ.scheduleItemId) : null}
                  <div class="pulse-row" data-source={occ.source}>
                    <button
                      type="button"
                      class="pulse-row-main"
                      onclick={() => {
                        if (linkedItem) {
                          onEditScheduleItem(linkedItem)
                        } else if (occ.personId) {
                          openDossier(occ.personId)
                        }
                      }}
                    >
                      <span class="pulse-icon" aria-hidden="true">
                        {occ.source === "birthday" ? "🎂" : occ.source === "mr" ? "🤝" : "📅"}
                      </span>
                      <span class="pulse-text">
                        <span class="pulse-title">
                          {occ.title}
                          {#if occ.yearsCount !== null}
                            <span class="pulse-years">({occ.yearsCount})</span>
                          {/if}
                        </span>
                        <span class="pulse-sub">
                          {occ.occurrenceDateStr}
                          {#if occ.startTime}
                            · {occ.startTime}{occ.endTime ? `–${occ.endTime}` : ""}
                          {/if}
                          {#if occ.lunarBadge}
                            · 🌙 {occ.lunarBadge}
                          {/if}
                          {#if occ.mrStatus && occ.source === "mr"}
                            · {MR_STATUS_META[occ.mrStatus].label}
                          {/if}
                        </span>
                      </span>
                      <span class="pulse-countdown">{formatCountdown(occ.occurrenceDateStr)}</span>
                    </button>

                    {#if linkedItem && linkedItem.kind === "mr"}
                      <div class="pulse-row-actions">
                        <button
                          type="button"
                          class="pulse-mini-btn"
                          title="Copy appointment invite snippet"
                          onclick={() => void copyInviteForItem(linkedItem)}
                        >
                          📋
                        </button>
                        <a
                          class="pulse-mini-btn"
                          title="Download .ics calendar file"
                          href={`/api/notes/schedule/${linkedItem.id}/ics?date=${occ.occurrenceDateStr}`}
                          download
                        >
                          .ics
                        </a>
                        {#if linkedItem.mrStatus !== "done"}
                          <button
                            type="button"
                            class="pulse-mini-btn accent"
                            title="Mark appointment done and update last-met"
                            onclick={() => void onQuickMarkMrDone(linkedItem)}
                          >
                            ✓
                          </button>
                        {/if}
                      </div>
                    {/if}
                  </div>
                {/each}
              </div>
            </div>
          {/if}

          {#if driftingPeople.length > 0}
            <div class="pulse-col">
              <div class="pulse-col-title">👋 Keep in Touch</div>
              <div class="pulse-items">
                {#each driftingPeople.slice(0, 6) as person (person.id)}
                  {@const warmth = warmthById.get(person.id)}
                  <div class="pulse-row">
                    <button
                      type="button"
                      class="pulse-row-main"
                      onclick={() => openDossier(person.id)}
                    >
                      <span class="pulse-avatar-sm">
                        {#if person.avatarUrl}
                          <img src={person.avatarUrl} alt={person.name} />
                        {:else}
                          {getInitials(person.name)}
                        {/if}
                      </span>
                      <span class="pulse-text">
                        <span class="pulse-title">{person.name}</span>
                        <span class="pulse-sub">{warmth?.label ?? "Check in"}</span>
                      </span>
                    </button>
                    <div class="pulse-row-actions">
                      <button
                        type="button"
                        class="pulse-mini-btn"
                        title="Book an MR appointment"
                        onclick={() => onCreateMr({ personIds: [person.id] })}
                      >
                        + MR
                      </button>
                      <button
                        type="button"
                        class="pulse-mini-btn accent"
                        title="Log caught up today"
                        onclick={() => void onTouchContact(person)}
                      >
                        ✓ Met
                      </button>
                    </div>
                  </div>
                {/each}
              </div>
            </div>
          {/if}
        </div>
      {/if}
    </section>
  {/if}

  <!-- Circle & Tag Filter Bar -->
  <div class="people-filters">
    <div class="circle-tabs" role="tablist" aria-label="Filter by circle">
      <button
        type="button"
        role="tab"
        class="circle-tab"
        class:active={circleFilter === "all"}
        aria-selected={circleFilter === "all"}
        onclick={() => (circleFilter = "all")}
      >
        All ({activePeople.length})
      </button>
      {#each PERSON_CIRCLES as c (c)}
        {@const count = activePeople.filter((p) => p.circle === c).length}
        <button
          type="button"
          role="tab"
          class="circle-tab"
          class:active={circleFilter === c}
          aria-selected={circleFilter === c}
          onclick={() => (circleFilter = c)}
        >
          {PERSON_CIRCLE_META[c].icon} {PERSON_CIRCLE_META[c].label} ({count})
        </button>
      {/each}
      {#if driftingPeople.length > 0}
        <button
          type="button"
          role="tab"
          class="circle-tab"
          class:active={circleFilter === "drifting"}
          aria-selected={circleFilter === "drifting"}
          onclick={() => (circleFilter = "drifting")}
        >
          👋 Need Catch-up ({driftingPeople.length})
        </button>
      {/if}
    </div>

    {#if allTags.length > 0}
      <div class="people-tags-row">
        {#each allTags.slice(0, 14) as tag (tag.name)}
          <button
            type="button"
            class="people-tag-pill"
            class:active={tagFilter === tag.name}
            onclick={() => (tagFilter = tagFilter === tag.name ? null : tag.name)}
          >
            #{tag.name} <span>{tag.count}</span>
          </button>
        {/each}
      </div>
    {/if}
  </div>

  <!-- Main Content Area -->
  {#if isLoading && activePeople.length === 0}
    <div class="people-empty">Loading contacts…</div>
  {:else if activePeople.length === 0}
    <div class="people-empty">
      <p>No contacts yet. Add the people you meet along with visual memory cues so you never blank on a name or birthday.</p>
      <div class="people-empty-actions">
        <button type="button" class="people-primary-btn" onclick={onCreatePerson}>
          + Add First Contact
        </button>
        <button type="button" class="people-sec-btn" onclick={() => onCreateMr()}>
          + Schedule MR
        </button>
        <button type="button" class="people-sec-btn" onclick={() => onCreateEvent()}>
          + Add Lunar / Solar Event
        </button>
      </div>
    </div>
  {:else if filteredPeople.length === 0}
    <div class="people-empty">
      <p>No contacts match your current search or filters.</p>
      <button
        type="button"
        class="people-sec-btn"
        onclick={() => {
          searchText = ""
          circleFilter = "all"
          tagFilter = null
        }}
      >
        Reset filters
      </button>
    </div>
  {:else if displayMode === "flashcards" && currentFlashcard}
    {@const introducer = currentFlashcard.introducedByPersonId
      ? peopleById.get(currentFlashcard.introducedByPersonId)
      : null}
    {@const bday = formatBirthdayLabel(currentFlashcard)}
    <div class="flashcard-stage">
      <div class="flashcard-meta">
        <span>
          Card {(((flashcardIndex % flashcardDeck.length) + flashcardDeck.length) % flashcardDeck.length) + 1}
          of {flashcardDeck.length}
        </span>
        <span class="flashcard-hint">Press Space to flip · ← / → to navigate</span>
      </div>

      <article class="flashcard-card">
        <div class="flashcard-avatar">
          {#if currentFlashcard.avatarUrl}
            <img src={currentFlashcard.avatarUrl} alt="Contact portrait" />
          {:else}
            <span class="flashcard-placeholder">👤</span>
          {/if}
        </div>

        <div class="flashcard-cues">
          <div class="flashcard-eyebrow">WHO IS THIS?</div>
          {#if currentFlashcard.memoryCue}
            <p class="flashcard-cue-text">“{currentFlashcard.memoryCue}”</p>
          {:else}
            <p class="flashcard-cue-muted">No visual memory cue yet — add one to make recall instant.</p>
          {/if}
          <div class="flashcard-context-pills">
            {#if currentFlashcard.role || currentFlashcard.organization}
              <span>💼 {[currentFlashcard.role, currentFlashcard.organization].filter(Boolean).join(" @ ")}</span>
            {/if}
            {#if currentFlashcard.location}
              <span>📍 {currentFlashcard.location}</span>
            {/if}
            {#if currentFlashcard.howWeMet}
              <span>✨ Met: {currentFlashcard.howWeMet}</span>
            {/if}
            {#if introducer}
              <span>🤝 Via {introducer.name}</span>
            {/if}
          </div>
        </div>

        {#if flashcardRevealed}
          <div class="flashcard-answer">
            <h3 class="flashcard-name">{currentFlashcard.name}</h3>
            {#if currentFlashcard.nickname}
              <div class="flashcard-nick">Called: {currentFlashcard.nickname}</div>
            {/if}
            <div class="flashcard-facts">
              {#if bday}
                <span class="fact-chip">🎂 {bday}</span>
              {/if}
              {#each currentFlashcard.quickFacts as fact, idx (`${idx}:${fact.label}`)}
                <span class="fact-chip"><strong>{fact.label}:</strong> {fact.value}</span>
              {/each}
            </div>
            <button
              type="button"
              class="people-sec-btn"
              onclick={() => openDossier(currentFlashcard.id)}
            >
              Open Full Dossier ↗
            </button>
          </div>
        {:else}
          <button
            type="button"
            class="people-primary-btn flashcard-reveal-btn"
            onclick={() => (flashcardRevealed = true)}
          >
            Reveal Name (Space)
          </button>
        {/if}
      </article>

      <div class="flashcard-controls">
        <button type="button" class="people-sec-btn" onclick={() => stepFlashcard(-1)}>
          ‹ Prev
        </button>
        <button type="button" class="people-sec-btn" onclick={shuffleFlashcards}>
          🔀 Shuffle
        </button>
        <button type="button" class="people-sec-btn" onclick={() => stepFlashcard(1)}>
          Next ›
        </button>
      </div>
    </div>
  {:else if displayMode === "list"}
    <VirtualWindow
      items={filteredPeople}
      getKey={(person) => person.id}
      layout="list"
      estimateSize={72}
      gap={0}
      class="people-list"
    >
      {#snippet item(person)}
        {@const warmth = warmthById.get(person.id)}
        {@const bday = formatBirthdayLabel(person)}
        <div
          class="people-list-row"
          class:selected={selectedPersonId === person.id}
        >
          <button
            type="button"
            class="people-list-main"
            onclick={() => openDossier(person.id)}
          >
            <span class="person-avatar-md">
              {#if person.avatarUrl}
                <img src={person.avatarUrl} alt={person.name} />
              {:else}
                {getInitials(person.name)}
              {/if}
            </span>
            <span class="people-list-info">
              <span class="people-list-name">
                {person.name}
                {#if person.nickname}
                  <span class="person-nick">({person.nickname})</span>
                {/if}
                <span class="circle-mini">{PERSON_CIRCLE_META[person.circle].icon}</span>
              </span>
              <span class="people-list-sub">
                {[person.role, person.organization, person.location].filter(Boolean).join(" · ") || person.memoryCue || "No details yet"}
              </span>
            </span>
            <span class="people-list-meta">
              {#if bday}
                <span class="bday-chip">🎂 {bday}</span>
              {/if}
              {#if warmth}
                <span class="warmth-pill" data-status={warmth.status}>{warmth.label}</span>
              {/if}
            </span>
          </button>
          <div class="people-list-actions">
            <button
              type="button"
              class="pulse-mini-btn"
              title="Search everything for {person.name}"
              aria-label="Search {person.name}"
              onclick={() => triggerScopedSearch(person)}
            >
              🔍
            </button>
            <button
              type="button"
              class="pulse-mini-btn"
              title="Book MR appointment"
              onclick={() => onCreateMr({ personIds: [person.id] })}
            >
              + MR
            </button>
            <button
              type="button"
              class="pulse-mini-btn"
              title="Mark caught up today"
              onclick={() => void onTouchContact(person)}
            >
              ✓ Met
            </button>
          </div>
        </div>
      {/snippet}
    </VirtualWindow>
  {:else}
    <!-- Visual Cards Grid -->
    <VirtualWindow
      items={filteredPeople}
      getKey={(person) => person.id}
      layout="grid"
      columnCount={layoutMode === "single" ? 1 : layoutMode === "2-col" ? 2 : layoutMode === "3-col" ? 3 : 0}
      minColumnWidth={280}
      estimateSize={220}
      gap={14}
      class="people-cards-grid"
    >
      {#snippet item(person)}
        {@const warmth = warmthById.get(person.id)}
        {@const bday = formatBirthdayLabel(person, todayDateStr)}
        {@const introducer = person.introducedByPersonId ? peopleById.get(person.introducedByPersonId) : null}
        {@const nextOcc = nextOccurrenceByPersonId.get(person.id) ?? null}
        {@const cuePreview = person.memoryCue ? stripMarkdownForPreview(person.memoryCue, 140) : ""}
        <article
          class="person-card"
          data-gender={person.gender ?? "unspecified"}
          data-pinned={person.isPinned ? "true" : undefined}
          class:selected={selectedPersonId === person.id}
        >
          <div class="person-card-header">
            <button
              type="button"
              class="person-card-identity"
              onclick={() => openDossier(person.id)}
            >
              <div class="person-avatar-wrap">
                <div class="person-avatar-lg">
                  {#if person.avatarUrl}
                    <img src={person.avatarUrl} alt={person.name} />
                  {:else}
                    {getInitials(person.name)}
                  {/if}
                </div>
                {#if warmth && warmth.status !== "untracked"}
                  <span
                    class="avatar-warmth-dot"
                    data-status={warmth.status}
                    title={warmth.label}
                    aria-hidden="true"
                  ></span>
                {/if}
              </div>
              <div class="person-card-head">
                <h3 class="person-name">
                  {#if person.salutation}
                    <span class="person-salutation">{person.salutation}</span>
                  {/if}
                  <span class="person-name-text">{person.name}</span>
                  {#if person.gender}
                    <span
                      class="person-gender-glyph"
                      data-gender={person.gender}
                      title={PERSON_GENDER_META[person.gender].label}
                      aria-label={PERSON_GENDER_META[person.gender].label}
                    >
                      {PERSON_GENDER_META[person.gender].symbol}
                    </span>
                  {/if}
                </h3>
                {#if person.nickname}
                  <div class="person-nick">{person.nickname}</div>
                {/if}
                {#if person.role || person.organization || person.location}
                  <div class="person-org">
                    {#if person.role || person.organization}
                      <span>{[person.role, person.organization].filter(Boolean).join(" @ ")}</span>
                    {/if}
                    {#if person.location}
                      <span class="person-loc">📍 {person.location}</span>
                    {/if}
                  </div>
                {/if}
              </div>
            </button>

            <div class="person-card-corner">
              <span
                class="circle-badge"
                title={PERSON_CIRCLE_META[person.circle].label}
              >
                {PERSON_CIRCLE_META[person.circle].icon}
              </span>
              {#if onTogglePin}
                <button
                  type="button"
                  class="pin-toggle-btn"
                  class:pinned={person.isPinned}
                  title={person.isPinned ? `Unpin ${person.name}` : `Pin ${person.name} to top`}
                  aria-label={person.isPinned ? `Unpin ${person.name}` : `Pin ${person.name}`}
                  aria-pressed={person.isPinned}
                  onclick={() => void onTogglePin(person)}
                >
                  📌
                </button>
              {/if}
            </div>
          </div>

          <button
            type="button"
            class="person-card-body-click"
            onclick={() => openDossier(person.id)}
          >
            {#if nextOcc}
              <div class="person-upcoming-strip" data-source={nextOcc.source}>
                <span aria-hidden="true">
                  {nextOcc.source === "birthday" ? "🎂" : nextOcc.source === "mr" ? "🤝" : "📅"}
                </span>
                <span class="person-upcoming-title">{nextOcc.title}</span>
                <span class="person-upcoming-when">{formatCountdown(nextOcc.occurrenceDateStr)}</span>
              </div>
            {/if}

            {#if cuePreview}
              <p class="person-cue">🧠 {cuePreview}</p>
            {:else if person.howWeMet}
              <p class="person-cue muted">✨ {person.howWeMet}</p>
            {/if}

            <div class="person-card-chips">
              {#if bday}
                <span class="bday-chip">🎂 {bday}</span>
              {/if}
              {#if warmth}
                <span class="warmth-pill" data-status={warmth.status}>{warmth.label}</span>
              {/if}
              {#if introducer}
                <span class="intro-chip">via {introducer.name}</span>
              {/if}
              {#each person.quickFacts.filter((f) => f.pinned).slice(0, 2) as fact, idx (`${idx}:${fact.label}`)}
                <span class="intro-chip" title="{fact.label}: {fact.value}">
                  {fact.label}: {fact.value}
                </span>
              {/each}
            </div>
          </button>

          {#if person.tags.length > 0}
            <div class="person-card-tags">
              {#each person.tags.slice(0, 3) as tag (tag)}
                <button
                  type="button"
                  class="card-tag-pill"
                  class:active={tagFilter === tag}
                  onclick={() => (tagFilter = tagFilter === tag ? null : tag)}
                >
                  #{tag}
                </button>
              {/each}
              {#if person.tags.length > 3}
                <span class="card-tag-more">+{person.tags.length - 3}</span>
              {/if}
            </div>
          {/if}

          <div class="person-card-footer">
            <button
              type="button"
              class="card-mini-action"
              title="Book MR appointment"
              aria-label="Book MR appointment"
              onclick={() => onCreateMr({ personIds: [person.id] })}
            >
              <span class="card-mini-action-glyph" aria-hidden="true">🤝</span>
              <span class="card-mini-action-label">Book MR</span>
            </button>
            <button
              type="button"
              class="card-mini-action"
              title="Mark as met today"
              aria-label="Mark as met today"
              onclick={() => void onTouchContact(person)}
            >
              <span class="card-mini-action-glyph" aria-hidden="true">✓</span>
              <span class="card-mini-action-label">Met Today</span>
            </button>
            <button
              type="button"
              class="card-mini-action"
              title="Search everything for {person.name}"
              aria-label="Search {person.name}"
              onclick={() => triggerScopedSearch(person)}
            >
              <span class="card-mini-action-glyph" aria-hidden="true">🔍</span>
              <span class="card-mini-action-label">Search</span>
            </button>
            <button
              type="button"
              class="card-mini-action"
              title="Edit {person.name}"
              aria-label="Edit {person.name}"
              onclick={() => onEditPerson(person)}
            >
              <span class="card-mini-action-glyph" aria-hidden="true">✏️</span>
              <span class="card-mini-action-label">Edit</span>
            </button>
          </div>
        </article>
      {/snippet}
    </VirtualWindow>
  {/if}
  </div>
</section>

<style>
  .people-shell {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0;
    width: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .people-body {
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

  .people-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    flex-shrink: 0;
    padding: 0.65rem 1rem;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface);
  }

  :global(html[data-theme="dark"]) .people-toolbar,
  :global(html.dark) .people-toolbar {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.09);
  }

  .people-search-wrap {
    position: relative;
    flex: 1;
    min-width: 240px;
  }

  .people-search-input {
    width: 100%;
    box-sizing: border-box;
    height: 38px;
    padding: 0 2rem 0 0.8rem;
    border-radius: 6px;
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.86rem;
    font-family: inherit;
  }

  :global(html[data-theme="dark"]) .people-search-input,
  :global(html.dark) .people-search-input {
    background: #1f1f23;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.14);
  }

  .people-search-clear {
    position: absolute;
    right: 0.45rem;
    top: 50%;
    transform: translateY(-50%);
    border: none;
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
    font-size: 0.8rem;
  }

  .people-toolbar-right {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .people-sort-select {
    height: 36px;
    padding: 0 0.6rem;
    border-radius: 6px;
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.78rem;
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
  }

  :global(html[data-theme="dark"]) .people-sort-select,
  :global(html.dark) .people-sort-select {
    background: #27272a;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .people-mode-switch {
    display: inline-flex;
    padding: 0.2rem;
    border-radius: 6px;
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
  }

  :global(html[data-theme="dark"]) .people-mode-switch,
  :global(html.dark) .people-mode-switch {
    background: #27272a;
    border-color: rgba(255, 255, 255, 0.1);
  }

  .pmode-btn {
    border: none;
    border-radius: 6px;
    padding: 0.34rem 0.65rem;
    font-size: 0.78rem;
    font-weight: 600;
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
  }

  .pmode-btn.active {
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }

  :global(html[data-theme="dark"]) .pmode-btn.active,
  :global(html.dark) .pmode-btn.active {
    background: #18181b;
    color: #f8fafc;
  }

  .people-sec-btn,
  .people-primary-btn {
    height: 36px;
    padding: 0 0.8rem;
    border-radius: 6px;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }

  .people-sec-btn {
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface);
    color: var(--color-primary);
  }

  .people-sec-btn:hover {
    background: var(--color-surface-hover);
  }

  :global(html[data-theme="dark"]) .people-sec-btn,
  :global(html.dark) .people-sec-btn {
    background: #27272a;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .people-primary-btn {
    border: none;
    background: var(--color-tertiary);
    color: var(--color-on-primary, #ffffff);
  }

  .people-primary-btn:hover {
    background: var(--color-tertiary-hover);
  }

  /* Pulse Card */
  .pulse-card {
    border: 1px solid var(--color-border);
    border-radius: 8px;
    background: var(--color-surface);
    padding: 0.75rem 0.95rem;
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }

  :global(html[data-theme="dark"]) .pulse-card,
  :global(html.dark) .pulse-card {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.09);
  }

  .pulse-toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    border: none;
    background: transparent;
    padding: 0;
    font-size: 0.8rem;
    font-weight: 700;
    color: var(--color-primary);
    cursor: pointer;
  }

  .pulse-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
    gap: 0.85rem;
  }

  .pulse-col {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    min-width: 0;
  }

  .pulse-col-title {
    font-size: 0.72rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary);
  }

  .pulse-items {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .pulse-row {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.35rem 0.45rem;
    border-radius: 6px;
    background: var(--color-surface-subtle, #faf8f4);
    border: 1px solid var(--color-border);
  }

  :global(html[data-theme="dark"]) .pulse-row,
  :global(html.dark) .pulse-row {
    background: #222226;
    border-color: rgba(255, 255, 255, 0.08);
  }

  .pulse-row-main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 0.55rem;
    border: none;
    background: transparent;
    color: inherit;
    text-align: left;
    padding: 0;
    cursor: pointer;
  }

  .pulse-icon {
    font-size: 1rem;
    flex-shrink: 0;
  }

  .pulse-avatar-sm {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    overflow: hidden;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.68rem;
    font-weight: 700;
    background: var(--color-neutral);
    color: var(--color-secondary);
    flex-shrink: 0;
  }

  .pulse-avatar-sm img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .pulse-text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .pulse-title {
    font-size: 0.81rem;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .pulse-years {
    color: var(--color-tertiary);
    font-weight: 700;
  }

  .pulse-sub {
    font-size: 0.72rem;
    color: var(--color-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .pulse-countdown {
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.1rem 0.42rem;
    border-radius: 4px;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    flex-shrink: 0;
  }

  .pulse-row-actions {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    flex-shrink: 0;
  }

  .pulse-mini-btn {
    height: 26px;
    padding: 0 0.45rem;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.71rem;
    font-weight: 600;
    cursor: pointer;
    text-decoration: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .pulse-mini-btn.accent {
    border-color: color-mix(in srgb, var(--color-tertiary) 45%, transparent);
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  :global(html[data-theme="dark"]) .pulse-mini-btn,
  :global(html.dark) .pulse-mini-btn {
    background: #27272a;
    color: #e4e4e7;
    border-color: rgba(255, 255, 255, 0.12);
  }

  /* Filters */
  .people-filters {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .circle-tabs {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
  }

  .circle-tab {
    padding: 0.32rem 0.65rem;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-secondary);
    font-size: 0.76rem;
    font-weight: 600;
    cursor: pointer;
  }

  .circle-tab.active {
    background: var(--color-primary);
    color: var(--color-on-primary);
    border-color: var(--color-primary);
  }

  :global(html[data-theme="dark"]) .circle-tab,
  :global(html.dark) .circle-tab {
    background: #1f1f23;
    border-color: rgba(255, 255, 255, 0.1);
  }

  :global(html[data-theme="dark"]) .circle-tab.active,
  :global(html.dark) .circle-tab.active {
    background: var(--color-tertiary);
    border-color: var(--color-tertiary);
    color: #ffffff;
  }

  .people-tags-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .people-tag-pill {
    font-size: 0.72rem;
    font-weight: 600;
    padding: 0.16rem 0.5rem;
    border-radius: 4px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
  }

  .people-tag-pill.active {
    background: var(--color-tertiary-soft);
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
  }

  /* Cards Grid */
  :global(.people-cards-grid) {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: 0.85rem;
  }

  .person-card {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    background: var(--color-surface);
    overflow: hidden;
    transition: border-color 150ms ease, box-shadow 150ms ease;
  }

  .person-card:hover,
  .person-card.selected {
    border-color: color-mix(in srgb, var(--color-tertiary) 50%, var(--color-border));
    box-shadow: var(--shadow-card-hover);
  }

  :global(html[data-theme="dark"]) .person-card,
  :global(html.dark) .person-card {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.09);
  }

  .person-card[data-gender="male"] {
    background: linear-gradient(
      155deg,
      color-mix(in oklab, var(--color-accent-cobalt) 10%, var(--color-surface)) 0%,
      color-mix(in oklab, var(--color-accent-cobalt) 4%, var(--color-surface)) 100%
    );
    border-color: color-mix(in oklab, var(--color-accent-cobalt) 24%, var(--color-border));
  }

  .person-card[data-gender="female"] {
    background: linear-gradient(
      155deg,
      color-mix(in oklab, var(--color-accent-rose) 10%, var(--color-surface)) 0%,
      color-mix(in oklab, var(--color-accent-rose) 4%, var(--color-surface)) 100%
    );
    border-color: color-mix(in oklab, var(--color-accent-rose) 24%, var(--color-border));
  }

  .person-card[data-gender="other"] {
    background: linear-gradient(
      155deg,
      color-mix(in oklab, var(--color-accent-violet) 10%, var(--color-surface)) 0%,
      color-mix(in oklab, var(--color-accent-violet) 4%, var(--color-surface)) 100%
    );
    border-color: color-mix(in oklab, var(--color-accent-violet) 24%, var(--color-border));
  }

  :global(html[data-theme="dark"]) .person-card[data-gender="male"],
  :global(html.dark) .person-card[data-gender="male"] {
    background: linear-gradient(
      155deg,
      color-mix(in oklab, var(--color-accent-cobalt) 16%, #18181b) 0%,
      color-mix(in oklab, var(--color-accent-cobalt) 7%, #18181b) 100%
    );
    border-color: color-mix(in oklab, var(--color-accent-cobalt) 30%, rgba(255, 255, 255, 0.09));
  }

  :global(html[data-theme="dark"]) .person-card[data-gender="female"],
  :global(html.dark) .person-card[data-gender="female"] {
    background: linear-gradient(
      155deg,
      color-mix(in oklab, var(--color-accent-rose) 16%, #18181b) 0%,
      color-mix(in oklab, var(--color-accent-rose) 7%, #18181b) 100%
    );
    border-color: color-mix(in oklab, var(--color-accent-rose) 30%, rgba(255, 255, 255, 0.09));
  }

  :global(html[data-theme="dark"]) .person-card[data-gender="other"],
  :global(html.dark) .person-card[data-gender="other"] {
    background: linear-gradient(
      155deg,
      color-mix(in oklab, var(--color-accent-violet) 16%, #18181b) 0%,
      color-mix(in oklab, var(--color-accent-violet) 7%, #18181b) 100%
    );
    border-color: color-mix(in oklab, var(--color-accent-violet) 30%, rgba(255, 255, 255, 0.09));
  }

  .person-card[data-gender="male"] .person-avatar-lg {
    background: var(--color-accent-cobalt-soft);
    color: var(--color-accent-cobalt);
    border-color: color-mix(in oklab, var(--color-accent-cobalt) 25%, transparent);
  }

  .person-card[data-gender="female"] .person-avatar-lg {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
    border-color: color-mix(in oklab, var(--color-accent-rose) 25%, transparent);
  }

  .person-card[data-gender="other"] .person-avatar-lg {
    background: var(--color-accent-violet-soft);
    color: var(--color-accent-violet);
    border-color: color-mix(in oklab, var(--color-accent-violet) 25%, transparent);
  }

  .person-card:not([data-gender="unspecified"]) .person-cue {
    background: color-mix(in oklab, var(--color-surface) 64%, transparent);
  }

  :global(html[data-theme="dark"]) .person-card:not([data-gender="unspecified"]) .person-cue,
  :global(html.dark) .person-card:not([data-gender="unspecified"]) .person-cue {
    background: rgba(255, 255, 255, 0.05);
  }

  .person-card-header {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
    padding: 0.85rem 0.75rem 0 0.9rem;
  }

  .person-card-identity {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    border: none;
    background: transparent;
    color: inherit;
    text-align: left;
    padding: 0;
    cursor: pointer;
  }

  .person-avatar-wrap {
    position: relative;
    flex-shrink: 0;
  }

  .avatar-warmth-dot {
    position: absolute;
    right: -1px;
    bottom: -1px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    border: 2px solid var(--color-surface);
    background: var(--color-secondary);
  }

  :global(html[data-theme="dark"]) .avatar-warmth-dot,
  :global(html.dark) .avatar-warmth-dot {
    border-color: #18181b;
  }

  .avatar-warmth-dot[data-status="fresh"] {
    background: var(--color-accent-emerald);
  }

  .avatar-warmth-dot[data-status="due_soon"] {
    background: var(--color-accent-amber);
  }

  .avatar-warmth-dot[data-status="drifting"] {
    background: var(--color-tertiary);
  }

  .person-card-corner {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    flex-shrink: 0;
  }

  .circle-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: 5px;
    font-size: 0.8rem;
    background: color-mix(in srgb, var(--color-secondary) 9%, transparent);
  }

  .pin-toggle-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: none;
    border-radius: 5px;
    background: transparent;
    font-size: 0.78rem;
    cursor: pointer;
    opacity: 0.35;
    transition: opacity 0.14s ease, background-color 0.14s ease, transform 0.14s ease;
  }

  .person-card:hover .pin-toggle-btn,
  .pin-toggle-btn:focus-visible,
  .pin-toggle-btn.pinned {
    opacity: 1;
  }

  .pin-toggle-btn:hover {
    background: color-mix(in srgb, var(--color-secondary) 12%, transparent);
  }

  .pin-toggle-btn.pinned {
    background: var(--color-tertiary-soft);
  }

  .person-card-body-click {
    flex: 1;
    border: none;
    background: transparent;
    color: inherit;
    text-align: left;
    padding: 0.55rem 0.9rem 0.65rem;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    cursor: pointer;
  }

  .person-upcoming-strip {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.32rem 0.55rem;
    border-radius: 6px;
    font-size: 0.74rem;
    font-weight: 600;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    border: 1px solid color-mix(in oklab, var(--color-tertiary) 22%, transparent);
  }

  .person-upcoming-strip[data-source="birthday"] {
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
    border-color: color-mix(in oklab, var(--color-accent-amber) 24%, transparent);
  }

  .person-upcoming-title {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .person-upcoming-when {
    flex-shrink: 0;
    font-weight: 700;
    font-size: 0.7rem;
  }

  .person-card-tags {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.3rem;
    padding: 0 0.9rem 0.65rem;
  }

  .card-tag-pill {
    font-size: 0.69rem;
    font-weight: 600;
    padding: 0.1rem 0.42rem;
    border-radius: 4px;
    border: 1px solid var(--color-border);
    background: color-mix(in oklab, var(--color-surface) 60%, transparent);
    color: var(--color-secondary);
    cursor: pointer;
  }

  .card-tag-pill:hover,
  .card-tag-pill.active {
    background: var(--color-tertiary-soft);
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
  }

  :global(html[data-theme="dark"]) .card-tag-pill,
  :global(html.dark) .card-tag-pill {
    background: rgba(255, 255, 255, 0.05);
    border-color: rgba(255, 255, 255, 0.1);
  }

  .card-tag-more {
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--color-secondary);
  }

  .person-avatar-lg,
  .person-avatar-md {
    border-radius: 50%;
    overflow: hidden;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    background: var(--color-neutral);
    color: var(--color-secondary);
    border: 1px solid var(--color-border);
    flex-shrink: 0;
  }

  .person-avatar-lg {
    width: 48px;
    height: 48px;
    font-size: 0.95rem;
  }

  .person-avatar-md {
    width: 36px;
    height: 36px;
    font-size: 0.78rem;
  }

  .person-avatar-lg img,
  .person-avatar-md img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .person-card-head {
    min-width: 0;
    flex: 1;
  }

  .person-name {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 700;
    line-height: 1.25;
    display: flex;
    align-items: baseline;
    gap: 0.25rem;
    flex-wrap: wrap;
  }

  .person-salutation {
    font-size: 0.76rem;
    font-weight: 600;
    color: var(--color-secondary);
  }

  .person-name-text {
    min-width: 0;
  }

  .person-gender-glyph {
    font-size: 0.8rem;
    font-weight: 700;
    line-height: 1;
  }

  .person-gender-glyph[data-gender="male"] {
    color: var(--color-accent-cobalt);
  }

  .person-gender-glyph[data-gender="female"] {
    color: var(--color-accent-rose);
  }

  .person-gender-glyph[data-gender="other"] {
    color: var(--color-accent-violet);
  }

  .person-nick {
    font-size: 0.76rem;
    color: var(--color-secondary);
    font-weight: 500;
  }

  .person-org {
    font-size: 0.76rem;
    color: var(--color-secondary);
    margin-top: 0.12rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.15rem 0.45rem;
    line-height: 1.3;
  }

  .person-loc {
    white-space: nowrap;
  }

  .person-cue {
    margin: 0;
    padding: 0.45rem 0.6rem;
    border-radius: 6px;
    background: var(--color-surface-subtle, #faf8f4);
    font-size: 0.8rem;
    line-height: 1.4;
    color: var(--color-primary);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }

  .person-cue.muted {
    color: var(--color-secondary);
  }

  :global(html[data-theme="dark"]) .person-cue,
  :global(html.dark) .person-cue {
    background: #222226;
    color: #e4e4e7;
  }

  .person-card-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .bday-chip,
  .intro-chip,
  .warmth-pill,
  .fact-chip {
    font-size: 0.7rem;
    font-weight: 600;
    padding: 0.12rem 0.48rem;
    border-radius: 4px;
    background: color-mix(in srgb, var(--color-secondary) 11%, transparent);
    color: var(--color-secondary);
  }

  .warmth-pill[data-status="due_soon"] {
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
  }

  .warmth-pill[data-status="drifting"] {
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  .warmth-pill[data-status="fresh"] {
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }

  .person-card-footer {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    border-top: 1px solid var(--color-border);
  }

  .card-mini-action {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    min-width: 0;
    min-height: 38px;
    border: none;
    border-right: 1px solid var(--color-border);
    border-radius: 0;
    background: transparent;
    color: var(--color-secondary);
    padding: 0.45rem 0.5rem;
    font-size: 0.78rem;
    font-weight: 600;
    line-height: 1.2;
    white-space: nowrap;
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
    transition: background-color 0.14s ease, color 0.14s ease;
  }

  .card-mini-action-glyph {
    font-size: 0.92rem;
    line-height: 1;
    flex-shrink: 0;
  }

  .card-mini-action-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .card-mini-action:last-child {
    border-right: none;
  }

  .card-mini-action:hover {
    background: var(--color-surface-hover);
    color: var(--color-primary);
  }

  .card-mini-action:active {
    background: var(--color-surface-active);
  }

  .card-mini-action:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: -2px;
  }

  /* List Mode */
  :global(.people-list) {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    background: var(--color-surface);
    overflow: hidden;
  }

  :global(html[data-theme="dark"] .people-list),
  :global(html.dark .people-list) {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.09);
  }

  .people-list-row {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.6rem 0.85rem;
    border-bottom: 1px solid var(--color-border);
  }

  :global(.people-list > :last-child) .people-list-row {
    border-bottom: none;
  }

  .people-list-row.selected {
    background: var(--color-tertiary-soft);
  }

  .people-list-main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 0.7rem;
    border: none;
    background: transparent;
    color: inherit;
    text-align: left;
    padding: 0;
    cursor: pointer;
  }

  .people-list-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .people-list-name {
    font-size: 0.88rem;
    font-weight: 700;
  }

  .people-list-sub {
    font-size: 0.76rem;
    color: var(--color-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .people-list-meta {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
  }

  .people-list-actions {
    display: inline-flex;
    gap: 0.3rem;
  }

  /* Flashcard Mode */
  .flashcard-stage {
    max-width: 560px;
    width: 100%;
    margin: 0.5rem auto;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .flashcard-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--color-secondary);
  }

  .flashcard-card {
    border: 1px solid var(--color-border-strong);
    border-radius: 8px;
    background: var(--color-surface);
    padding: 1.5rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 1rem;
    box-shadow: var(--shadow-card);
  }

  :global(html[data-theme="dark"]) .flashcard-card,
  :global(html.dark) .flashcard-card {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .flashcard-avatar {
    width: 104px;
    height: 104px;
    border-radius: 50%;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--color-neutral);
    border: 2px solid var(--color-border-strong);
    font-size: 2.4rem;
  }

  .flashcard-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .flashcard-eyebrow {
    font-size: 0.7rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: var(--color-tertiary);
  }

  .flashcard-cue-text {
    margin: 0.35rem 0 0.65rem;
    font-size: 1.05rem;
    font-weight: 600;
    line-height: 1.45;
  }

  .flashcard-cue-muted {
    margin: 0.35rem 0 0.65rem;
    font-size: 0.85rem;
    color: var(--color-secondary);
  }

  .flashcard-context-pills {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.4rem;
    font-size: 0.78rem;
    color: var(--color-secondary);
  }

  .flashcard-context-pills span {
    padding: 0.2rem 0.55rem;
    border-radius: 4px;
    background: var(--color-surface-subtle);
    border: 1px solid var(--color-border);
  }

  .flashcard-answer {
    width: 100%;
    padding-top: 1rem;
    border-top: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
  }

  .flashcard-name {
    margin: 0;
    font-size: 1.4rem;
    font-weight: 800;
    color: var(--color-tertiary);
  }

  .flashcard-nick {
    font-size: 0.86rem;
    color: var(--color-secondary);
  }

  .flashcard-facts {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.35rem;
    margin-bottom: 0.3rem;
  }

  .flashcard-controls {
    display: flex;
    justify-content: center;
    gap: 0.55rem;
  }

  /* Empty State */
  .people-empty {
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

  .people-empty p {
    margin: 0;
    max-width: 460px;
  }

  .people-empty-actions {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
    justify-content: center;
  }

  /* Right-Side Dossier Drawer */
  .dossier-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(25, 25, 24, 0.4);
    z-index: 1180;
    display: flex;
    justify-content: flex-end;
  }

  .dossier-drawer {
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

  :global(html[data-theme="dark"]) .dossier-drawer,
  :global(html.dark) .dossier-drawer {
    background: #18181b;
    color: #f4f4f5;
    border-left-color: rgba(255, 255, 255, 0.12);
  }

  .dossier-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 1rem 1.15rem;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
  }

  :global(html[data-theme="dark"]) .dossier-header,
  :global(html.dark) .dossier-header {
    background: #1f1f23;
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }

  .dossier-head-id {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    min-width: 0;
  }

  .dossier-head-text {
    min-width: 0;
  }

  .dossier-name {
    margin: 0;
    font-size: 1.12rem;
    font-weight: 800;
  }

  .dossier-sub {
    font-size: 0.79rem;
    color: var(--color-secondary);
    margin-top: 0.12rem;
  }

  .dossier-close-btn {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    padding: 0;
    border-radius: 5px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-secondary);
    line-height: 1;
    cursor: pointer;
  }

  .dossier-actions-bar {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
    padding: 0.65rem 1.15rem;
    border-bottom: 1px solid var(--color-border);
  }

  .dossier-delete-btn {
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

  .dossier-body {
    flex: 1;
    overflow-y: auto;
    padding: 1rem 1.15rem 2rem;
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
  }

  .dossier-section {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .dossier-section-title {
    margin: 0;
    font-size: 0.74rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary);
  }

  .dossier-cue-box {
    margin: 0;
    padding: 0.65rem 0.8rem;
    border-radius: 6px;
    background: var(--color-tertiary-soft);
    color: var(--color-primary);
    font-size: 0.86rem;
    line-height: 1.5;
  }

  :global(html[data-theme="dark"]) .dossier-cue-box,
  :global(html.dark) .dossier-cue-box {
    color: #f4f4f5;
  }

  .dossier-meta-chips,
  .dossier-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .dossier-kv {
    font-size: 0.82rem;
    color: var(--color-secondary);
  }

  .dossier-kv strong {
    color: var(--color-primary);
  }

  .dossier-inline-link {
    border: none;
    background: transparent;
    padding: 0;
    color: var(--color-tertiary);
    font-weight: 700;
    cursor: pointer;
    font-size: inherit;
  }

  .dossier-facts-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.45rem;
  }

  .dossier-fact-item {
    padding: 0.45rem 0.6rem;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }

  .dossier-fact-label {
    font-size: 0.69rem;
    font-weight: 700;
    color: var(--color-secondary);
  }

  .dossier-fact-val {
    font-size: 0.82rem;
    font-weight: 600;
  }

  .dossier-notes {
    margin: 0;
    font-size: 0.84rem;
    line-height: 1.55;
    white-space: pre-wrap;
  }

  .dossier-muted {
    margin: 0;
    font-size: 0.8rem;
    color: var(--color-secondary);
  }

  .dossier-schedule-list,
  .dossier-memos-list {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .dossier-schedule-card {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    padding: 0.55rem 0.65rem;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
  }

  :global(html[data-theme="dark"]) .dossier-schedule-card,
  :global(html[data-theme="dark"]) .dossier-fact-item,
  :global(html.dark) .dossier-schedule-card,
  :global(html.dark) .dossier-fact-item {
    background: #222226;
    border-color: rgba(255, 255, 255, 0.08);
  }

  .dossier-schedule-main {
    flex: 1;
    min-width: 0;
    border: none;
    background: transparent;
    color: inherit;
    text-align: left;
    padding: 0;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 0.18rem;
  }

  .dossier-schedule-top {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .dossier-schedule-title {
    font-size: 0.84rem;
    font-weight: 700;
  }

  .dossier-schedule-sub {
    font-size: 0.74rem;
    color: var(--color-secondary);
  }

  .dossier-schedule-outcome {
    font-size: 0.77rem;
    color: var(--color-primary);
    margin-top: 0.15rem;
  }

  .dossier-schedule-btns {
    display: inline-flex;
    gap: 0.25rem;
    flex-shrink: 0;
  }

  .dossier-memo-card {
    border: 1px solid var(--color-border);
    border-radius: 6px;
    background: var(--color-surface-subtle);
    color: inherit;
    text-align: left;
    padding: 0.55rem 0.7rem;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .dossier-memo-date {
    font-size: 0.7rem;
    font-weight: 700;
    color: var(--color-secondary);
  }

  .dossier-memo-preview {
    font-size: 0.8rem;
    line-height: 1.4;
  }

  @media (max-width: 679px) {
    .people-list-meta {
      display: none;
    }

    .dossier-facts-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
