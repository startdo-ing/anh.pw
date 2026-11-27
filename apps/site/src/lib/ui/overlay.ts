/**
 * Shared client utilities for clipboard sharing and native <dialog> top-layer handling.
 */

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
    if (typeof document !== "undefined") {
      const textarea = document.createElement("textarea")
      textarea.value = text
      textarea.setAttribute("readonly", "")
      textarea.style.position = "fixed"
      textarea.style.left = "-9999px"
      document.body.appendChild(textarea)
      textarea.select()
      const ok = document.execCommand("copy")
      document.body.removeChild(textarea)
      return ok
    }
  } catch {
    return false
  }
  return false
}

let supportsDisplayTransition: boolean | undefined

function canTransitionDisplay(): boolean {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition
  if (
    typeof window === "undefined" ||
    !window.CSS?.supports?.("transition-behavior", "allow-discrete") ||
    !document.body
  ) {
    return false
  }
  const probe = document.createElement("div")
  probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;"
  document.body.appendChild(probe)
  getComputedStyle(probe).display
  probe.style.display = "none"
  supportsDisplayTransition = getComputedStyle(probe).display === "block"
  probe.remove()
  return supportsDisplayTransition
}

function supportsTopLayerExit(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.CSS?.supports?.("overlay", "auto")) &&
    canTransitionDisplay()
  )
}

export async function closeDialogSmoothly(
  dialog: HTMLDialogElement | null | undefined,
): Promise<void> {
  if (!dialog?.open) return
  if (!supportsTopLayerExit()) {
    dialog.setAttribute("data-closing", "")
    const animations = dialog.getAnimations({ subtree: true })
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 400)),
      ])
    }
    if (!dialog.hasAttribute("data-closing")) return
    dialog.removeAttribute("data-closing")
  }
  dialog.close()
}

/**
 * Attach light-dismiss fallback for browsers without <dialog closedby="any"> (e.g. Safari)
 * and route `cancel` through animated exit when needed.
 */
export function wireDialogDismiss(dialog: HTMLDialogElement, onClosed: () => void): () => void {
  const onClose = () => {
    dialog.removeAttribute("data-closing")
    dialog.returnValue = ""
    onClosed()
  }

  const onCancel = (e: Event) => {
    if (!supportsTopLayerExit()) {
      e.preventDefault()
      void closeDialogSmoothly(dialog)
    }
  }

  dialog.addEventListener("close", onClose)
  dialog.addEventListener("cancel", onCancel)

  let cleanupFallback: (() => void) | undefined
  if (typeof HTMLDialogElement !== "undefined" && !("closedBy" in HTMLDialogElement.prototype)) {
    let pressedOutside = false
    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = outside(e)
    }
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && outside(e)) {
        void closeDialogSmoothly(dialog)
      }
      pressedOutside = false
    }
    dialog.addEventListener("pointerdown", onPointerDown)
    dialog.addEventListener("pointerup", onPointerUp)
    cleanupFallback = () => {
      dialog.removeEventListener("pointerdown", onPointerDown)
      dialog.removeEventListener("pointerup", onPointerUp)
    }
  }

  return () => {
    dialog.removeEventListener("close", onClose)
    dialog.removeEventListener("cancel", onCancel)
    cleanupFallback?.()
  }
}
