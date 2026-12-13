<script lang="ts">
  import {
    computePersonWarmth,
    getInitials,
    PERSON_CIRCLE_META,
    type PersonSummaryDto,
  } from "../lib/relationships/peopleHelpers"
  import { toast } from "../lib/toast"

  interface Props {
    people: PersonSummaryDto[]
    todayDateStr: string
    onOpenPerson: (personId: string) => void
    onCreateMr?: (personId: string) => void
    onOpenScopedSearch?: (person: PersonSummaryDto) => void
    onPersonCreated: (person: PersonSummaryDto) => void
    onOpenCreatePersonModal?: (prefillName: string) => void
  }

  const {
    people,
    todayDateStr,
    onOpenPerson,
    onCreateMr,
    onOpenScopedSearch,
    onPersonCreated,
    onOpenCreatePersonModal,
  }: Props = $props()

  type HoverState =
    | { kind: "linked"; personId: string; rect: DOMRect }
    | { kind: "unlinked"; mentionName: string; rect: DOMRect }

  let hoverState = $state<HoverState | null>(null)
  let pointerInsideCard = false
  let showTimer: ReturnType<typeof setTimeout> | null = null
  let hideTimer: ReturnType<typeof setTimeout> | null = null
  let creatingName = $state<string | null>(null)

  const peopleById = $derived(new Map(people.map((p) => [p.id, p])))

  const activePerson = $derived(
    hoverState?.kind === "linked" ? (peopleById.get(hoverState.personId) ?? null) : null,
  )

  const activeWarmth = $derived(
    activePerson ? computePersonWarmth(activePerson, todayDateStr) : null,
  )

  const cardPos = $derived.by(() => {
    if (!hoverState || typeof window === "undefined") return null
    const margin = 10
    const approxW = 290
    const approxH = hoverState.kind === "linked" ? 210 : 128
    const vw = window.innerWidth
    const vh = window.innerHeight

    let left = hoverState.rect.left
    if (left + approxW > vw - margin) {
      left = Math.max(margin, vw - approxW - margin)
    }
    if (left < margin) left = margin

    const spaceBelow = vh - hoverState.rect.bottom - margin
    const top =
      spaceBelow >= approxH || hoverState.rect.top < approxH
        ? Math.min(vh - approxH - margin, hoverState.rect.bottom + 6)
        : Math.max(margin, hoverState.rect.top - approxH - 6)

    return { left: Math.round(left), top: Math.round(top) }
  })

  function clearTimers() {
    if (showTimer) {
      clearTimeout(showTimer)
      showTimer = null
    }
    if (hideTimer) {
      clearTimeout(hideTimer)
      hideTimer = null
    }
  }

  function scheduleHide() {
    if (hideTimer) clearTimeout(hideTimer)
    hideTimer = setTimeout(() => {
      hideTimer = null
      if (!pointerInsideCard) {
        hoverState = null
      }
    }, 180)
  }

  async function quickCreatePerson(name: string) {
    if (creatingName) return
    creatingName = name
    try {
      const res = await fetch("/api/notes/people", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        person?: PersonSummaryDto
        error?: string
        message?: string
      }
      if (!res.ok || !data.ok || !data.person) {
        toast.error(data.message ?? data.error ?? "Failed to create contact")
        return
      }
      onPersonCreated(data.person)
      toast.success(`Added ${data.person.name} to People`, {
        action: {
          label: "Open",
          onClick: () => onOpenPerson(data.person!.id),
        },
      })
      hoverState = null
    } catch {
      toast.error("Failed to create contact")
    } finally {
      creatingName = null
    }
  }

  $effect(() => {
    if (typeof document === "undefined") return

    const onMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      const el = target?.closest<HTMLElement>("[data-person-mention]")
      if (!el) return
      clearTimers()
      const kind = el.dataset.personMention
      const rect = el.getBoundingClientRect()
      showTimer = setTimeout(() => {
        showTimer = null
        if (kind === "linked" && el.dataset.personId) {
          hoverState = { kind: "linked", personId: el.dataset.personId, rect }
        } else if (kind === "unlinked" && el.dataset.mentionName) {
          hoverState = { kind: "unlinked", mentionName: el.dataset.mentionName, rect }
        }
      }, 140)
    }

    const onMouseOut = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      const el = target?.closest<HTMLElement>("[data-person-mention]")
      if (!el) return
      if (showTimer) {
        clearTimeout(showTimer)
        showTimer = null
      }
      scheduleHide()
    }

    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      const el = target?.closest<HTMLElement>("[data-person-mention]")
      if (!el) return
      const kind = el.dataset.personMention
      if (kind === "linked" && el.dataset.personId) {
        e.preventDefault()
        e.stopPropagation()
        hoverState = null
        onOpenPerson(el.dataset.personId)
      } else if (kind === "unlinked" && el.dataset.mentionName) {
        e.preventDefault()
        e.stopPropagation()
        clearTimers()
        hoverState = {
          kind: "unlinked",
          mentionName: el.dataset.mentionName,
          rect: el.getBoundingClientRect(),
        }
      }
    }

    document.addEventListener("mouseover", onMouseOver)
    document.addEventListener("mouseout", onMouseOut)
    document.addEventListener("click", onClick, true)
    return () => {
      clearTimers()
      document.removeEventListener("mouseover", onMouseOver)
      document.removeEventListener("mouseout", onMouseOut)
      document.removeEventListener("click", onClick, true)
    }
  })
</script>

{#if hoverState && cardPos}
  <div
    class="pmhc-card"
    role="dialog"
    aria-label="Contact preview"
    style="left: {cardPos.left}px; top: {cardPos.top}px;"
    onmouseenter={() => {
      pointerInsideCard = true
      if (hideTimer) {
        clearTimeout(hideTimer)
        hideTimer = null
      }
    }}
    onmouseleave={() => {
      pointerInsideCard = false
      scheduleHide()
    }}
  >
    {#if hoverState.kind === "linked" && activePerson}
      <div class="pmhc-head">
        <span class="pmhc-avatar">
          {#if activePerson.avatarUrl}
            <img src={activePerson.avatarUrl} alt={activePerson.name} />
          {:else}
            {getInitials(activePerson.name)}
          {/if}
        </span>
        <div class="pmhc-id">
          <div class="pmhc-name">{activePerson.name}</div>
          {#if activePerson.role || activePerson.organization}
            <div class="pmhc-sub">
              {[activePerson.role, activePerson.organization].filter(Boolean).join(" @ ")}
            </div>
          {/if}
        </div>
      </div>

      <div class="pmhc-chips">
        <span class="pmhc-chip">
          {PERSON_CIRCLE_META[activePerson.circle].icon} {PERSON_CIRCLE_META[activePerson.circle].label}
        </span>
        {#if activeWarmth}
          <span class="pmhc-chip" data-status={activeWarmth.status}>{activeWarmth.label}</span>
        {/if}
      </div>

      {#if activePerson.memoryCue}
        <p class="pmhc-cue">🧠 {activePerson.memoryCue}</p>
      {/if}

      <div class="pmhc-actions">
        <button
          type="button"
          class="pmhc-btn pmhc-btn-primary"
          onclick={() => {
            const id = activePerson.id
            hoverState = null
            onOpenPerson(id)
          }}
        >
          Open Sidebar
        </button>
        {#if onCreateMr}
          <button
            type="button"
            class="pmhc-btn"
            onclick={() => {
              const id = activePerson.id
              hoverState = null
              onCreateMr(id)
            }}
          >
            🤝 MR
          </button>
        {/if}
        {#if onOpenScopedSearch}
          <button
            type="button"
            class="pmhc-btn"
            title="Search {activePerson.name}"
            onclick={() => {
              const p = activePerson
              hoverState = null
              onOpenScopedSearch(p)
            }}
          >
            🔍
          </button>
        {/if}
      </div>
    {:else if hoverState.kind === "linked"}
      <div class="pmhc-unlinked-title">Contact unavailable</div>
      <p class="pmhc-unlinked-sub">This contact may have been removed from People.</p>
    {:else if hoverState.kind === "unlinked"}
      <div class="pmhc-unlinked-title">@{hoverState.mentionName}</div>
      <p class="pmhc-unlinked-sub">Not in People yet</p>
      <div class="pmhc-actions">
        <button
          type="button"
          class="pmhc-btn pmhc-btn-primary"
          disabled={creatingName !== null}
          onclick={() => void quickCreatePerson(hoverState!.kind === "unlinked" ? hoverState!.mentionName : "")}
        >
          {creatingName ? "Creating…" : `+ Quick create "${hoverState.mentionName}"`}
        </button>
        {#if onOpenCreatePersonModal}
          <button
            type="button"
            class="pmhc-btn"
            onclick={() => {
              const n = hoverState!.kind === "unlinked" ? hoverState!.mentionName : ""
              hoverState = null
              onOpenCreatePersonModal(n)
            }}
          >
            Details…
          </button>
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .pmhc-card {
    position: fixed;
    z-index: 130;
    width: 290px;
    padding: 0.75rem;
    border-radius: 12px;
    border: 1px solid var(--color-border, #e5e7eb);
    background: var(--color-surface, #fff);
    color: var(--color-text, #111827);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  :global(html[data-theme="dark"]) .pmhc-card,
  :global(html.dark) .pmhc-card {
    background: #1f1f23;
    border-color: rgba(255, 255, 255, 0.14);
  }

  .pmhc-head {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }

  .pmhc-avatar {
    width: 36px;
    height: 36px;
    border-radius: 999px;
    overflow: hidden;
    background: var(--color-surface-elevated, #f3f4f6);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.78rem;
    font-weight: 700;
    flex-shrink: 0;
  }

  .pmhc-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .pmhc-id {
    min-width: 0;
  }

  .pmhc-name {
    font-size: 0.9rem;
    font-weight: 700;
  }

  .pmhc-sub,
  .pmhc-unlinked-sub {
    margin: 0;
    font-size: 0.76rem;
    color: var(--color-text-muted);
  }

  .pmhc-unlinked-title {
    font-size: 0.9rem;
    font-weight: 700;
  }

  .pmhc-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .pmhc-chip {
    font-size: 0.72rem;
    padding: 0.14rem 0.45rem;
    border-radius: 999px;
    border: 1px solid var(--color-border);
  }

  .pmhc-chip[data-status="drifting"] {
    border-color: rgba(220, 38, 38, 0.4);
    color: #dc2626;
  }

  .pmhc-cue {
    margin: 0;
    font-size: 0.78rem;
    color: var(--color-text-muted);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .pmhc-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .pmhc-btn {
    padding: 0.28rem 0.58rem;
    border-radius: 7px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: inherit;
    font-size: 0.76rem;
    font-weight: 600;
    cursor: pointer;
  }

  .pmhc-btn-primary {
    background: var(--color-accent, #2563eb);
    border-color: var(--color-accent, #2563eb);
    color: #fff;
  }
</style>
