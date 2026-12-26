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
  let shuffleTurns = $state(0)

  function handleShuffle() {
    shuffleTurns += 1
    onShuffleQuote()
  }

  async function copy(url: string, message: string) {
    if (await copyToClipboard(url)) toast.success(message)
  }
</script>

<section class="featured" aria-labelledby="home-featured-title">
  <div class="featured__head">
    <h2 id="home-featured-title" class="featured__title">
      <span class="featured__mark" aria-hidden="true"></span>
      {messages["home.featuredTitle"]}
    </h2>
    <span class="featured__rule" aria-hidden="true"></span>
    <button type="button" class="site-btn site-btn--quiet site-btn--sm" onclick={onHide}>
      <SiteIcon name="eye-off" size={14} />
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
          <span class="ft__kicker ft__kicker--film">
            <SiteIcon name="film" size={14} />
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
              <SiteIcon name="external" size={12} />
            </a>
            <button
              type="button"
              class="ft__ghost ft__ghost--icon"
              title={messages["home.shareLink"]}
              aria-label={`${messages["home.shareLink"]}: ${film.title}`}
              onclick={() => copy(film.watchUrl, messages["toast.copiedFilmLink"])}
            >
              <SiteIcon name="share" size={15} />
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
              <SiteIcon name="play" size={14} />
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
          <span class="ft__kicker-icon ft__kicker-icon--quote" aria-hidden="true">
            <SiteIcon name="quote" size={13} />
          </span>
          {messages["home.quoteSpark"]}
        </span>
        <span class="ft__tools">
          {#if canShuffle}
            <button
              type="button"
              class="site-icon-btn ft__shuffle"
              title={messages["home.shuffle"]}
              aria-label={messages["home.shuffle"]}
              style:--turns={shuffleTurns}
              onclick={handleShuffle}
            >
              <SiteIcon name="refresh" size={15} />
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
              <SiteIcon name="share" size={15} />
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
      <div class="ft__play-grid" aria-hidden="true"></div>
      <div class="ft__top">
        <span class="ft__kicker">
          <span class="ft__kicker-icon ft__kicker-icon--play" aria-hidden="true">
            <SiteIcon name="dice" size={13} />
          </span>
          {messages["home.playgroundSpot"]}
        </span>
      </div>
      <p class="ft__desc">{messages["home.serendipityDesc"]}</p>
      <div class="ft__actions ft__actions--end">
        <button type="button" class="site-btn site-btn--accent site-btn--sm" onclick={onRandom}>
          <SiteIcon name="dice" size={14} />
          {messages["home.rollGem"]}
        </button>
        <button type="button" class="site-btn site-btn--quiet site-btn--sm" onclick={onOpenPlayground}>
          {messages["home.viewPlayground"]}
          <SiteIcon name="arrow-right" size={14} />
        </button>
      </div>
    </article>
  </div>
</section>

<style>
  .featured {
    padding-bottom: clamp(24px, 3.5vw, 38px);
  }

  .featured__head {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 36px;
    margin-bottom: 10px;
  }

  .featured__title {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    color: var(--color-secondary);
    font-family: var(--font-family-mono);
    font-size: 0.74rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    white-space: nowrap;
  }

  .featured__mark {
    width: 7px;
    height: 7px;
    border-radius: 2px;
    background: var(--color-tertiary);
    flex-shrink: 0;
  }

  .featured__rule {
    flex: 1;
    height: 1px;
    background: var(--color-border);
  }

  .featured__row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }

  .featured__row[data-with-film="true"] {
    grid-template-columns: minmax(0, 1.32fr) minmax(0, 1fr) minmax(0, 0.92fr);
  }

  .ft {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
    min-height: 224px;
    padding: 16px 18px 18px;
    overflow: hidden;
    border-radius: 10px;
    background: var(--color-surface);
    box-shadow: var(--ring-card), var(--shadow-card);
    transition:
      box-shadow 200ms var(--ease-out),
      transform 200ms var(--ease-out);
  }

  .ft__top {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 26px;
  }

  .ft__kicker {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    color: var(--color-secondary);
    font-size: 0.8rem;
    font-weight: 550;
    white-space: nowrap;
  }

  .ft__kicker-icon {
    display: inline-grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 5px;
    flex-shrink: 0;
  }

  .ft__kicker-icon--quote {
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
  }

  .ft__kicker-icon--play {
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  .ft__tools {
    display: inline-flex;
    gap: 2px;
    margin: -4px -6px -4px 0;
  }

  .ft__shuffle :global(svg) {
    transform: rotate(calc(var(--turns, 0) * 180deg));
    transition: transform 280ms var(--ease-out);
  }

  .ft__actions {
    position: relative;
    z-index: 2;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .ft__actions--end {
    margin-top: auto;
  }

  /* ── Film: cinematic obsidian screen ── */
  .ft--film {
    justify-content: space-between;
    background: #141210;
    box-shadow:
      inset 0 0 0 1px rgb(255 255 255 / 0.1),
      0 10px 28px -18px rgb(0 0 0 / 0.55);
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
    transition: transform 420ms var(--ease-out);
  }

  @media (hover: hover) and (pointer: fine) {
    .ft--film:hover .ft__poster {
      transform: scale(1.42);
    }
  }

  .ft__film-tools {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin: -4px -4px -4px 0;
  }

  .ft__scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      to top,
      rgb(14 12 10 / 0.94) 0%,
      rgb(14 12 10 / 0.62) 48%,
      rgb(14 12 10 / 0.34) 100%
    );
  }

  .ft__kicker--film {
    padding: 3px 8px;
    border-radius: 5px;
    background: rgb(255 255 255 / 0.12);
    color: rgb(255 255 255 / 0.92);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
  }

  .ft__source {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 8px;
    border-radius: 5px;
    color: rgb(255 255 255 / 0.88);
    font-size: 0.78rem;
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
    transition:
      background-color 150ms ease,
      color 150ms ease;
  }

  .ft__film-body {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .ft__film-title {
    margin: 0;
    color: #fff;
    font-family: var(--font-family-serif);
    font-size: 1.55rem;
    font-weight: 500;
    line-height: 1.15;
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
    font-family: var(--font-family-mono);
    font-size: 0.76rem;
    font-variant-numeric: tabular-nums;
  }

  .ft__watch,
  .ft__ghost {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-height: 36px;
    padding: 0 14px;
    border-radius: 7px;
    font-size: 0.84rem;
    font-weight: 550;
    line-height: 1;
    opacity: 1;
    transition:
      background-color 150ms ease,
      color 150ms ease,
      transform var(--duration-press) var(--ease-out);
  }

  .ft__watch {
    background: #fff;
    color: #141210;
  }

  .ft__ghost {
    background: rgb(255 255 255 / 0.14);
    color: #fff;
    font-weight: 500;
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.14);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
  }

  .ft__ghost--icon {
    width: 34px;
    min-height: 34px;
    padding: 0;
    flex-shrink: 0;
  }

  @media (hover: hover) and (pointer: fine) {
    .ft__watch:hover {
      background: var(--color-tertiary);
      color: #fff;
    }

    .ft__ghost:hover {
      background: rgb(255 255 255 / 0.24);
    }

    .ft__source:hover {
      background: rgb(255 255 255 / 0.14);
      color: #fff;
    }
  }

  .ft--film :global(button:focus-visible),
  .ft--film :global(a:focus-visible) {
    outline-color: #fff;
  }

  /* ── Quote: warm letterpress paper stock ── */
  .ft--quote {
    background: linear-gradient(
      155deg,
      color-mix(in oklab, var(--color-accent-amber) 7%, var(--color-surface)) 0%,
      var(--color-surface) 78%
    );
  }

  .ft--quote::after {
    content: "”";
    position: absolute;
    right: 12px;
    bottom: -24px;
    z-index: 1;
    color: color-mix(in oklab, var(--color-accent-amber) 14%, transparent);
    font-family: var(--font-family-serif);
    font-size: 7.5rem;
    line-height: 1;
    pointer-events: none;
    user-select: none;
  }

  .ft__quote {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 8px;
    margin: auto 0;
    padding: 2px 0 2px 14px;
    border: 0;
    border-left: 2px solid color-mix(in oklab, var(--color-accent-amber) 60%, transparent);
  }

  .ft__quote p {
    margin: 0;
    color: var(--color-primary);
    font-family: var(--font-family-serif);
    font-style: italic;
    font-size: 1.32rem;
    line-height: 1.38;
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
    font-size: 0.84rem;
    font-weight: 500;
  }

  .ft__quote footer::before {
    content: "— ";
  }

  /* ── Interactive Corner: warm coral-tinted studio card ── */
  .ft--play {
    background: linear-gradient(
      148deg,
      color-mix(in oklab, var(--color-tertiary) 9%, var(--color-surface)) 0%,
      var(--color-surface) 82%
    );
    box-shadow:
      0 0 0 1px color-mix(in oklab, var(--color-tertiary) 22%, var(--color-border)),
      var(--shadow-card);
  }

  .ft__play-grid {
    position: absolute;
    top: 0;
    right: 0;
    width: 140px;
    height: 120px;
    pointer-events: none;
    background-image: radial-gradient(
      circle,
      color-mix(in oklab, var(--color-tertiary) 28%, transparent) 1.25px,
      transparent 1.25px
    );
    background-size: 14px 14px;
    mask-image: radial-gradient(ellipse 90% 90% at 100% 0%, #000 10%, transparent 80%);
    -webkit-mask-image: radial-gradient(ellipse 90% 90% at 100% 0%, #000 10%, transparent 80%);
  }

  .ft__desc {
    position: relative;
    z-index: 2;
    margin: 2px 0 0;
    color: var(--color-primary);
    font-size: 0.96rem;
    line-height: 1.54;
    text-wrap: pretty;
  }

  .ft--play .ft__actions {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }

  .ft--play .site-btn--quiet {
    margin-left: -11px;
  }

  @media (hover: hover) and (pointer: fine) {
    .ft:hover {
      transform: translateY(-2px);
    }

    .ft--quote:hover,
    .ft--play:hover {
      box-shadow:
        var(--ring-card-hover),
        0 12px 26px -18px color-mix(in srgb, var(--color-primary) 30%, transparent);
    }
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
    .ft,
    .ft__poster,
    .ft__watch,
    .ft__ghost,
    .ft__shuffle :global(svg) {
      transition: none;
    }
  }
</style>
