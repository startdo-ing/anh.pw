<script lang="ts">
  import {
    createOTPInputController,
    OTPInput,
    OTPInputGroup,
    OTPInputSlot,
    type OTPInputController,
  } from "@ui-sdk/svelte/otp-input"
  import { tick } from "svelte"
  import { SPACE_PASSCODE_LENGTH } from "../lib/notes/spacePasscode"

  interface Props {
    value?: string
    label?: string
    masked?: boolean
    invalid?: boolean
    shakeKey?: number
    showKeypad?: boolean
    compact?: boolean
    autoFocus?: boolean
    focusKey?: string | number | null
    disabled?: boolean
    controller?: OTPInputController
    onComplete?: (code: string) => void
    onChange?: (code: string) => void
  }

  let {
    value = $bindable(""),
    label = "4-digit passcode",
    masked = true,
    invalid = false,
    shakeKey = 0,
    showKeypad = false,
    compact = false,
    autoFocus = false,
    focusKey = null,
    disabled = false,
    controller,
    onComplete,
    onChange,
  }: Props = $props()

  const fallbackController = createOTPInputController()
  const activeController = $derived(controller ?? fallbackController)
  const slots = Array.from({ length: SPACE_PASSCODE_LENGTH }, (_, i) => i)
  const keypadRows = [
    ["1", "2", "3"],
    ["4", "5", "6"],
    ["7", "8", "9"],
  ] as const

  let isShaking = $state(false)

  $effect(() => {
    if (!autoFocus || disabled) return
    void focusKey
    let cancelled = false
    let rafId = 0
    let timerId: ReturnType<typeof setTimeout> | undefined

    void tick().then(() => {
      if (cancelled) return
      activeController.focus()
      rafId = requestAnimationFrame(() => {
        if (!cancelled) activeController.focus()
      })
      timerId = setTimeout(() => {
        if (!cancelled) activeController.focus()
      }, 30)
    })

    return () => {
      cancelled = true
      if (rafId) cancelAnimationFrame(rafId)
      if (timerId) clearTimeout(timerId)
    }
  })

  $effect(() => {
    if (shakeKey <= 0) return
    isShaking = false
    let rafId = 0
    let timerId: ReturnType<typeof setTimeout> | undefined

    rafId = requestAnimationFrame(() => {
      isShaking = true
      timerId = setTimeout(() => {
        isShaking = false
      }, 420)
    })

    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      if (timerId) clearTimeout(timerId)
    }
  })

  function appendDigit(digit: string) {
    if (disabled) return
    const current = activeController.getValue()
    if (current.length >= SPACE_PASSCODE_LENGTH) return
    activeController.setValue(`${current}${digit}`)
    activeController.focus()
  }

  function handleBackspace() {
    if (disabled) return
    const current = activeController.getValue()
    if (!current.length) {
      activeController.focus()
      return
    }
    activeController.setValue(current.slice(0, -1))
    activeController.focus()
  }

  function handleClear() {
    if (disabled) return
    activeController.clear()
    activeController.focus()
  }

  function keepFocusOnMouseDown(event: MouseEvent) {
    event.preventDefault()
  }
</script>

<div
  class="passcode-root"
  data-compact={compact ? "" : undefined}
  data-invalid={invalid ? "" : undefined}
  data-shaking={isShaking ? "" : undefined}
>
  <OTPInput
    bind:value
    controller={activeController}
    maxLength={SPACE_PASSCODE_LENGTH}
    pattern="digits"
    inputMode="numeric"
    textAlign="center"
    autoComplete="off"
    aria-label={label}
    aria-invalid={invalid ? "true" : undefined}
    {disabled}
    class="passcode-otp"
    onValueChange={(next) => {
      onChange?.(next)
    }}
    onValueCommit={(code) => {
      onComplete?.(code)
    }}
  >
    <OTPInputGroup class="passcode-slots">
      {#each slots as index (index)}
        <OTPInputSlot {index} class="passcode-slot">
          {#snippet children(state)}
            {#if state.char !== null}
              {#if masked}
                <span class="passcode-dot" data-filled=""></span>
              {:else}
                <span class="passcode-digit">{state.char}</span>
              {/if}
            {:else if state.hasFakeCaret}
              <span class="passcode-caret" aria-hidden="true"></span>
            {:else if masked}
              <span class="passcode-dot-placeholder" aria-hidden="true"></span>
            {/if}
          {/snippet}
        </OTPInputSlot>
      {/each}
    </OTPInputGroup>
  </OTPInput>

  {#if showKeypad}
    <div class="passcode-keypad" role="group" aria-label="Passcode keypad">
      {#each keypadRows as row (row[0])}
        {#each row as digit (digit)}
          <button
            type="button"
            class="passcode-key"
            {disabled}
            onmousedown={keepFocusOnMouseDown}
            onclick={() => appendDigit(digit)}
          >
            {digit}
          </button>
        {/each}
      {/each}
      <button
        type="button"
        class="passcode-key passcode-key-action"
        aria-label="Clear passcode"
        disabled={disabled || value.length === 0}
        onmousedown={keepFocusOnMouseDown}
        onclick={handleClear}
      >
        Clear
      </button>
      <button
        type="button"
        class="passcode-key"
        {disabled}
        onmousedown={keepFocusOnMouseDown}
        onclick={() => appendDigit("0")}
      >
        0
      </button>
      <button
        type="button"
        class="passcode-key passcode-key-action"
        aria-label="Delete last digit"
        disabled={disabled || value.length === 0}
        onmousedown={keepFocusOnMouseDown}
        onclick={handleBackspace}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M10 5a2 2 0 0 0-1.344.519l-6.328 5.74a1 1 0 0 0 0 1.481l6.328 5.741A2 2 0 0 0 10 19h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z" />
          <path d="m12 9 6 6" />
          <path d="m18 9-6 6" />
        </svg>
      </button>
    </div>
  {/if}
</div>

<style>
  .passcode-root {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1.35rem;
    width: 100%;
  }

  .passcode-root[data-compact] {
    width: auto;
    gap: 0;
  }

  .passcode-root :global([data-slot="otp-input"].passcode-otp) {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: text;
  }

  .passcode-root :global([data-slot="otp-input-group"].passcode-slots) {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.85rem;
  }

  .passcode-root[data-compact] :global([data-slot="otp-input-group"].passcode-slots) {
    gap: 0.45rem;
  }

  .passcode-root[data-shaking] :global([data-slot="otp-input-group"].passcode-slots) {
    animation: passcode-shake 380ms cubic-bezier(0.36, 0.07, 0.19, 0.97) both;
  }

  .passcode-root :global([data-slot="otp-input-slot"].passcode-slot) {
    position: relative;
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    margin-inline-start: 0;
    border-radius: 12px;
    border: 1.5px solid var(--color-border-strong, rgba(101, 93, 83, 0.34));
    background: var(--color-surface-subtle, #faf8f4);
    color: var(--color-primary, #1c1917);
    transition:
      border-color 140ms ease,
      background-color 140ms ease,
      box-shadow 140ms ease,
      transform 140ms ease;
  }

  .passcode-root[data-compact] :global([data-slot="otp-input-slot"].passcode-slot) {
    width: 38px;
    height: 40px;
    border-radius: 10px;
  }

  .passcode-root :global([data-slot="otp-input-slot"].passcode-slot[data-filled]) {
    border-color: var(--color-primary, #1c1917);
    background: var(--color-surface, #ffffff);
  }

  .passcode-root :global([data-slot="otp-input-slot"].passcode-slot[data-active]) {
    border-color: var(--color-tertiary, #c84b31);
    background: var(--color-surface, #ffffff);
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--color-tertiary, #c84b31) 18%, transparent);
    transform: scale(1.04);
  }

  .passcode-root[data-invalid] :global([data-slot="otp-input-slot"].passcode-slot) {
    border-color: #dc2626;
    box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.14);
  }

  :global(html[data-theme="dark"]) .passcode-root :global([data-slot="otp-input-slot"].passcode-slot),
  :global(html.dark) .passcode-root :global([data-slot="otp-input-slot"].passcode-slot) {
    background: #1e293b;
    border-color: #334155;
    color: #f8fafc;
  }

  :global(html[data-theme="dark"])
    .passcode-root
    :global([data-slot="otp-input-slot"].passcode-slot[data-filled]),
  :global(html.dark)
    .passcode-root
    :global([data-slot="otp-input-slot"].passcode-slot[data-filled]) {
    border-color: #cbd5e1;
    background: #0f172a;
  }

  :global(html[data-theme="dark"])
    .passcode-root
    :global([data-slot="otp-input-slot"].passcode-slot[data-active]),
  :global(html.dark)
    .passcode-root
    :global([data-slot="otp-input-slot"].passcode-slot[data-active]) {
    border-color: #e06b50;
    background: #0f172a;
    box-shadow: 0 0 0 3px rgba(224, 107, 80, 0.24);
  }

  :global(html[data-theme="dark"])
    .passcode-root[data-invalid]
    :global([data-slot="otp-input-slot"].passcode-slot),
  :global(html.dark)
    .passcode-root[data-invalid]
    :global([data-slot="otp-input-slot"].passcode-slot) {
    border-color: #f87171;
    box-shadow: 0 0 0 3px rgba(248, 113, 113, 0.2);
  }

  .passcode-dot {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--color-primary, #1c1917);
    animation: passcode-dot-pop 160ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  .passcode-root[data-compact] .passcode-dot {
    width: 10px;
    height: 10px;
  }

  .passcode-root[data-invalid] .passcode-dot {
    background: #dc2626;
  }

  :global(html[data-theme="dark"]) .passcode-dot,
  :global(html.dark) .passcode-dot {
    background: #f8fafc;
  }

  :global(html[data-theme="dark"]) .passcode-root[data-invalid] .passcode-dot,
  :global(html.dark) .passcode-root[data-invalid] .passcode-dot {
    background: #f87171;
  }

  .passcode-dot-placeholder {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--color-border-strong, rgba(101, 93, 83, 0.28));
  }

  :global(html[data-theme="dark"]) .passcode-dot-placeholder,
  :global(html.dark) .passcode-dot-placeholder {
    background: #475569;
  }

  .passcode-digit {
    font-size: 1.15rem;
    font-weight: 600;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  .passcode-root[data-compact] .passcode-digit {
    font-size: 0.98rem;
  }

  .passcode-caret {
    width: 2px;
    height: 18px;
    border-radius: 999px;
    background: var(--color-tertiary, #c84b31);
    animation: passcode-caret-blink 1s steps(2, start) infinite;
  }

  .passcode-root[data-compact] .passcode-caret {
    height: 15px;
  }

  .passcode-keypad {
    display: grid;
    grid-template-columns: repeat(3, 60px);
    gap: 0.7rem 1.05rem;
    justify-content: center;
    user-select: none;
  }

  .passcode-key {
    width: 60px;
    height: 60px;
    border-radius: 50%;
    border: 1px solid var(--color-border, rgba(101, 93, 83, 0.2));
    background: var(--color-surface-subtle, #faf8f4);
    color: var(--color-primary, #1c1917);
    font-size: 1.35rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 110ms ease,
      border-color 110ms ease,
      transform 90ms ease;
  }

  .passcode-key:hover:not(:disabled) {
    background: var(--color-surface-hover, #f0ebe1);
    border-color: var(--color-border-strong, rgba(101, 93, 83, 0.34));
  }

  .passcode-key:active:not(:disabled) {
    background: var(--color-surface-active, #e7e0d3);
    transform: scale(0.93);
  }

  .passcode-key:focus-visible {
    outline: 2px solid var(--color-tertiary, #c84b31);
    outline-offset: 2px;
  }

  .passcode-key-action {
    border-color: transparent;
    background: transparent;
    color: var(--color-secondary, #655d53);
    font-size: 0.8rem;
    font-weight: 600;
  }

  .passcode-key-action:hover:not(:disabled) {
    background: var(--color-surface-hover, #f0ebe1);
    border-color: transparent;
    color: var(--color-primary, #1c1917);
  }

  .passcode-key:disabled {
    opacity: 0.32;
    cursor: default;
  }

  :global(html[data-theme="dark"]) .passcode-key,
  :global(html.dark) .passcode-key {
    background: #1e293b;
    border-color: #334155;
    color: #f8fafc;
  }

  :global(html[data-theme="dark"]) .passcode-key:hover:not(:disabled),
  :global(html.dark) .passcode-key:hover:not(:disabled) {
    background: #334155;
    border-color: #475569;
  }

  :global(html[data-theme="dark"]) .passcode-key:active:not(:disabled),
  :global(html.dark) .passcode-key:active:not(:disabled) {
    background: #475569;
  }

  :global(html[data-theme="dark"]) .passcode-key-action,
  :global(html.dark) .passcode-key-action {
    background: transparent;
    border-color: transparent;
    color: #94a3b8;
  }

  :global(html[data-theme="dark"]) .passcode-key-action:hover:not(:disabled),
  :global(html.dark) .passcode-key-action:hover:not(:disabled) {
    background: rgba(148, 163, 184, 0.14);
    border-color: transparent;
    color: #f8fafc;
  }

  @keyframes passcode-dot-pop {
    0% {
      transform: scale(0.35);
      opacity: 0.4;
    }
    100% {
      transform: scale(1);
      opacity: 1;
    }
  }

  @keyframes passcode-caret-blink {
    0%,
    49% {
      opacity: 1;
    }
    50%,
    100% {
      opacity: 0;
    }
  }

  @keyframes passcode-shake {
    0%,
    100% {
      transform: translateX(0);
    }
    20% {
      transform: translateX(-8px);
    }
    40% {
      transform: translateX(8px);
    }
    60% {
      transform: translateX(-5px);
    }
    80% {
      transform: translateX(5px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .passcode-root[data-shaking] :global([data-slot="otp-input-group"].passcode-slots),
    .passcode-dot,
    .passcode-caret {
      animation: none;
    }

    .passcode-root :global([data-slot="otp-input-slot"].passcode-slot),
    .passcode-key {
      transition: none;
    }
  }
</style>
