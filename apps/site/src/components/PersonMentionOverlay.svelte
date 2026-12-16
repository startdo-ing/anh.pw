<script lang="ts">
  import { tick } from "svelte"
  import { formatPersonMentionToken } from "../lib/knowledge/refs"
  import {
    type ActiveMentionMatch,
    applyMentionReplacement,
    computeCaretPopoverRect,
    detectActiveMention,
    filterPeopleForMention,
  } from "../lib/relationships/mentions"
  import {
    getInitials,
    PERSON_CIRCLE_META,
    type PersonSummaryDto,
  } from "../lib/relationships/peopleHelpers"

  interface Props {
    /** Direct `<input>` or `<textarea>` element, OR pass `container` to auto-discover Carta's textarea. */
    inputEl?: HTMLInputElement | HTMLTextAreaElement | null
    container?: HTMLElement | null
    value: string
    people: PersonSummaryDto[]
    format?: "token" | "plain"
    markdownMode?: boolean
    onChange: (nextValue: string) => void
    onMentionSelect?: (person: PersonSummaryDto) => void
  }

  const {
    inputEl = null,
    container = null,
    value,
    people,
    format = "token",
    markdownMode = format === "token",
    onChange,
    onMentionSelect,
  }: Props = $props()

  let activeMatch = $state<ActiveMentionMatch | null>(null)
  let anchorRect = $state<{ top: number; bottom: number; left: number } | null>(null)
  let selectedIndex = $state(0)
  let dismissedAtStart = $state<number | null>(null)
  let currentTargetEl: HTMLInputElement | HTMLTextAreaElement | null = null

  const matches = $derived(
    activeMatch ? filterPeopleForMention(people, activeMatch.query, 8) : [],
  )

  const isOpen = $derived(Boolean(activeMatch && anchorRect && matches.length > 0))

  const popoverPos = $derived.by(() => {
    if (!anchorRect || typeof window === "undefined") return null
    const margin = 8
    const approxWidth = 276
    const approxHeight = Math.min(280, matches.length * 44 + 24)
    const vw = window.innerWidth
    const vh = window.innerHeight

    let left = anchorRect.left
    if (left + approxWidth > vw - margin) {
      left = Math.max(margin, vw - approxWidth - margin)
    }
    if (left < margin) left = margin

    const spaceBelow = vh - anchorRect.bottom - margin
    const preferBelow = spaceBelow >= approxHeight || anchorRect.top < approxHeight
    const top = preferBelow
      ? Math.min(vh - approxHeight - margin, anchorRect.bottom + 4)
      : Math.max(margin, anchorRect.top - approxHeight - 4)

    return { left: Math.round(left), top: Math.round(top) }
  })

  function closePopover(dismissStart?: number) {
    activeMatch = null
    anchorRect = null
    if (dismissStart !== undefined) dismissedAtStart = dismissStart
  }

  function evaluateTarget(el: HTMLInputElement | HTMLTextAreaElement) {
    const caret = el.selectionStart ?? el.value.length
    const found = detectActiveMention(el.value, caret, { markdownMode })
    if (!found) {
      dismissedAtStart = null
      closePopover()
      return
    }
    if (dismissedAtStart !== null && dismissedAtStart === found.start) {
      return
    }
    dismissedAtStart = null
    activeMatch = found
    anchorRect = computeCaretPopoverRect(el, caret)
    selectedIndex = 0
  }

  async function selectPerson(person: PersonSummaryDto) {
    const el = currentTargetEl
    const match = activeMatch
    if (!el || !match) return

    const replacement =
      format === "token"
        ? formatPersonMentionToken(person.id, person.name)
        : `@${person.name}`

    const { nextValue, nextCaret } = applyMentionReplacement(el.value, match, replacement)
    closePopover()

    onChange(nextValue)
    onMentionSelect?.(person)

    await tick()
    el.value = nextValue
    el.focus()
    try {
      el.setSelectionRange(nextCaret, nextCaret)
    } catch {
      // Ignore selection errors on unsupported input types
    }
    el.dispatchEvent(new Event("input", { bubbles: true }))
  }

  $effect(() => {
    const direct = inputEl
    const root = container

    let attachedEl: HTMLInputElement | HTMLTextAreaElement | null = null
    let observer: MutationObserver | null = null

    const findEl = (): HTMLInputElement | HTMLTextAreaElement | null => {
      if (direct) return direct
      if (!root) return null
      return (
        root.querySelector<HTMLTextAreaElement>(".carta-input textarea") ??
        root.querySelector<HTMLTextAreaElement>("textarea") ??
        root.querySelector<HTMLInputElement>("input[type='text']")
      )
    }

    const onInputOrClick = () => {
      if (!attachedEl) return
      evaluateTarget(attachedEl)
    }

    const onKeyDown = (e: Event) => {
      const ke = e as KeyboardEvent
      if (!isOpen) return
      if (ke.key === "ArrowDown") {
        ke.preventDefault()
        ke.stopPropagation()
        selectedIndex = (selectedIndex + 1) % matches.length
      } else if (ke.key === "ArrowUp") {
        ke.preventDefault()
        ke.stopPropagation()
        selectedIndex = (selectedIndex - 1 + matches.length) % matches.length
      } else if (ke.key === "Enter" || ke.key === "Tab") {
        const chosen = matches[selectedIndex]
        if (chosen) {
          ke.preventDefault()
          ke.stopPropagation()
          void selectPerson(chosen)
        }
      } else if (ke.key === "Escape") {
        ke.preventDefault()
        ke.stopPropagation()
        closePopover(activeMatch?.start)
      }
    }

    const onKeyUp = (e: Event) => {
      const ke = e as KeyboardEvent
      if (!attachedEl) return
      if (ke.key === "ArrowLeft" || ke.key === "ArrowRight" || ke.key === "Home" || ke.key === "End") {
        evaluateTarget(attachedEl)
      }
    }

    const onBlur = () => {
      setTimeout(() => {
        if (document.activeElement !== attachedEl) {
          closePopover()
        }
      }, 150)
    }

    const attach = (el: HTMLInputElement | HTMLTextAreaElement | null) => {
      if (attachedEl === el) return
      if (attachedEl) {
        attachedEl.removeEventListener("input", onInputOrClick)
        attachedEl.removeEventListener("click", onInputOrClick)
        attachedEl.removeEventListener("keydown", onKeyDown, true)
        attachedEl.removeEventListener("keyup", onKeyUp)
        attachedEl.removeEventListener("blur", onBlur)
      }
      attachedEl = el
      currentTargetEl = el
      if (el) {
        el.addEventListener("input", onInputOrClick)
        el.addEventListener("click", onInputOrClick)
        el.addEventListener("keydown", onKeyDown, true)
        el.addEventListener("keyup", onKeyUp)
        el.addEventListener("blur", onBlur)
      }
    }

    attach(findEl())

    if (!direct && root) {
      observer = new MutationObserver(() => {
        attach(findEl())
      })
      observer.observe(root, { childList: true, subtree: true })
    }

    return () => {
      observer?.disconnect()
      attach(null)
    }
  })

  $effect(() => {
    // Keep selection index in bounds when matches shrink
    if (selectedIndex >= matches.length) {
      selectedIndex = Math.max(0, matches.length - 1)
    }
    void value
  })
</script>

{#if isOpen && popoverPos}
  <div
    class="pmo-popover"
    role="listbox"
    aria-label="Mention a contact"
    style="left: {popoverPos.left}px; top: {popoverPos.top}px;"
  >
    {#each matches as person, idx (person.id)}
      <button
        type="button"
        class="pmo-item"
        role="option"
        aria-selected={idx === selectedIndex}
        data-active={idx === selectedIndex}
        onmousedown={(e) => {
          e.preventDefault()
          void selectPerson(person)
        }}
      >
        <span class="pmo-avatar">
          {#if person.avatarUrl}
            <img src={person.avatarUrl} alt="" />
          {:else}
            {getInitials(person.name)}
          {/if}
        </span>
        <span class="pmo-info">
          <span class="pmo-name">
            {person.name}
            {#if person.nickname}
              <span class="pmo-nick">({person.nickname})</span>
            {/if}
          </span>
          {#if person.role || person.organization}
            <span class="pmo-sub">
              {[person.role, person.organization].filter(Boolean).join(" @ ")}
            </span>
          {/if}
        </span>
        <span class="pmo-circle" title={PERSON_CIRCLE_META[person.circle].label}>
          {PERSON_CIRCLE_META[person.circle].icon}
        </span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .pmo-popover {
    position: fixed;
    z-index: 1300;
    width: 276px;
    max-height: 280px;
    overflow-y: auto;
    padding: 0.3rem;
    border-radius: 10px;
    border: 1px solid var(--color-border, #e5e7eb);
    background: var(--color-surface, #fff);
    color: var(--color-text, #111827);
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.16);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  :global(html[data-theme="dark"]) .pmo-popover,
  :global(html.dark) .pmo-popover {
    background: #1f1f23;
    border-color: rgba(255, 255, 255, 0.14);
  }

  .pmo-item {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    width: 100%;
    padding: 0.4rem 0.5rem;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }

  .pmo-item[data-active="true"],
  .pmo-item:hover {
    background: var(--color-surface-hover, rgba(37, 99, 235, 0.1));
  }

  .pmo-avatar {
    width: 26px;
    height: 26px;
    border-radius: 999px;
    overflow: hidden;
    background: var(--color-surface-elevated, #f3f4f6);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.7rem;
    font-weight: 600;
    flex-shrink: 0;
  }

  .pmo-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .pmo-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .pmo-name {
    font-size: 0.83rem;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .pmo-nick {
    font-weight: 400;
    color: var(--color-text-muted);
  }

  .pmo-sub {
    font-size: 0.72rem;
    color: var(--color-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .pmo-circle {
    font-size: 0.8rem;
    flex-shrink: 0;
  }
</style>
