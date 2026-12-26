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

  const activeWeeksCount = $derived(activity.weeks.filter((week) => week.count > 0).length)
  let hoveredBarIndex = $state<number | null>(null)
  const hoveredBar = $derived(hoveredBarIndex !== null ? (bars[hoveredBarIndex] ?? null) : null)

  const pulseSummary = $derived(
    activity.lastDate
      ? `${messages["home.pulseTotal"].replace("{count}", String(totalPublic))} · ${messages[
          "home.pulseLatest"
        ].replace("{date}", shortDate(activity.lastDate))}`
      : messages["home.pulseTotal"].replace("{count}", String(totalPublic)),
  )

  const latestDateLabel = $derived(
    activity.lastDate ? messages["home.pulseLatest"].replace("{date}", shortDate(activity.lastDate)) : "",
  )

  function intercept(e: MouseEvent, run: () => void) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    run()
  }

  function handlePulsePointerMove(e: PointerEvent) {
    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-bar-index]")
    if (!target) {
      hoveredBarIndex = null
      return
    }
    const idx = Number(target.dataset.barIndex)
    hoveredBarIndex = Number.isInteger(idx) ? idx : null
  }
</script>

<section class="intro" aria-labelledby="home-intro-title">
  <div class="intro__backdrop" aria-hidden="true"></div>

  <div class="intro__text">
    <div class="intro__eyebrow">
      <span class="intro__portrait">
        <img
          class="intro__avatar"
          src="/images/brian-avatar.jpg"
          alt=""
          width="48"
          height="48"
          decoding="async"
        />
        <span class="intro__presence" aria-hidden="true"></span>
      </span>
      <div class="intro__colophon">
        <span class="intro__handle">anh.pw</span>
        <span class="intro__meta">
          {messages["home.pulseTotal"].replace("{count}", String(totalPublic))}
          {#if latestDateLabel}
            <span aria-hidden="true">·</span>
            <span>{latestDateLabel}</span>
          {/if}
        </span>
      </div>
    </div>

    <h1 id="home-intro-title" class="intro__title">{messages["home.introTitle"]}</h1>
    <p class="intro__lede">
      {#each ledeParts as part, index (index)}{#if part.kind === "link"}<a
            href={part.href}
            onclick={(e) => intercept(e, part.go)}>{part.text}</a
          >{:else}{part.text}{/if}{/each}
    </p>

    <ul class="intro__ways" aria-label={messages["home.waysLabel"]}>
      <li>
        <a class="site-btn site-btn--solid intro__cta" href="/about">
          {messages["nav.about"]}
          <SiteIcon name="arrow-right" size={15} />
        </a>
      </li>
      <li>
        <a class="site-btn" href="/now">
          <SiteIcon name="clock" size={15} />
          {messages["nav.now"]}
        </a>
      </li>
      <li>
        <a class="site-btn" href="/shelf">
          <SiteIcon name="book" size={15} />
          {messages["nav.shelf"]}
        </a>
      </li>
      <li>
        <button type="button" class="site-btn site-btn--surprise" onclick={onRandom}>
          <SiteIcon name="dice" size={15} />
          <span>{messages["home.surpriseMe"]}</span>
          <kbd class="site-btn__kbd" aria-hidden="true">R</kbd>
        </button>
      </li>
      <li>
        <a class="site-btn site-btn--quiet" href="/rss.xml" title={messages["home.feedHint"]}>
          <SiteIcon name="rss" size={15} />
          RSS
        </a>
      </li>
    </ul>
  </div>

  <button
    type="button"
    class="pulse"
    onclick={onShowActivity}
    onpointermove={handlePulsePointerMove}
    onpointerleave={() => (hoveredBarIndex = null)}
    aria-label={`${messages["home.pulseLabel"].replace("{weeks}", String(activity.weeks.length))}. ${pulseSummary}. ${messages["home.activityShow"]}`}
  >
    <span class="pulse__head">
      <span class="pulse__label">
        <span class="pulse__dot" aria-hidden="true"></span>
        {messages["home.pulseLabel"].replace("{weeks}", String(activity.weeks.length))}
      </span>
      <span class="pulse__stat">{activeWeeksCount}/{activity.weeks.length}w</span>
    </span>

    <span class="pulse__bars" aria-hidden="true">
      {#each bars as bar, index (bar.start)}
        <span class="pulse__bar-wrap" data-bar-index={index}>
          <span
            class="pulse__bar"
            data-empty={bar.count === 0 ? "true" : undefined}
            data-current={bar.isCurrent ? "true" : undefined}
            data-hovered={hoveredBarIndex === index ? "true" : undefined}
            style:--level={bar.level}
            style:--i={index}
            title={bar.label}
          ></span>
        </span>
      {/each}
    </span>

    <span class="pulse__foot">
      <span class="pulse__summary" data-active={hoveredBar ? "true" : undefined}>
        {hoveredBar ? hoveredBar.label : pulseSummary}
      </span>
      <span class="pulse__more">
        {messages["home.activityShow"]}
        <SiteIcon name="arrow-right" size={13} />
      </span>
    </span>
  </button>
</section>

<style>
  .intro {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(300px, 376px);
    align-items: end;
    gap: 32px 56px;
    padding: clamp(28px, 4.5vw, 54px) 0 clamp(26px, 4vw, 42px);
    isolation: isolate;
  }

  /* Subtle warm studio atmosphere behind the masthead — fades cleanly into the page */
  .intro__backdrop {
    position: absolute;
    top: -12px;
    bottom: -16px;
    left: 50%;
    z-index: -1;
    width: 100vw;
    transform: translateX(-50%);
    pointer-events: none;
    background-image:
      radial-gradient(
        ellipse 56% 78% at 18% 22%,
        color-mix(in oklab, var(--color-tertiary) 10%, transparent) 0%,
        transparent 72%
      ),
      radial-gradient(
        ellipse 48% 70% at 84% 36%,
        color-mix(in oklab, var(--color-accent-amber) 9%, transparent) 0%,
        transparent 70%
      ),
      radial-gradient(
        circle,
        color-mix(in oklab, var(--color-secondary) 24%, transparent) 1px,
        transparent 1px
      );
    background-size:
      100% 100%,
      100% 100%,
      20px 20px;
    mask-image: radial-gradient(ellipse 88% 92% at 50% 34%, #000 35%, transparent 100%);
    -webkit-mask-image: radial-gradient(ellipse 88% 92% at 50% 34%, #000 35%, transparent 100%);
  }

  .intro__text {
    min-width: 0;
    max-width: 44rem;
  }

  .intro__eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 18px;
  }

  .intro__portrait {
    position: relative;
    display: block;
    flex-shrink: 0;
  }

  .intro__avatar {
    display: block;
    width: 48px;
    height: 48px;
    border-radius: 10px;
    object-fit: cover;
    box-shadow:
      0 0 0 1px var(--color-border-strong),
      0 4px 12px -4px color-mix(in srgb, var(--color-primary) 24%, transparent);
    transition: transform 200ms var(--ease-out);
  }

  .intro__presence {
    position: absolute;
    right: -2px;
    bottom: -2px;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--color-accent-emerald);
    box-shadow: 0 0 0 2px var(--color-neutral);
  }

  .intro__colophon {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .intro__handle {
    color: var(--color-tertiary);
    font-family: var(--font-family-mono);
    font-size: 0.78rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    line-height: 1.2;
  }

  .intro__meta {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    color: var(--color-secondary);
    font-size: 0.8rem;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
  }

  .intro__title {
    margin: 0 0 12px;
    color: var(--color-primary);
    font-family: var(--font-family-serif);
    font-size: clamp(2.25rem, 1.35rem + 3.4vw, 3.55rem);
    font-weight: 500;
    line-height: 1.04;
    letter-spacing: -0.028em;
    text-wrap: balance;
    font-optical-sizing: auto;
  }

  .intro__lede {
    margin: 0;
    max-width: 39rem;
    color: var(--color-secondary);
    font-size: clamp(1.02rem, 0.98rem + 0.32vw, 1.16rem);
    line-height: 1.58;
    text-wrap: pretty;
  }

  .intro__lede a {
    color: var(--color-primary);
    font-weight: 500;
    text-decoration: underline;
    text-decoration-color: color-mix(in oklab, var(--color-tertiary) 52%, transparent);
    text-decoration-thickness: 1.5px;
    text-underline-offset: 0.22em;
    border-radius: 3px;
    transition:
      color 150ms ease,
      text-decoration-color 150ms ease,
      background-color 150ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .intro__lede a:hover {
      color: var(--color-tertiary);
      text-decoration-color: currentColor;
      background: var(--color-tertiary-soft);
    }

    .intro__portrait:hover .intro__avatar {
      transform: rotate(-2deg) scale(1.03);
    }
  }

  .intro__ways {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 24px 0 0;
    padding: 0;
    list-style: none;
  }

  .intro__cta :global(svg) {
    transition: transform 160ms var(--ease-out);
  }

  @media (hover: hover) and (pointer: fine) {
    .intro__cta:hover :global(svg) {
      transform: translateX(3px);
    }
  }

  /* ── Publishing rhythm instrument card ── */
  .pulse {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
    min-width: 0;
    padding: 15px 17px 14px;
    border-radius: 10px;
    background: color-mix(in oklab, var(--color-surface) 92%, transparent);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    box-shadow:
      var(--ring-card),
      0 8px 24px -18px color-mix(in srgb, var(--color-primary) 26%, transparent);
    color: var(--color-secondary);
    font-size: 0.8rem;
    font-weight: 400;
    line-height: 1.4;
    text-align: left;
    white-space: normal;
    opacity: 1;
    transform: none;
    transition:
      box-shadow 180ms var(--ease-out),
      transform 180ms var(--ease-out);
  }

  .pulse:active {
    transform: scale(0.99);
    filter: none;
  }

  .pulse:focus-visible {
    outline-offset: 4px;
  }

  .pulse__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .pulse__label {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    color: var(--color-secondary);
    font-size: 0.78rem;
    font-weight: 500;
  }

  .pulse__dot {
    width: 6px;
    height: 6px;
    border-radius: 2px;
    background: var(--color-tertiary);
    flex-shrink: 0;
  }

  .pulse__stat {
    color: var(--color-secondary);
    font-family: var(--font-family-mono);
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
    opacity: 0.85;
  }

  .pulse__bars {
    display: flex;
    align-items: flex-end;
    gap: 3px;
    height: 54px;
    padding: 6px 0 2px;
    background-image:
      linear-gradient(
        to bottom,
        transparent calc(50% - 1px),
        color-mix(in oklab, var(--color-border) 60%, transparent) 50%,
        transparent calc(50% + 1px)
      ),
      linear-gradient(to top, var(--color-border) 1px, transparent 1px);
  }

  .pulse__bar-wrap {
    flex: 1 1 0;
    min-width: 2px;
    height: 100%;
    display: flex;
    align-items: flex-end;
  }

  .pulse__bar {
    width: 100%;
    height: calc(7px + var(--level) * 39px);
    border-radius: 2px 2px 1px 1px;
    background: color-mix(in oklab, var(--color-primary) 54%, transparent);
    transform-origin: bottom;
    animation: pulse-rise 380ms var(--ease-out) both;
    animation-delay: calc(var(--i) * 9ms);
    transition:
      background-color 140ms ease,
      transform 140ms var(--ease-out);
  }

  .pulse__bar[data-empty="true"] {
    height: 3px;
    border-radius: 1px;
    background: var(--color-border-strong);
    animation: none;
  }

  .pulse__bar[data-current="true"]:not([data-empty="true"]),
  .pulse__bar[data-hovered="true"] {
    background: var(--color-tertiary);
  }

  .pulse__bar[data-hovered="true"]:not([data-empty="true"]) {
    transform: scaleY(1.06);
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
    gap: 4px 12px;
    padding-top: 2px;
  }

  .pulse__summary {
    font-variant-numeric: tabular-nums;
    transition: color 140ms ease;
  }

  .pulse__summary[data-active="true"] {
    color: var(--color-primary);
    font-weight: 500;
  }

  .pulse__more {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--color-primary);
    font-weight: 550;
  }

  .pulse__more :global(svg) {
    transition: transform 160ms var(--ease-out);
  }

  @media (hover: hover) and (pointer: fine) {
    .pulse:hover {
      opacity: 1;
      box-shadow:
        var(--ring-card-hover),
        0 12px 28px -18px color-mix(in srgb, var(--color-primary) 34%, transparent);
    }

    .pulse:hover .pulse__bar:not([data-empty="true"]):not([data-hovered="true"]):not([data-current="true"]) {
      background: color-mix(in oklab, var(--color-primary) 78%, transparent);
    }

    .pulse:hover .pulse__more {
      color: var(--color-tertiary);
    }

    .pulse:hover .pulse__more :global(svg) {
      transform: translateX(3px);
    }
  }

  @media (max-width: 900px) {
    .intro {
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
      gap: 24px;
    }

    .pulse {
      max-width: 32rem;
    }
  }

  @media (max-width: 560px) {
    .intro__avatar {
      width: 44px;
      height: 44px;
    }

    .intro__eyebrow {
      margin-bottom: 14px;
    }

    .intro__ways {
      margin-top: 20px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .pulse__bar {
      animation: none;
    }

    .pulse,
    .pulse__bar,
    .pulse__more :global(svg),
    .intro__cta :global(svg),
    .intro__avatar,
    .intro__lede a {
      transition: none;
    }
  }
</style>
