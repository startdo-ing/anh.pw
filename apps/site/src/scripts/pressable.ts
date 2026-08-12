/**
 * App-like press feedback + anti-drag for interactive controls.
 *
 * - Pressed while primary pointer is down AND still over the control
 * - Leaving the control cancels the pressed look (matches click cancel)
 * - Blocks native link/image drag which feels like a document, not an app
 */

const PRESSABLE_SELECTOR = 'a[href], button:not(:disabled), [role="button"], .command-item'

const PRESSED_CLASS = "is-pressed"

let bound = false

function closestPressable(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null
  return target.closest<HTMLElement>(PRESSABLE_SELECTOR)
}

function clearPressed(el: HTMLElement) {
  el.classList.remove(PRESSED_CLASS)
}

export function initPressable() {
  if (bound) return
  bound = true

  document.addEventListener(
    "dragstart",
    (event) => {
      if (closestPressable(event.target)) {
        event.preventDefault()
      }
    },
    true,
  )

  document.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return

    const target = closestPressable(event.target)
    if (!target) return

    if (target instanceof HTMLAnchorElement) {
      target.draggable = false
    }

    target.classList.add(PRESSED_CLASS)

    const onLeave = () => clearPressed(target)
    const onEnter = () => target.classList.add(PRESSED_CLASS)

    const onEnd = () => {
      clearPressed(target)
      target.removeEventListener("pointerleave", onLeave)
      target.removeEventListener("pointerenter", onEnter)
      window.removeEventListener("pointerup", onEnd)
      window.removeEventListener("pointercancel", onEnd)
    }

    target.addEventListener("pointerleave", onLeave)
    target.addEventListener("pointerenter", onEnter)
    window.addEventListener("pointerup", onEnd)
    window.addEventListener("pointercancel", onEnd)
  })
}
