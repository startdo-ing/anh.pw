<script lang="ts">
  import { onMount } from "svelte"
  import type { AiFilmItem } from "../lib/collections/aiFilms"
  import type { Messages } from "../lib/i18n"
  import { toast } from "../lib/toast"
  import { closeDialogSmoothly, copyToClipboard, wireDialogDismiss } from "../lib/ui/overlay"
  import SiteIcon from "./SiteIcon.svelte"

  interface Props {
    film: AiFilmItem | null
    hasPrev: boolean
    hasNext: boolean
    onPrev: () => void
    onNext: () => void
    onClose: () => void
    messages: Messages
  }

  const { film, hasPrev, hasNext, onPrev, onNext, onClose, messages }: Props = $props()

  let dialogEl = $state<HTMLDialogElement | null>(null)
  let linkCopied = $state(false)

  $effect(() => {
    const el = dialogEl
    if (!el) return
    if (film && !el.open) {
      el.showModal()
    } else if (!film && el.open) {
      void closeDialogSmoothly(el)
    }
  })

  onMount(() => {
    if (!dialogEl) return
    return wireDialogDismiss(dialogEl, () => {
      onClose()
    })
  })

  async function copyFilmLink() {
    if (!film) return
    if (await copyToClipboard(film.watchUrl)) {
      linkCopied = true
      toast.success(messages["toast.copiedFilmLink"])
      setTimeout(() => (linkCopied = false), 1800)
    }
  }

  function requestClose() {
    void closeDialogSmoothly(dialogEl)
  }
</script>

<dialog
  bind:this={dialogEl}
  class="cinema-modal"
  closedby="any"
  aria-labelledby="cinema-modal-title"
>
  {#if film}
    <div class="cinema-modal__inner">
      <div class="cinema-modal__header">
        <div class="cinema-modal__title-group">
          <span class="cinema-badge"><SiteIcon name="film" size={13} /> {film.platform}</span>
          <h2 id="cinema-modal-title" class="cinema-modal__title">{film.title}</h2>
        </div>
        <div class="cinema-modal__actions">
          <button
            type="button"
            class="cinema-btn"
            onclick={copyFilmLink}
            aria-label={messages["home.shareLink"]}
            title={messages["home.shareLink"]}
          >
            <SiteIcon name={linkCopied ? "check" : "link"} size={15} />
            <span class="cinema-btn__label">{messages["home.shareLink"]}</span>
          </button>
          <a
            href={film.watchUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="cinema-btn cinema-btn--primary"
          >
            {film.platform}
            <SiteIcon name="external" size={14} />
          </a>
          <button
            type="button"
            class="site-icon-btn"
            onclick={requestClose}
            aria-label={messages["home.closeDrawer"]}
          >
            <SiteIcon name="close" size={18} />
          </button>
        </div>
      </div>

      <div class="cinema-modal__body box-scroll">
        {#if film.embedUrl}
          <div class="cinema-stage">
            <iframe
              src={film.embedUrl}
              title={film.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowfullscreen
            ></iframe>
          </div>
        {:else if film.thumbnailUrl}
          <a
            href={film.watchUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="cinema-poster-link"
          >
            <img src={film.thumbnailUrl} alt={film.title} />
            <span class="cinema-poster-cta">
              <SiteIcon name="play" size={15} />
              {messages["home.watchFilm"]} ({film.platform})
              <SiteIcon name="external" size={14} />
            </span>
          </a>
        {/if}

        <div class="cinema-details">
          <div class="cinema-meta-bar">
            <span><strong>{messages["home.director"]}:</strong> {film.creator ?? film.sourceDomain}</span>
            {#if film.duration}
              <span>·</span>
              <span>{film.duration}</span>
            {/if}
          </div>

          <p class="cinema-logline">{film.logline}</p>

          <a
            href={film.watchUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="cinema-source-link"
          >
            <span class="cinema-source-link__domain"><SiteIcon name="link" size={14} /> {film.sourceDomain}</span>
            <span class="cinema-source-link__url">{film.watchUrl}</span>
            <span class="cinema-source-link__arrow"><SiteIcon name="external" size={14} /></span>
          </a>
        </div>
      </div>

      <div class="cinema-modal__footer">
        <div class="cinema-nav">
          <button type="button" class="site-btn site-btn--sm" disabled={!hasPrev} onclick={onPrev}>
            <SiteIcon name="arrow-left" size={15} />
            {messages["home.prevItem"]}
          </button>
          <button type="button" class="site-btn site-btn--sm" disabled={!hasNext} onclick={onNext}>
            {messages["home.nextItem"]}
            <SiteIcon name="arrow-right" size={15} />
          </button>
        </div>
        {#if film.postSlug}
          <a href={`/posts/${film.postSlug}`} class="cinema-post-link">
            {messages["home.openFullPage"]}
            <SiteIcon name="arrow-right" size={15} />
          </a>
        {/if}
      </div>
    </div>
  {/if}
</dialog>

<style>
  .cinema-modal {
    margin: auto;
    padding: 0;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-xl);
    width: min(860px, calc(100vw - 24px));
    max-height: calc(100dvh - 32px);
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
    .cinema-modal {
      transform: scale(0.96);
    }
  }

  :is(.cinema-modal[open]):where(:not([data-closing])) {
    opacity: 1;
    transform: scale(1);

    @starting-style {
      opacity: 0;
      @media (prefers-reduced-motion: no-preference) {
        transform: scale(0.96);
      }
    }
  }

  .cinema-modal::backdrop {
    background-color: rgba(25, 25, 24, 0);
    backdrop-filter: blur(0px);
    transition-property: background-color, backdrop-filter, display, overlay;
    transition-duration: 220ms;
    transition-timing-function: var(--ease-out);
    transition-behavior: allow-discrete;
  }

  :is(.cinema-modal[open]):where(:not([data-closing]))::backdrop {
    background-color: rgba(25, 25, 24, 0.56);
    backdrop-filter: blur(4px);

    @starting-style {
      background-color: rgba(25, 25, 24, 0);
      backdrop-filter: blur(0px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .cinema-modal,
    .cinema-modal::backdrop {
      transition-duration: 120ms;
      transform: none;
    }
  }

  .cinema-modal__inner {
    display: flex;
    flex-direction: column;
    max-height: calc(100dvh - 34px);
    overflow: hidden;
  }

  .cinema-modal__header {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 18px;
    border-bottom: 1px solid var(--color-border);
  }

  .cinema-modal__title-group {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .cinema-badge {
    flex-shrink: 0;
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 0.72rem;
    font-weight: 700;
    background: color-mix(in srgb, var(--color-tertiary) 14%, transparent);
    color: var(--color-tertiary);
  }

  .cinema-modal__title {
    margin: 0;
    font-size: 1.08rem;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .cinema-modal__actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .cinema-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 6px 10px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-neutral);
    color: var(--color-primary);
    font-size: 0.78rem;
    font-weight: 500;
    text-decoration: none;
  }

  .cinema-btn:hover {
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
    transform: none;
    opacity: 1;
  }

  .cinema-btn--primary {
    background: var(--color-tertiary);
    border-color: var(--color-tertiary);
    color: #fff;
  }

  .cinema-btn--primary:hover {
    background: color-mix(in srgb, var(--color-tertiary) 88%, #000);
    color: #fff;
  }

  .cinema-close {
    width: 30px;
    height: 30px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-secondary);
  }

  .cinema-close:hover {
    color: var(--color-primary);
    background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
    transform: none;
  }

  .cinema-modal__body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .cinema-stage {
    width: 100%;
    aspect-ratio: 16 / 9;
    border-radius: var(--radius-lg);
    overflow: hidden;
    background: #141413;
    border: 1px solid var(--color-border);
  }

  .cinema-stage iframe {
    width: 100%;
    height: 100%;
    border: 0;
    display: block;
  }

  .cinema-poster-link {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    border-radius: var(--radius-lg);
    overflow: hidden;
    border: 1px solid var(--color-border);
    background: #141413;
  }

  .cinema-poster-link img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .cinema-poster-cta {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    padding: 10px 16px;
    border-radius: 999px;
    background: rgba(25, 25, 24, 0.85);
    color: #fff;
    font-size: 0.86rem;
    font-weight: 600;
  }

  .cinema-meta-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 0.84rem;
    color: var(--color-secondary);
    margin-bottom: 8px;
  }

  .cinema-logline {
    margin: 0 0 12px;
    font-size: 0.96rem;
    line-height: 1.6;
    color: var(--color-primary);
  }

  .cinema-source-link {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border-radius: var(--radius-md);
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
    color: var(--color-primary);
    text-decoration: none;
    font-size: 0.8rem;
  }

  .cinema-source-link:hover {
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
  }

  .cinema-source-link__domain {
    flex-shrink: 0;
    font-weight: 600;
  }

  .cinema-source-link__url {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--color-secondary);
  }

  .cinema-source-link__arrow {
    margin-left: auto;
    flex-shrink: 0;
  }

  .cinema-modal__footer {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 18px;
    border-top: 1px solid var(--color-border);
    background: var(--color-neutral);
  }

  .cinema-nav {
    display: flex;
    gap: 6px;
  }

  .cinema-post-link {
    font-size: 0.82rem;
    font-weight: 600;
  }

  @media (max-width: 640px) {
    .cinema-modal {
      width: 100vw;
      max-width: 100vw;
      height: 100dvh;
      max-height: 100dvh;
      margin: 0;
      border: none;
      border-radius: 0;
    }

    .cinema-modal__inner {
      height: 100dvh;
      max-height: 100dvh;
    }

    .cinema-modal__header {
      flex-wrap: wrap;
      padding: max(10px, env(safe-area-inset-top, 0px)) 12px 10px;
      gap: 8px;
    }

    .cinema-modal__body {
      flex: 1 1 auto;
      min-height: 0;
      overscroll-behavior: contain;
      padding-bottom: max(12px, env(safe-area-inset-bottom, 0px));
    }

    .cinema-modal__title-group {
      flex: 1 1 100%;
      min-width: 0;
    }

    .cinema-modal__actions {
      width: 100%;
      justify-content: flex-end;
    }

    .cinema-btn__label {
      display: none;
    }

    .cinema-modal__body {
      padding: 12px;
      gap: 12px;
    }

    .cinema-modal__footer {
      padding: 10px 12px max(10px, env(safe-area-inset-bottom, 0px));
      flex-wrap: wrap;
      gap: 8px;
    }
  }

  /* Icons sit on the text baseline line of their label. */
  .cinema-badge,
  .cinema-poster-cta,
  .cinema-source-link__domain,
  .cinema-source-link__arrow,
  .cinema-post-link {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .cinema-nav :global(.site-btn:disabled) {
    opacity: 0.45;
    pointer-events: none;
  }
</style>
