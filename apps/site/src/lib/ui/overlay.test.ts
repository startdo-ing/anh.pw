import { afterEach, describe, expect, it } from "bun:test"
import { wireDialogDismiss } from "./overlay"

type Listener = (event: unknown) => void

function createMockDialog(options: { closedby?: string } = {}) {
  const listeners = new Map<string, Set<Listener>>()
  const attrs = new Map<string, string>()
  if (options.closedby !== undefined) {
    attrs.set("closedby", options.closedby)
  }

  let closeCalls = 0
  const dialog = {
    open: true,
    returnValue: "confirm",
    get closeCalls() {
      return closeCalls
    },
    getAttribute(name: string) {
      return attrs.get(name) ?? null
    },
    hasAttribute(name: string) {
      return attrs.has(name)
    },
    setAttribute(name: string, value: string) {
      attrs.set(name, value)
    },
    removeAttribute(name: string) {
      attrs.delete(name)
    },
    getBoundingClientRect() {
      return { left: 100, right: 300, top: 100, bottom: 300 }
    },
    getAnimations() {
      return []
    },
    addEventListener(type: string, fn: Listener) {
      let set = listeners.get(type)
      if (!set) {
        set = new Set()
        listeners.set(type, set)
      }
      set.add(fn)
    },
    removeEventListener(type: string, fn: Listener) {
      listeners.get(type)?.delete(fn)
    },
    dispatch(type: string, event: Record<string, unknown> = {}) {
      for (const fn of listeners.get(type) ?? []) {
        fn(event)
      }
    },
    close() {
      closeCalls += 1
      dialog.open = false
      dialog.dispatch("close")
    },
  }

  return dialog
}

describe("wireDialogDismiss", () => {
  const originalHTMLDialogElement = (globalThis as { HTMLDialogElement?: unknown })
    .HTMLDialogElement

  afterEach(() => {
    if (originalHTMLDialogElement === undefined) {
      delete (globalThis as { HTMLDialogElement?: unknown }).HTMLDialogElement
    } else {
      ;(globalThis as { HTMLDialogElement?: unknown }).HTMLDialogElement = originalHTMLDialogElement
    }
  })

  it("does not close on outside pointer click when closedby='any' is absent", () => {
    ;(globalThis as { HTMLDialogElement?: unknown }).HTMLDialogElement = { prototype: {} }
    const dialog = createMockDialog()
    let onClosedCount = 0
    const cleanup = wireDialogDismiss(dialog as unknown as HTMLDialogElement, () => {
      onClosedCount += 1
    })

    dialog.dispatch("pointerdown", { clientX: 20, clientY: 20 })
    dialog.dispatch("pointerup", { clientX: 20, clientY: 20 })

    expect(dialog.closeCalls).toBe(0)
    expect(dialog.open).toBe(true)
    expect(onClosedCount).toBe(0)
    cleanup()
  })

  it("closes on outside pointer press+release when closedby='any' and closedBy is unsupported", () => {
    ;(globalThis as { HTMLDialogElement?: unknown }).HTMLDialogElement = { prototype: {} }
    const dialog = createMockDialog({ closedby: "any" })
    let onClosedCount = 0
    const cleanup = wireDialogDismiss(dialog as unknown as HTMLDialogElement, () => {
      onClosedCount += 1
    })

    dialog.dispatch("pointerdown", { clientX: 20, clientY: 20 })
    dialog.dispatch("pointerup", { clientX: 20, clientY: 20 })

    expect(dialog.closeCalls).toBe(1)
    expect(dialog.open).toBe(false)
    expect(dialog.returnValue).toBe("")
    expect(onClosedCount).toBe(1)
    cleanup()
  })

  it("does not close when dragging from inside the dialog to outside", () => {
    ;(globalThis as { HTMLDialogElement?: unknown }).HTMLDialogElement = { prototype: {} }
    const dialog = createMockDialog({ closedby: "any" })
    const cleanup = wireDialogDismiss(dialog as unknown as HTMLDialogElement, () => {})

    dialog.dispatch("pointerdown", { clientX: 150, clientY: 150 })
    dialog.dispatch("pointerup", { clientX: 20, clientY: 20 })

    expect(dialog.closeCalls).toBe(0)
    expect(dialog.open).toBe(true)
    cleanup()
  })

  it("routes cancel through smooth close and resets returnValue on close", () => {
    ;(globalThis as { HTMLDialogElement?: unknown }).HTMLDialogElement = {
      prototype: { closedBy: "any" },
    }
    const dialog = createMockDialog()
    let onClosedCount = 0
    const cleanup = wireDialogDismiss(dialog as unknown as HTMLDialogElement, () => {
      onClosedCount += 1
    })

    let prevented = false
    dialog.dispatch("cancel", {
      preventDefault() {
        prevented = true
      },
    })

    expect(prevented).toBe(true)
    expect(dialog.closeCalls).toBe(1)
    expect(dialog.returnValue).toBe("")
    expect(onClosedCount).toBe(1)
    cleanup()
  })
})
