<script lang="ts">
  import type { DashIconName } from "../../lib/dash/icons"
  import type { DashMenuItem } from "../../lib/dash/nav"
  import DashIcon from "./DashIcon.svelte"

  interface Props {
    /** Visible trigger text (also the accessible name unless `ariaLabel` is set). */
    label: string
    ariaLabel?: string
    icon?: DashIconName
    items: DashMenuItem[]
    /** First line of the optional header inside the menu. */
    header?: string
    headerDetail?: string
    /** Where the menu opens relative to the trigger. */
    placement?: "bottom-end" | "bottom-start" | "top-start"
    /** `primary` filled, `quiet` borderless, `account` the full-width user row. */
    variant?: "primary" | "quiet" | "account"
    /** Hide the trigger text on narrow screens (the icon stays). */
    compactOnMobile?: boolean
    /** One or two letters shown in the account avatar. */
    initials?: string
  }

  const {
    label,
    ariaLabel,
    icon,
    items,
    header,
    headerDetail,
    placement = "bottom-end",
    variant = "quiet",
    compactOnMobile = false,
    initials = "",
  }: Props = $props()

  const menuId = $props.id()

  let open = $state(false)
  let root = $state<HTMLDivElement | null>(null)
  let trigger = $state<HTMLButtonElement | null>(null)
  let list = $state<HTMLDivElement | null>(null)

  function entries(): HTMLElement[] {
    return list ? Array.from(list.querySelectorAll<HTMLElement>("[data-dash-menu-item]")) : []
  }

  function focusEntry(index: number) {
    const all = entries()
    if (all.length === 0) return
    all[(index + all.length) % all.length]?.focus()
  }

  function show(focusLast = false) {
    open = true
    // Wait for the list to render before moving focus into it.
    requestAnimationFrame(() => focusEntry(focusLast ? -1 : 0))
  }

  function hide(returnFocus = true) {
    if (!open) return
    open = false
    if (returnFocus) trigger?.focus()
  }

  function onTriggerKeydown(event: KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault()
      show()
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      show(true)
    }
  }

  function onListKeydown(event: KeyboardEvent) {
    const all = entries()
    const current = all.indexOf(document.activeElement as HTMLElement)
    if (event.key === "ArrowDown") {
      event.preventDefault()
      focusEntry(current + 1)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      focusEntry(current - 1)
    } else if (event.key === "Home") {
      event.preventDefault()
      focusEntry(0)
    } else if (event.key === "End") {
      event.preventDefault()
      focusEntry(-1)
    } else if (event.key === "Escape") {
      event.preventDefault()
      event.stopPropagation()
      hide()
    } else if (event.key === "Tab") {
      hide(false)
    }
  }

  function onDocumentPointerdown(event: PointerEvent) {
    if (!open || !root) return
    if (event.target instanceof Node && root.contains(event.target)) return
    hide(false)
  }
</script>

<svelte:document onpointerdown={onDocumentPointerdown} />

<div
  class="dash-menu"
  data-variant={variant}
  data-placement={placement}
  data-open={open ? "true" : undefined}
  bind:this={root}
>
  <button
    type="button"
    class="dash-menu__trigger"
    data-compact={compactOnMobile ? "true" : undefined}
    aria-haspopup="menu"
    aria-expanded={open}
    aria-controls={open ? menuId : undefined}
    aria-label={ariaLabel}
    bind:this={trigger}
    onclick={() => (open ? hide() : show())}
    onkeydown={onTriggerKeydown}
  >
    {#if variant === "account"}
      <span class="dash-menu__avatar" aria-hidden="true">{initials}</span>
      <span class="dash-menu__label">{label}</span>
      <DashIcon name="chevrons-up-down" size={14} class="dash-menu__chevron" />
    {:else}
      {#if icon}<DashIcon name={icon} size={16} />{/if}
      <span class="dash-menu__label">{label}</span>
      <DashIcon name="chevron-down" size={14} class="dash-menu__chevron" />
    {/if}
  </button>

  {#if open}
    <!-- svelte-ignore a11y_interactive_supports_focus -->
    <div
      class="dash-menu__list"
      id={menuId}
      role="menu"
      aria-label={ariaLabel ?? label}
      bind:this={list}
      onkeydown={onListKeydown}
    >
      {#if header}
        <div class="dash-menu__header">
          <span class="dash-menu__header-title">{header}</span>
          {#if headerDetail}<span class="dash-menu__header-detail">{headerDetail}</span>{/if}
        </div>
      {/if}
      {#each items as item (item.label)}
        {#if item.separated}<div class="dash-menu__separator" role="separator"></div>{/if}
        {#if item.post}
          <form method="post" action={item.post} class="dash-menu__form">
            <button type="submit" class="dash-menu__item" role="menuitem" data-dash-menu-item>
              {#if item.icon}<DashIcon name={item.icon} size={16} />{/if}
              <span class="dash-menu__item-label">{item.label}</span>
            </button>
          </form>
        {:else}
          <a
            class="dash-menu__item"
            role="menuitem"
            data-dash-menu-item
            href={item.href}
            target={item.external ? "_blank" : undefined}
            rel={item.external ? "noopener noreferrer" : undefined}
            onclick={() => hide(false)}
          >
            {#if item.icon}<DashIcon name={item.icon} size={16} />{/if}
            <span class="dash-menu__item-label">{item.label}</span>
            {#if item.hint}<span class="dash-menu__hint">{item.hint}</span>{/if}
            {#if item.external}<DashIcon name="external" size={13} class="dash-menu__external" />{/if}
          </a>
        {/if}
      {/each}
    </div>
  {/if}
</div>
