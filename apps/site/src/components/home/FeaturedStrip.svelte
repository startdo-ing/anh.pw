<script lang="ts">
  import SiteIcon from "../SiteIcon.svelte"
  import type { AiFilmItem } from "../../lib/collections/aiFilms"
  import type { Messages } from "../../lib/i18n"
  import { toast } from "../../lib/toast"
  import { copyToClipboard } from "../../lib/ui/overlay"

  interface Props {
    film: AiFilmItem | null
    filmsCount: number
    quote: { text: string; author: string; slug: string }
    canShuffle: boolean
    onWatchFilm: (film: AiFilmItem) => void
    onOpenFilms: () => void
    onShuffleQuote: () => void
    onRandom: () => void
    onOpenPlayground: () => void
    onHide: () => void
    messages: Messages
  }

  const {
    film,
    filmsCount,
    quote,
    canShuffle,
    onWatchFilm,
    onOpenFilms,
    onShuffleQuote,
    onRandom,
    onOpenPlayground,
    onHide,
    messages,
  }: Props = $props()

  let posterFailed = $state(false)

  async function copy(url: string, message: string) {
    if (await copyToClipboard(url)) toast.success(message)
  }
</script>

<section class="featured" aria-labelledby="home-featured-title">
  <div class="featured__head">
    <h2 id="home-featured-title" class="featured__title">{messages["home.featuredTitle"]}</h2>
    <button type="button" class="site-btn site-btn--quiet site-btn--sm" onclick={onHide}>
      <SiteIcon name="eye-off" size={15} />
      {messages["home.spotlightHide"]}
    </button>
  </div>

  <div class="featured__row" data-with-film={film ? "true" : undefined}>
    {#if film}
      <article class="ft ft--film">
        {#if film.thumbnailUrl && !posterFailed}
          <img
            class="ft__poster"
            src={film.thumbnailUrl}
            alt=""
            loading="lazy"
            decoding="async"
            onerror={() => (posterFailed = true)}
          />
        {/if}
        <div class="ft__scrim" aria-hidden="true"></div>

        <div class="ft__top">
          <span class="ft__kicker">
            <SiteIcon name="film" size={15} />
            {messages["home.featuredFilm"]}
          </span>
          <span class="ft__film-tools">
            <a
              class="ft__source"
              href={film.watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={film.watchUrl}
            >
              {film.platform}
              <SiteIcon name="external" size={13} />
            </a>
            <button
              type="button"
              class="ft__ghost ft__ghost--icon"
              title={messages["home.shareLink"]}
              aria-label={`${messages["home.shareLink"]}: ${film.title}`}
              onclick={() => copy(film.watchUrl, messages["toast.copiedFilmLink"])}
            >
              <SiteIcon name="share" size={16} />
            </button>
          </span>
        </div>

        <div class="ft__film-body">
          <h3 class="ft__film-title">{film.title}</h3>
          <p class="ft__film-meta">
            {[film.creator, film.duration].filter(Boolean).join(" · ")}
          </p>
          <div class="ft__actions">
            <button type="button" class="ft__watch" onclick={() => onWatchFilm(film)}>
              <SiteIcon name="play" size={15} />
              {messages["home.watchFilm"]}
            </button>
            <button type="button" class="ft__ghost" onclick={onOpenFilms}>
              {messages["home.allFilms"].replace("{count}", String(filmsCount))}
            </button>
          </div>
        </div>
      </article>
    {/if}

    <article class="ft ft--quote">
      <div class="ft__top">
        <span class="ft__kicker">
          <SiteIcon name="quote" size={15} />
          {messages["home.quoteSpark"]}
        </span>
        <span class="ft__tools">
          {#if canShuffle}
            <button
              type="button"
              class="site-icon-btn"
              title={messages["home.shuffle"]}
              aria-label={messages["home.shuffle"]}
              onclick={onShuffleQuote}
            >
              <SiteIcon name="refresh" size={16} />
            </button>
          {/if}
          {#if quote.slug}
            <button
              type="button"
              class="site-icon-btn"
              title={messages["home.shareLink"]}
              aria-label={messages["home.shareLink"]}
              onclick={() =>
                copy(
                  `${window.location.origin}/quotes/${encodeURIComponent(quote.slug)}`,
                  messages["toast.copiedQuoteLink"],
                )}
            >
              <SiteIcon name="share" size={16} />
            </button>
          {/if}
        </span>
      </div>
      <blockquote class="ft__quote" aria-live="polite">
        <p>{quote.text}</p>
        <footer>{quote.author}</footer>
      </blockquote>
    </article>

    <article class="ft ft--play">
      <div class="ft__top">
        <span class="ft__kicker">
          <SiteIcon name="dice" size={15} />
          {messages["home.playgroundSpot"]}
        </span>
      </div>
      <p class="ft__desc">{messages["home.serendipityDesc"]}</p>
      <div class="ft__actions ft__actions--end">
        <button type="button" class="site-btn site-btn--solid site-btn--sm" onclick={onRandom}>
          {messages["home.rollGem"]}
        </button>
        <button type="button" class="site-btn site-btn--quiet site-btn--sm" onclick={onOpenPlayground}>
          {messages["home.viewPlayground"]}
          <SiteIcon name="arrow-right" size={15} />
        </button>
      </div>
    </article>
  </div>
</section>

<style>
  .featured {
    padding-bottom: clamp(28px, 4vw, 44px);
  }

  .featured__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 40px;
    margin-bottom: 8px;
  }

  .featured__title {
    margin: 0;
    color: var(--color-secondary);
    font-size: 0.88rem;
    font-weight: 500;
    letter-spacing: 0;
  }

  .featured__row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }

  .featured__row[data-with-film="true"] {
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr) minmax(0, 1fr);
  }

  .ft {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
    min-height: 228px;
    padding: 16px 18px 18px;
    overflow: hidden;
    border-radius: var(--radius-xl);
    background: var(--color-surface);
    box-shadow: var(--ring-card);
  }

  .ft__top {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 28px;
  }

  .ft__kicker {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    color: var(--color-secondary);
    font-size: 0.82rem;
    font-weight: 500;
    white-space: nowrap;
  }

  .ft__tools {
    display: inline-flex;
    gap: 2px;
    margin: -4px -8px -4px 0;
  }

  .ft__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .ft__actions--end {
    margin-top: auto;
  }

  /* ── Film: the only dark surface on the page, because it is a screen ── */
  .ft--film {
    justify-content: space-between;
    background: #171513;
    box-shadow: none;
    color: #fff;
  }

  .ft__poster {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    /* Video thumbnails are often letterboxed: crop past the black bars. */
    transform: scale(1.36);
  }

  .ft__film-tools {
    display: inline-flex;
    align-items: center;
    gap: 14px;
    margin: -6px -6px -6px 0;
  }

  .ft__scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      to top,
      rgb(15 13 11 / 0.92) 0%,
      rgb(15 13 11 / 0.55) 46%,
      rgb(15 13 11 / 0.28) 100%
    );
  }

  .ft--film .ft__kicker {
    color: rgb(255 255 255 / 0.86);
  }

  .ft__source {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: rgb(255 255 255 / 0.86);
    font-size: 0.82rem;
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
  }

  .ft__source::before {
    content: "";
    position: absolute;
    inset: -10px -8px;
  }

  .ft__film-body {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .ft__film-title {
    margin: 0;
    color: #fff;
    font-size: 1.4rem;
    font-weight: 650;
    line-height: 1.2;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }

  .ft__film-meta {
    margin: 0 0 10px;
    color: rgb(255 255 255 / 0.74);
    font-size: 0.86rem;
  }

  .ft__watch,
  .ft__ghost {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-height: 40px;
    padding: 0 16px;
    border-radius: 999px;
    font-size: 0.88rem;
    font-weight: 550;
    line-height: 1;
    opacity: 1;
    transition:
      background-color 150ms ease,
      transform var(--duration-press) var(--ease-out);
  }

  .ft__watch {
    background: #fff;
    color: #171513;
  }

  .ft__ghost {
    background: rgb(255 255 255 / 0.14);
    color: #fff;
    font-weight: 500;
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
  }

  .ft__ghost--icon {
    width: 40px;
    padding: 0;
    flex-shrink: 0;
  }

  @media (hover: hover) and (pointer: fine) {
    .ft__watch:hover {
      background: rgb(255 255 255 / 0.9);
    }

    .ft__ghost:hover {
      background: rgb(255 255 255 / 0.24);
    }

    .ft__source:hover {
      color: #fff;
    }
  }

  .ft--film :global(button:focus-visible),
  .ft--film :global(a:focus-visible) {
    outline-color: #fff;
  }

  /* ── Quote ── */
  .ft__quote {
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: center;
    gap: 10px;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .ft__quote p {
    margin: 0;
    color: var(--color-primary);
    font-family: var(--font-family-serif);
    font-size: 1.3rem;
    line-height: 1.4;
    overflow-wrap: anywhere;
    text-wrap: pretty;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    overflow: hidden;
  }

  .ft__quote p::before {
    content: "“";
  }

  .ft__quote p::after {
    content: "”";
  }

  .ft__quote footer {
    color: var(--color-secondary);
    font-size: 0.88rem;
  }

  .ft__quote footer::before {
    content: "— ";
  }

  /* ── Play ── */
  .ft--play {
    background: transparent;
  }

  .ft__desc {
    margin: 0;
    color: var(--color-primary);
    font-size: 1rem;
    line-height: 1.5;
    text-wrap: pretty;
  }

  @media (max-width: 900px) {
    /* A swipeable row keeps all three reachable without pushing the feed off screen. */
    .featured__row,
    .featured__row[data-with-film="true"] {
      display: flex;
      gap: 12px;
      margin: 0 calc(-1 * var(--page-gutter));
      padding: 2px var(--page-gutter);
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scroll-snap-type: x mandatory;
      scroll-padding: 0 var(--page-gutter);
      scrollbar-width: none;
    }

    .featured__row::-webkit-scrollbar {
      display: none;
    }

    .ft {
      flex: 0 0 min(84%, 400px);
      scroll-snap-align: start;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ft__watch,
    .ft__ghost {
      transition: none;
    }
  }
</style>
