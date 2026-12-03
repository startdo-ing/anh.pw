<script lang="ts">
  import { onMount } from "svelte"
  import { Toaster as SonnerToaster, toast } from "svelte-sonner"
  import { mountUiSdkAgent } from "../lib/ui/agentBridge"

  interface Props {
    flashNotice?: string | null
    flashError?: string | null
  }

  let { flashNotice = null, flashError = null }: Props = $props()

  let theme = $state<"light" | "dark">("light")

  onMount(() => {
    const unmountAgent = mountUiSdkAgent()
    const syncTheme = () => {
      theme =
        document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light"
    }
    syncTheme()

    const observer = new MutationObserver(syncTheme)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    })

    if (flashNotice) toast.success(flashNotice)
    if (flashError) toast.error(flashError)

    return () => {
      observer.disconnect()
      unmountAgent()
    }
  })
</script>

<SonnerToaster richColors closeButton position="bottom-right" {theme} />
