<script lang="ts">
  import { onMount } from "svelte"
  import type { Messages } from "../lib/i18n"
  import { closeDialogSmoothly, wireDialogDismiss } from "../lib/ui/overlay"

  interface Props {
    open: boolean
    releaseLabel: string
    totalPosts: number
    totalFilms: number
    totalNotes: number
    onClose: () => void
    messages: Messages
  }

  const {
    open,
    releaseLabel,
    totalPosts,
    totalFilms,
    totalNotes,
    onClose,
    messages,
  }: Props = $props()

  let dialogEl = $state<HTMLDialogElement | null>(null)

  $effect(() => {
    const el = dialogEl
    if (!el) return
    if (open && !el.open) {
      el.showModal()
    } else if (!open && el.open) {
      void closeDialogSmoothly(el)
    }
  })

  onMount(() => {
    if (!dialogEl) return
    return wireDialogDismiss(dialogEl, onClose)
  })

  function requestClose() {
    void closeDialogSmoothly(dialogEl)
  }
</script>

<dialog
  bind:this={dialogEl}
  class="colophon-modal"
  closedby="any"
  aria-labelledby="colophon-modal-title"
>
  <div class="colophon-card">
    <div class="colophon-header">
      <h1 id="colophon-modal-title" class="colophon-title">✨ {messages["home.colophon"]}</h1>
      <button
        type="button"
        class="colophon-close"
        onclick={requestClose}
        aria-label={messages["home.closeDrawer"]}
      >
        ✕
      </button>
    </div>

    <div class="colophon-body">
      <p class="colophon-desc">{messages["footer.tagline"]} · <code>{releaseLabel}</code></p>

      <div class="colophon-stats">
        <div class="colophon-stat">
          <strong>{totalPosts}</strong>
          <span class="meta">{messages["home.viewStream"]}</span>
        </div>
        <div class="colophon-stat">
          <strong>{totalFilms}</strong>
          <span class="meta">{messages["home.viewFilms"]}</span>
        </div>
        <div class="colophon-stat">
          <strong>{totalNotes}</strong>
          <span class="meta">{messages["home.viewNotes"]}</span>
        </div>
      </div>

      <h2 class="colophon-sub">⌨️ {messages["home.shortcuts"]}</h2>
      <ul class="shortcut-list">
        <li><kbd>⌘K</kbd> / <kbd>Ctrl+K</kbd> <span>{messages["search.label"]}</span></li>
        <li><kbd>[</kbd> <span>{messages["home.sidebarToggle"]}</span></li>
        <li><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>A</kbd> <span>{messages["home.colsLabel"]}</span></li>
        <li><kbd>R</kbd> <span>{messages["home.surpriseMe"]}</span></li>
      </ul>

      <div class="colophon-links">
        <a href="/features">{messages["nav.features"]}</a>
        <a href="/about">{messages["nav.about"]}</a>
        <a href="/tags">{messages["nav.tags"]}</a>
        <a href="/affiliate">{messages["nav.affiliate"]}</a>
        <a href="/legal">{messages["nav.legal"]}</a>
      </div>
    </div>
  </div>
</dialog>

<style>
  .colophon-modal {
    margin: auto;
    padding: 0;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-xl);
    width: min(460px, calc(100vw - 24px));
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: var(--shadow-modal);
    overflow: hidden;
    opacity: 0;
    transition-property: opacity, transform, display, overlay;
    transition-duration: 220ms;
    transition-timing-function: var(--ease-out);
    transition-behavior: allow-discrete;
  }

  @media (prefers-reduced-motion: no-preference) {
    .colophon-modal {
      transform: scale(0.96);
    }
  }

  :is(.colophon-modal[open]):where(:not([data-closing])) {
    opacity: 1;
    transform: scale(1);
    @starting-style {
      opacity: 0;
      @media (prefers-reduced-motion: no-preference) {
        transform: scale(0.96);
      }
    }
  }

  .colophon-modal::backdrop {
    background-color: rgba(25, 25, 24, 0);
    transition-property: background-color, display, overlay;
    transition-duration: 220ms;
    transition-timing-function: var(--ease-out);
    transition-behavior: allow-discrete;
  }

  :is(.colophon-modal[open]):where(:not([data-closing]))::backdrop {
    background-color: rgba(25, 25, 24, 0.45);
    @starting-style {
      background-color: rgba(25, 25, 24, 0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .colophon-modal,
    .colophon-modal::backdrop {
      transition-duration: 120ms;
      transform: none;
    }
  }

  .colophon-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 16px;
    border-bottom: 1px solid var(--color-border);
  }

  .colophon-title {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
  }

  .colophon-close {
    width: 28px;
    height: 28px;
    padding: 0;
    justify-content: center;
    background: transparent;
    border: 1px solid var(--color-border);
    color: var(--color-secondary);
  }

  .colophon-close:hover {
    color: var(--color-primary);
    transform: none;
  }

  .colophon-body {
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .colophon-desc {
    margin: 0;
    font-size: 0.88rem;
    color: var(--color-secondary);
  }

  .colophon-stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }

  .colophon-stat {
    padding: 10px;
    border-radius: var(--radius-md);
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }

  .colophon-stat strong {
    font-size: 1.15rem;
    color: var(--color-tertiary);
  }

  .colophon-sub {
    margin: 4px 0 0;
    font-size: 0.82rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary);
  }

  .shortcut-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 0.84rem;
  }

  .shortcut-list li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 10px;
    border-radius: var(--radius-md);
    background: var(--color-neutral);
  }

  kbd {
    padding: 2px 6px;
    border-radius: 4px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    font-family: ui-monospace, monospace;
    font-size: 0.74rem;
    color: var(--color-primary);
  }

  .colophon-links {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    padding-top: 8px;
    border-top: 1px solid var(--color-border);
    font-size: 0.82rem;
  }

  @media (max-width: 640px) {
    .colophon-modal {
      width: 100vw;
      max-width: 100vw;
      height: 100dvh;
      max-height: 100dvh;
      margin: 0;
      border: none;
      border-radius: 0;
    }

    .colophon-header {
      padding-top: max(14px, env(safe-area-inset-top, 0px));
    }

    .colophon-body {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding-bottom: max(16px, env(safe-area-inset-bottom, 0px));
    }
  }
</style>
