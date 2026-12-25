<script lang="ts">
  import SiteIcon from "../SiteIcon.svelte"
  import type { PublicActivity } from "../../lib/home/activityBuckets"
  import type { HomeFilterType, HomeWorkspaceView } from "../../lib/home/homeRoute"
  import { localeToDateLocale, type Locale, type Messages } from "../../lib/i18n"

  interface Props {
    /** Public posts plus public notes: what a visitor can actually read. */
    totalPublic: number
    activity: PublicActivity
    onTypeChange: (type: HomeFilterType) => void
    onViewChange: (view: HomeWorkspaceView) => void
    onRandom: () => void
    onShowActivity: () => void
    locale: Locale
    messages: Messages
  }

  const {
    totalPublic,
    activity,
    onTypeChange,
    onViewChange,
    onRandom,
    onShowActivity,
    locale,
    messages,
  }: Props = $props()

  type LedePart =
    | { kind: "text"; text: string }
    | { kind: "link"; text: string; href: string; go: () => void }

  /** The bio doubles as navigation: each thing Brian does links to where it lives. */
  const ledeParts = $derived.by<LedePart[]>(() => {
    const links: Record<string, Omit<Extract<LedePart, { kind: "link" }>, "kind">> = {
      "{code}": {
        text: messages["home.introLede.code"],
        href: "/code",
        go: () => onTypeChange("code"),
      },
      "{notes}": {
        text: messages["home.introLede.notes"],
        href: "/public-notes",
        go: () => onTypeChange("note"),
      },
      "{films}": {
        text: messages["home.introLede.films"],
        href: "/?view=films",
        go: () => onViewChange("films"),
      },
    }
    return messages["home.introLede"]
      .split(/(\{code\}|\{notes\}|\{films\})/)
      .filter(Boolean)
      .map((chunk): LedePart => {
        const link = links[chunk]
        return link ? { kind: "link", ...link } : { kind: "text", text: chunk }
      })
  })

  const dateLocale = $derived(localeToDateLocale(locale))
  const peak = $derived(Math.max(1, ...activity.weeks.map((week) => week.count)))

  function shortDate(iso: string): string {
    return new Date(`${iso}T00:00:00`).toLocaleDateString(dateLocale, {
      month: "short",
      day: "numeric",
    })
  }

  const bars = $derived(
    activity.weeks.map((week, index) => ({
      ...week,
      // Square root keeps a single-post week visible next to a busy one.
      level: week.count > 0 ? Math.sqrt(week.count / peak) : 0,
      isCurrent: index === activity.weeks.length - 1,
      label: messages["home.pulseWeek"]
        .replace("{date}", shortDate(week.start))
        .replace("{count}", String(week.count)),
    })),
  )

  const pulseSummary = $derived(
    activity.lastDate
      ? `${messages["home.pulseTotal"].replace("{count}", String(totalPublic))} · ${messages[
          "home.pulseLatest"
        ].replace("{date}", shortDate(activity.lastDate))}`
      : messages["home.pulseTotal"].replace("{count}", String(totalPublic)),
  )

  function intercept(e: MouseEvent, run: () => void) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    run()
  }
</script>

<section class="intro" aria-labelledby="home-intro-title">
  <div class="intro__text">
    <img
      class="intro__avatar"
      src="/images/brian-avatar.jpg"
      alt=""
      width="56"
      height="56"
      decoding="async"
    />
    <h1 id="home-intro-title" class="intro__title">{messages["home.introTitle"]}</h1>
    <p class="intro__lede">
      {#each ledeParts as part, index (index)}{#if part.kind === "link"}<a
            href={part.href}
            onclick={(e) => intercept(e, part.go)}>{part.text}</a
          >{:else}{part.text}{/if}{/each}
    </p>

    <ul class="intro__ways" aria-label={messages["home.waysLabel"]}>
      <li>
        <a class="site-btn site-btn--solid" href="/about">
          {messages["nav.about"]}
          <SiteIcon name="arrow-right" size={16} />
        </a>
      </li>
      <li>
        <a class="site-btn" href="/now">
          <SiteIcon name="clock" size={16} />
          {messages["nav.now"]}
        </a>
      </li>
      <li>
        <a class="site-btn" href="/shelf">
          <SiteIcon name="book" size={16} />
          {messages["nav.shelf"]}
        </a>
      </li>
      <li>
        <button type="button" class="site-btn" onclick={onRandom}>
          <SiteIcon name="dice" size={16} />
          {messages["home.surpriseMe"]}
        </button>
      </li>
      <li>
        <a class="site-btn site-btn--quiet" href="/rss.xml" title={messages["home.feedHint"]}>
          <SiteIcon name="rss" size={16} />
          RSS
        </a>
      </li>
    </ul>
  </div>

  <button
    type="button"
    class="pulse"
    onclick={onShowActivity}
    aria-label={`${messages["home.pulseLabel"].replace("{weeks}", String(activity.weeks.length))}. ${pulseSummary}. ${messages["home.activityShow"]}`}
  >
    <span class="pulse__label">
      {messages["home.pulseLabel"].replace("{weeks}", String(activity.weeks.length))}
    </span>
    <span class="pulse__bars" aria-hidden="true">
      {#each bars as bar, index (bar.start)}
        <span
          class="pulse__bar"
          data-empty={bar.count === 0 ? "true" : undefined}
          data-current={bar.isCurrent ? "true" : undefined}
          style:--level={bar.level}
          style:--i={index}
          title={bar.label}
        ></span>
      {/each}
    </span>
    <span class="pulse__foot">
      <span>{pulseSummary}</span>
      <span class="pulse__more">
        {messages["home.activityShow"]}
        <SiteIcon name="arrow-right" size={14} />
      </span>
    </span>
  </button>
</section>

<style>
  .intro {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(280px, 360px);
    align-items: end;
    gap: 40px 72px;
    padding: clamp(36px, 6vw, 72px) 0 clamp(32px, 5vw, 56px);
  }

  .intro__text {
    min-width: 0;
    max-width: 44rem;
  }

  .intro__avatar {
    display: block;
    width: 56px;
    height: 56px;
    margin-bottom: 22px;
    border-radius: 50%;
    object-fit: cover;
    box-shadow: 0 0 0 1px var(--color-border);
  }

  .intro__title {
    margin: 0 0 14px;
    font-size: clamp(2rem, 1.2rem + 3.2vw, 3.25rem);
    font-weight: 650;
    line-height: 1.06;
    letter-spacing: -0.035em;
    text-wrap: balance;
  }

  .intro__lede {
    margin: 0;
    max-width: 40rem;
    color: var(--color-secondary);
    font-size: clamp(1.06rem, 1rem + 0.4vw, 1.22rem);
    line-height: 1.55;
    text-wrap: pretty;
  }

  /* Underlined in the text colour: the accent arrives on hover only. */
  .intro__lede a {
    color: var(--color-primary);
    font-weight: 500;
    text-decoration: underline;
    text-decoration-color: var(--color-border-strong);
    text-decoration-thickness: 1.5px;
    text-underline-offset: 0.22em;
    transition:
      color 150ms ease,
      text-decoration-color 150ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .intro__lede a:hover {
      color: var(--color-tertiary);
      text-decoration-color: currentColor;
    }
  }

  .intro__ways {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 28px 0 0;
    padding: 0;
    list-style: none;
  }

  /* ── Publishing rhythm: one bar per week, newest on the right ── */
  .pulse {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
    min-width: 0;
    padding: 0;
    border-radius: var(--radius-lg);
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.82rem;
    font-weight: 400;
    line-height: 1.4;
    text-align: left;
    white-space: normal;
    opacity: 1;
    transform: none;
  }

  .pulse:active {
    transform: none;
    filter: none;
  }

  .pulse:focus-visible {
    outline-offset: 8px;
  }

  .pulse__label {
    color: var(--color-secondary);
  }

  .pulse__bars {
    display: flex;
    align-items: flex-end;
    gap: 3px;
    height: 48px;
  }

  .pulse__bar {
    flex: 1 1 0;
    min-width: 2px;
    height: calc(6px + var(--level) * 42px);
    border-radius: 2px;
    background: color-mix(in oklab, var(--color-primary) 58%, transparent);
    transform-origin: bottom;
    animation: pulse-rise 380ms var(--ease-out) both;
    animation-delay: calc(var(--i) * 9ms);
    transition: background-color 150ms ease;
  }

  .pulse__bar[data-empty="true"] {
    height: 3px;
    background: var(--color-border-strong);
    animation: none;
  }

  .pulse__bar[data-current="true"]:not([data-empty="true"]) {
    background: var(--color-tertiary);
  }

  @keyframes pulse-rise {
    from {
      transform: scaleY(0.2);
      opacity: 0;
    }
  }

  .pulse__foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 16px;
  }

  .pulse__more {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--color-primary);
    font-weight: 500;
  }

  .pulse__more :global(svg) {
    transition: transform 160ms var(--ease-out);
  }

  @media (hover: hover) and (pointer: fine) {
    .pulse:hover {
      opacity: 1;
    }

    .pulse:hover .pulse__bar:not([data-empty="true"]) {
      background: var(--color-primary);
    }

    .pulse:hover .pulse__bar[data-current="true"]:not([data-empty="true"]) {
      background: var(--color-tertiary);
    }

    .pulse:hover .pulse__more :global(svg) {
      transform: translateX(3px);
    }
  }

  @media (max-width: 860px) {
    .intro {
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
    }

    .pulse {
      max-width: 30rem;
    }
  }

  @media (max-width: 560px) {
    .intro__avatar {
      width: 48px;
      height: 48px;
      margin-bottom: 18px;
    }

    .intro__ways {
      margin-top: 22px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .pulse__bar {
      animation: none;
    }

    .pulse__more :global(svg),
    .intro__lede a {
      transition: none;
    }
  }
</style>
