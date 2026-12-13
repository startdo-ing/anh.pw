<script lang="ts">
  import { onMount } from "svelte"
  import { isPrimaryUnmodifiedClick, type LinkContextTarget } from "../lib/notes/linkMenu"
  import {
    buildLinkContextTarget,
    createLinkHoverController,
    isMobileLinkInteractionMode,
    type LinkHoverTarget,
  } from "../lib/notes/linkPreview"
  import LinkContextMenu from "./LinkContextMenu.svelte"
  import LinkHoverCard from "./LinkHoverCard.svelte"

  interface Props {
    containerSelector?: string
  }

  const { containerSelector = ".note-content-body" }: Props = $props()

  let activeLinkMenu = $state<LinkContextTarget | null>(null)
  let linkHoverTarget = $state<LinkHoverTarget | null>(null)

  const hoverController = createLinkHoverController({
    isDisabled: () => Boolean(activeLinkMenu),
    onChange: (target) => {
      linkHoverTarget = target
    },
  })

  onMount(() => {
    const container = document.querySelector<HTMLElement>(containerSelector)
    if (!container) return

    const detachHover = hoverController.attachContainer(container)

    const onClick = (e: MouseEvent) => {
      if (!isPrimaryUnmodifiedClick(e)) return
      const target = e.target as HTMLElement | null
      const linkEl = target?.closest<HTMLAnchorElement>("a[href]")
      if (!linkEl || !container.contains(linkEl)) return
      if (linkEl.dataset.knowledgeRef === "true") return
      if (linkEl.dataset.personMention) return
      if (!isMobileLinkInteractionMode()) return

      e.preventDefault()
      e.stopPropagation()
      hoverController.dismiss()
      activeLinkMenu = buildLinkContextTarget(e, linkEl)
    }

    container.addEventListener("click", onClick)
    return () => {
      detachHover?.()
      container.removeEventListener("click", onClick)
    }
  })
</script>

<LinkHoverCard
  target={linkHoverTarget}
  onPointerEnter={() => hoverController.handleCardEnter()}
  onPointerLeave={() => hoverController.handleCardLeave()}
  onDismiss={() => hoverController.dismiss()}
/>

<LinkContextMenu target={activeLinkMenu} onClose={() => (activeLinkMenu = null)} />
