<script lang="ts">
  import SiteIcon from "../SiteIcon.svelte"
  import type { Messages } from "../../lib/i18n"
  import { toast } from "../../lib/toast"
  import { copyToClipboard } from "../../lib/ui/overlay"

  interface Props {
    quote: { text: string; author: string; slug: string }
    canShuffle: boolean
    onShuffleQuote: () => void
    onRandom: () => void
    onOpenFilms: () => void
    messages: Messages
  }

  const { quote, canShuffle, onShuffleQuote, onRandom, onOpenFilms, messages }: Props = $props()

  type QuoteTheme = "paper" | "ink" | "coral"
  let quoteTheme = $state<QuoteTheme>("paper")

  const themes = $derived<{ id: QuoteTheme; label: string }[]>([
    { id: "paper", label: messages["home.quoteThemePaper"] },
    { id: "ink", label: messages["home.quoteThemeInk"] },
    { id: "coral", label: messages["home.quoteThemeCoral"] },
  ])

  async function copy(url: string, message: string) {
    if (await copyToClipboard(url)) toast.success(message)
  }
</script>

<div class="play">
  <section class="play__card play__card--studio" aria-labelledby="play-studio-title">
    <div class="play__head">
      <h2 id="play-studio-title" class="play__title">
        <SiteIcon name="quote" size={17} />
        {messages["home.quoteStudio"]}
      </h2>
      <div class="play__themes" role="group" aria-label={messages["home.quoteStudio"]}>
        {#each themes as theme (theme.id)}
          <button
            type="button"
            class="play__theme"
            aria-pressed={quoteTheme === theme.id}
            onclick={() => (quoteTheme = theme.id)}
          >
            {theme.label}
          </button>
        {/each}
      </div>
    </div>

    <figure class="poster" data-quote-theme={quoteTheme}>
      <blockquote class="poster__text">{quote.text}</blockquote>
      <figcaption class="poster__foot">
        <span>{quote.author}</span>
        <span>anh.pw</span>
      </figcaption>
    </figure>

    <div class="play__actions">
      {#if canShuffle}
        <button type="button" class="site-btn site-btn--sm" onclick={onShuffleQuote}>
          <SiteIcon name="refresh" size={15} />
          {messages["home.shuffle"]}
        </button>
      {/if}
      {#if quote.slug}
        <button
          type="button"
          class="site-btn site-btn--sm"
          onclick={() =>
            copy(
              `${window.location.origin}/quotes/${encodeURIComponent(quote.slug)}`,
              messages["toast.copiedQuoteLink"],
            )}
        >
          <SiteIcon name="share" size={15} />
          {messages["home.shareLink"]}
        </button>
      {/if}
    </div>
  </section>

  <section class="play__card" aria-labelledby="play-roll-title">
    <h2 id="play-roll-title" class="play__title">
      <SiteIcon name="dice" size={17} />
      {messages["home.serendipityTitle"]}
    </h2>
    <p class="play__desc">{messages["home.serendipityDesc"]}</p>
    <div class="play__actions play__actions--end">
      <button type="button" class="site-btn site-btn--solid" onclick={onRandom}>
        {messages["home.rollGem"]}
      </button>
      <button type="button" class="site-btn" onclick={onOpenFilms}>
        <SiteIcon name="film" size={16} />
        {messages["home.viewFilms"]}
      </button>
    </div>
  </section>

  <section class="play__card play__card--wide" aria-labelledby="play-projects-title">
    <h2 id="play-projects-title" class="play__title">
      <SiteIcon name="layers" size={17} />
      {messages["home.projectsTitle"]}
    </h2>
    <ul class="projects">
      <li class="projects__row">
        <div class="projects__text">
          <strong>VietCoTuong.com</strong>
          <p>{messages["home.projectVietCoTuongDesc"]}</p>
        </div>
        <div class="projects__actions">
          <a
            class="site-btn site-btn--sm"
            href="https://vietcotuong.com"
            target="_blank"
            rel="noopener noreferrer"
          >
            vietcotuong.com
            <SiteIcon name="external" size={14} />
          </a>
          <button
            type="button"
            class="site-icon-btn"
            title={messages["home.shareLink"]}
            aria-label={`${messages["home.shareLink"]}: VietCoTuong.com`}
            onclick={() => copy("https://vietcotuong.com", messages["toast.copiedProjectLink"])}
          >
            <SiteIcon name="share" size={16} />
          </button>
        </div>
      </li>
      <li class="projects__row">
        <div class="projects__text">
          <strong>{messages["home.projectAnhPwTitle"]}</strong>
          <p>{messages["home.projectAnhPwDesc"]}</p>
        </div>
        <div class="projects__actions">
          <a class="site-btn site-btn--sm" href="/about">{messages["nav.about"]}</a>
          <a class="site-btn site-btn--sm" href="/features">{messages["nav.features"]}</a>
          <a class="site-btn site-btn--sm" href="/tags">{messages["nav.tags"]}</a>
        </div>
      </li>
    </ul>
  </section>
</div>

<style>
  .play {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }

  .play__card {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
    padding: 20px 22px 22px;
    border-radius: 10px;
    background: var(--color-surface);
    box-shadow: var(--ring-card), var(--shadow-card);
  }

  .play__card--wide {
    grid-column: 1 / -1;
  }

  .play__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .play__title {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    margin: 0;
    font-size: 1.04rem;
    font-weight: 620;
    letter-spacing: -0.012em;
  }

  .play__desc {
    margin: 0;
    max-width: 34rem;
    color: var(--color-secondary);
    font-size: 0.96rem;
    line-height: 1.55;
  }

  .play__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .play__actions--end {
    margin-top: auto;
  }

  .play__themes {
    display: inline-flex;
    gap: 2px;
    padding: 3px;
    border-radius: 8px;
    background: var(--color-neutral);
  }

  .play__theme {
    min-height: 32px;
    padding: 0 11px;
    border-radius: 5px;
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.83rem;
    font-weight: 500;
    opacity: 1;
  }

  .play__theme[aria-pressed="true"] {
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: var(--shadow-card);
  }

  /* The quote poster: three paper stocks. */
  .poster {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 24px;
    min-height: 220px;
    margin: 0;
    padding: 26px 26px 20px;
    border-radius: var(--radius-lg);
    background: #f1ebde;
    color: #1c1917;
    transition:
      background-color 200ms ease,
      color 200ms ease;
  }

  .poster[data-quote-theme="ink"] {
    background: #1c1917;
    color: #f5f2eb;
  }

  .poster[data-quote-theme="coral"] {
    background: #c84b31;
    color: #fff8f2;
  }

  .poster__text {
    margin: 0;
    padding: 0;
    border: 0;
    font-family: var(--font-family-serif);
    font-size: clamp(1.25rem, 1rem + 1vw, 1.6rem);
    line-height: 1.38;
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }

  .poster__text::before {
    content: "“";
  }

  .poster__text::after {
    content: "”";
  }

  .poster__foot {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    font-size: 0.84rem;
    opacity: 0.78;
  }

  .projects {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .projects__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 24px;
    padding: 14px 0;
  }

  .projects__row + .projects__row {
    box-shadow: inset 0 1px 0 var(--color-border);
  }

  .projects__row:first-child {
    padding-top: 0;
  }

  .projects__row:last-child {
    padding-bottom: 0;
  }

  .projects__text {
    flex: 1 1 260px;
    min-width: 0;
  }

  .projects__text strong {
    font-weight: 600;
  }

  .projects__text p {
    margin: 2px 0 0;
    color: var(--color-secondary);
    font-size: 0.9rem;
    line-height: 1.5;
  }

  .projects__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  @media (max-width: 760px) {
    .play {
      grid-template-columns: minmax(0, 1fr);
    }

    .play__card {
      padding: 18px 16px 20px;
    }
  }

  @media (pointer: coarse) {
    .play__theme {
      min-height: 40px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .poster {
      transition: none;
    }
  }
</style>
