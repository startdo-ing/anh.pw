<script lang="ts">
  import SiteIcon from "../SiteIcon.svelte"
  import type { AiFilmItem } from "../../lib/collections/aiFilms"
  import type { Messages } from "../../lib/i18n"
  import { toast } from "../../lib/toast"
  import { copyToClipboard } from "../../lib/ui/overlay"

  interface Props {
    film: AiFilmItem
    onWatch: (film: AiFilmItem) => void
    messages: Messages
  }

  const { film, onWatch, messages }: Props = $props()

  let posterFailed = $state(false)

  function handleWatch(e: MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    onWatch(film)
  }

  async function copyLink(e: MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (await copyToClipboard(film.watchUrl)) toast.success(messages["toast.copiedFilmLink"])
  }
</script>

<article class="film hit-area-card">
  <div class="film__poster">
    {#if film.thumbnailUrl && !posterFailed}
      <img
        src={film.thumbnailUrl}
        alt=""
        loading="lazy"
        decoding="async"
        onerror={() => (posterFailed = true)}
      />
    {:else}
      <span class="film__poster-empty"><SiteIcon name="film" size={28} stroke={1.4} /></span>
    {/if}
    <span class="film__play"><SiteIcon name="play" size={18} /></span>
    {#if film.duration}
      <span class="film__duration">{film.duration}</span>
    {/if}
  </div>

  <div class="film__body">
    <div class="film__meta">
      <span class="film__platform">
        <SiteIcon name="film" size={14} />
        {film.platform}
      </span>
      {#if film.creator}
        <span aria-hidden="true">·</span>
        <span class="film__creator">{film.creator}</span>
      {/if}
      <span class="film__tools">
        <a
          class="film__tool"
          href={film.watchUrl}
          target="_blank"
          rel="noopener noreferrer"
          title={film.sourceDomain}
          aria-label={`${film.title}: ${film.sourceDomain}`}
        >
          <SiteIcon name="external" size={15} />
        </a>
        <button
          type="button"
          class="film__tool"
          title={messages["home.shareLink"]}
          aria-label={`${messages["home.shareLink"]}: ${film.title}`}
          onclick={copyLink}
        >
          <SiteIcon name="share" size={15} />
        </button>
      </span>
    </div>

    <h2 class="film__title">
      <a class="hit-area-stretch" href={film.watchUrl} onclick={handleWatch}>{film.title}</a>
    </h2>
    {#if film.logline}
      <p class="film__logline">{film.logline}</p>
    {/if}
    {#if film.tags.length > 0}
      <p class="film__tags">
        {#each film.tags.slice(0, 3) as tag (tag)}
          <span>#{tag}</span>
        {/each}
      </p>
    {/if}
  </div>
</article>

<style>
  .film {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    min-width: 0;
    overflow: hidden;
    border-radius: 10px;
    background: var(--color-surface);
    box-shadow: var(--ring-card), var(--shadow-card);
    cursor: pointer;
    transition:
      transform 200ms var(--ease-out),
      box-shadow 200ms var(--ease-out);
  }

  .film__poster {
    position: relative;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    background: #171513;
    color: rgb(255 255 255 / 0.5);
  }

  .film__poster img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 380ms var(--ease-out);
  }

  .film__poster-empty {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
  }

  .film__play {
    position: absolute;
    left: 14px;
    bottom: 14px;
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    padding-left: 2px;
    border-radius: 8px;
    background: color-mix(in srgb, #fff 92%, transparent);
    color: #1c1917;
    box-shadow: 0 2px 10px color-mix(in srgb, #000 22%, transparent);
    transition:
      background-color 160ms ease,
      color 160ms ease;
  }

  .film__duration {
    position: absolute;
    right: 12px;
    bottom: 12px;
    padding: 3px 7px;
    border-radius: var(--radius-sm);
    background: rgb(15 13 11 / 0.78);
    color: #fff;
    font-size: 0.76rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
  }

  .film__body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 14px 18px 17px;
  }

  .film__meta {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    min-height: 28px;
    color: var(--color-secondary);
    font-size: 0.8rem;
  }

  .film__platform {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    font-weight: 500;
  }

  .film__creator {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .film__tools {
    display: inline-flex;
    gap: 2px;
    flex-shrink: 0;
    margin: 0 -6px 0 auto;
    padding-left: 8px;
  }

  .film__tool {
    position: relative;
    z-index: 2;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--color-secondary);
    opacity: 0.8;
  }

  .film__tool::before {
    content: "";
    position: absolute;
    inset: -6px -3px;
  }

  .film__title {
    margin: 0;
    font-size: 1.08rem;
    font-weight: 620;
    line-height: 1.32;
    letter-spacing: -0.012em;
    overflow-wrap: anywhere;
  }

  .film__title a {
    color: var(--color-primary);
    text-decoration: none;
    transition: color 150ms ease;
  }

  .film__logline {
    margin: 0;
    color: var(--color-secondary);
    font-size: 0.92rem;
    line-height: 1.55;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
  }

  .film__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
    margin: 2px 0 0;
    color: var(--color-secondary);
    font-size: 0.8rem;
    opacity: 0.85;
  }

  @media (hover: hover) and (pointer: fine) {
    .film:hover {
      transform: translateY(-2px);
      box-shadow:
        var(--ring-card-hover),
        0 12px 26px -18px color-mix(in srgb, var(--color-primary) 34%, transparent);
    }

    .film:hover .film__poster img {
      transform: scale(1.04);
    }

    .film:hover .film__title a {
      color: var(--color-tertiary);
    }

    .film:hover .film__play {
      background: var(--color-tertiary);
      color: #fff;
    }

    .film__tool:hover {
      opacity: 1;
      background: var(--color-surface-hover);
      color: var(--color-primary);
    }
  }

  .film:has(.hit-area-stretch:focus-visible) {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .film :global(.hit-area-stretch:focus-visible) {
    outline: none;
  }

  .film:has(:global(.hit-area-stretch.is-pressed)) {
    background: var(--color-surface-subtle);
    box-shadow: var(--ring-card-hover);
  }

  @media (pointer: coarse) {
    .film__tools {
      gap: 4px;
    }

    .film__tool {
      width: 36px;
      height: 36px;
      margin: -4px 0;
    }

    .film__tool::before {
      inset: -2px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .film,
    .film__poster img,
    .film__title a,
    .film__play {
      transition: none;
    }
  }
</style>
