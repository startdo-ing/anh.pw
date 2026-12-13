<script lang="ts">
  import type { PersonSummaryDto } from "../lib/relationships/peopleHelpers"
  import PersonMentionOverlay from "./PersonMentionOverlay.svelte"

  interface Props {
    value?: string
    mentionedPersonIds?: string[]
    people: PersonSummaryDto[]
    placeholder?: string
    class?: string
    ariaLabel?: string
    disabled?: boolean
    maxlength?: number
    oninput?: (value: string) => void
  }

  let {
    value = $bindable(""),
    mentionedPersonIds = $bindable<string[]>([]),
    people,
    placeholder = "",
    class: className = "",
    ariaLabel = undefined,
    disabled = false,
    maxlength = undefined,
    oninput = undefined,
  }: Props = $props()

  let inputEl = $state<HTMLInputElement | null>(null)
</script>

<input
  bind:this={inputEl}
  type="text"
  class={className}
  bind:value
  {placeholder}
  aria-label={ariaLabel}
  {disabled}
  {maxlength}
  oninput={() => oninput?.(value)}
/>

<PersonMentionOverlay
  {inputEl}
  {value}
  {people}
  format="plain"
  markdownMode={false}
  onChange={(next) => {
    value = next
    oninput?.(next)
  }}
  onMentionSelect={(person) => {
    if (!mentionedPersonIds.includes(person.id)) {
      mentionedPersonIds = [...mentionedPersonIds, person.id]
    }
  }}
/>
