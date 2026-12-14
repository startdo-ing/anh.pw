import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import {
  applyTheme,
  nextTheme,
  resolveTheme,
  THEME_CHANGE_EVENT,
  toggleTheme,
} from "./theme"

interface FakeAnimationCall {
  keyframes: Keyframe[] | PropertyIndexedKeyframes
  options: KeyframeAnimationOptions
}

function createFakeElement() {
  const attrs = new Map<string, string>()
  return {
    attrs,
    setAttribute(name: string, value: string) {
      attrs.set(name, value)
    },
    getAttribute(name: string) {
      return attrs.get(name) ?? null
    },
    removeAttribute(name: string) {
      attrs.delete(name)
    },
  }
}

describe("theme circular view transition", () => {
  const originalDocument = globalThis.document
  const originalWindow = globalThis.window
  const originalLocalStorage = globalThis.localStorage

  let storage: Map<string, string>
  let rootEl: ReturnType<typeof createFakeElement> & {
    animate: (
      keyframes: Keyframe[] | PropertyIndexedKeyframes,
      options: KeyframeAnimationOptions,
    ) => void
  }
  let colorSchemeMeta: ReturnType<typeof createFakeElement>
  let themeColorMetas: Array<ReturnType<typeof createFakeElement>>
  let animateCalls: FakeAnimationCall[]
  let dispatchedEvents: Array<CustomEvent<string>>
  let reducedMotion: boolean
  let systemDark: boolean
  let pendingTransitions: Array<{
    resolveReady: () => void
    rejectReady: (reason?: unknown) => void
    resolveFinished: () => void
    rejectFinished: (reason?: unknown) => void
  }>

  beforeEach(() => {
    storage = new Map<string, string>()
    animateCalls = []
    dispatchedEvents = []
    reducedMotion = false
    systemDark = false
    pendingTransitions = []

    const baseRoot = createFakeElement()
    baseRoot.setAttribute("data-theme", "light")
    rootEl = {
      ...baseRoot,
      animate(keyframes, options) {
        animateCalls.push({ keyframes, options })
      },
    }

    colorSchemeMeta = createFakeElement()
    colorSchemeMeta.setAttribute("content", "light dark")
    themeColorMetas = [createFakeElement(), createFakeElement()]

    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          storage.set(key, value)
        },
      },
    })

    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        innerWidth: 1000,
        innerHeight: 800,
        matchMedia: (query: string) => ({
          matches:
            query === "(prefers-reduced-motion: reduce)" ? reducedMotion : systemDark,
        }),
        dispatchEvent: (event: Event) => {
          dispatchedEvents.push(event as CustomEvent<string>)
          return true
        },
      },
    })

    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        documentElement: rootEl,
        querySelector: (selector: string) =>
          selector === 'meta[name="color-scheme"]' ? colorSchemeMeta : null,
        querySelectorAll: (selector: string) =>
          selector === 'meta[name="theme-color"]' ? themeColorMetas : [],
        startViewTransition: (callback: () => Promise<void> | void) => {
          let resolveReady!: () => void
          let rejectReady!: (reason?: unknown) => void
          let resolveFinished!: () => void
          let rejectFinished!: (reason?: unknown) => void

          const ready = new Promise<void>((res, rej) => {
            resolveReady = res
            rejectReady = rej
          })
          const finished = new Promise<void>((res, rej) => {
            resolveFinished = res
            rejectFinished = rej
          })
          const updateCallbackDone = Promise.resolve().then(() => callback())

          pendingTransitions.push({
            resolveReady,
            rejectReady,
            resolveFinished,
            rejectFinished,
          })

          return {
            ready,
            finished,
            updateCallbackDone,
            skipTransition: () => {},
          } as unknown as ViewTransition
        },
      },
    })
  })

  afterEach(() => {
    Object.defineProperty(globalThis, "document", { configurable: true, value: originalDocument })
    Object.defineProperty(globalThis, "window", { configurable: true, value: originalWindow })
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: originalLocalStorage,
    })
  })

  test("animates circular clip-path centered on the clicked button", async () => {
    const button = {
      getBoundingClientRect: () => ({
        left: 900,
        top: 20,
        width: 40,
        height: 40,
      }),
    } as HTMLElement

    const next = toggleTheme(button)
    expect(next).toBe("dark")
    expect(rootEl.getAttribute("data-theme-transition")).toBe("true")
    expect(pendingTransitions).toHaveLength(1)

    await Promise.resolve()
    await Promise.resolve()

    expect(rootEl.getAttribute("data-theme")).toBe("dark")
    expect(storage.get("theme")).toBe("dark")
    expect(colorSchemeMeta.getAttribute("content")).toBe("dark")
    expect(dispatchedEvents[0]?.type).toBe(THEME_CHANGE_EVENT)
    expect(dispatchedEvents[0]?.detail).toBe("dark")

    pendingTransitions[0]?.resolveReady()
    await Promise.resolve()

    expect(animateCalls).toHaveLength(1)
    const call = animateCalls[0]
    const expectedX = 920
    const expectedY = 40
    const expectedRadius = Math.hypot(920, 760)
    expect(call?.keyframes).toEqual({
      clipPath: [
        `circle(0px at ${expectedX}px ${expectedY}px)`,
        `circle(${expectedRadius}px at ${expectedX}px ${expectedY}px)`,
      ],
    })
    expect(call?.options.pseudoElement).toBe("::view-transition-new(root)")
    expect(call?.options.fill).toBe("both")

    pendingTransitions[0]?.resolveFinished()
    await Promise.resolve()
    await Promise.resolve()
    expect(rootEl.getAttribute("data-theme-transition")).toBeNull()
  })

  test("falls back to viewport center when no origin element is provided", async () => {
    toggleTheme()
    await Promise.resolve()
    await Promise.resolve()

    pendingTransitions[0]?.resolveReady()
    await Promise.resolve()

    const expectedRadius = Math.hypot(500, 400)
    expect(animateCalls[0]?.keyframes).toEqual({
      clipPath: ["circle(0px at 500px 400px)", `circle(${expectedRadius}px at 500px 400px)`],
    })
  })

  test("keeps transition attribute active until the latest rapid toggle finishes", async () => {
    toggleTheme()
    await Promise.resolve()
    await Promise.resolve()

    toggleTheme()
    await Promise.resolve()
    await Promise.resolve()

    expect(pendingTransitions).toHaveLength(2)

    pendingTransitions[0]?.rejectReady(new Error("AbortError"))
    pendingTransitions[0]?.rejectFinished(new Error("AbortError"))
    await Promise.resolve()
    await Promise.resolve()

    // First aborted transition must not clear the attribute while the second is active
    expect(rootEl.getAttribute("data-theme-transition")).toBe("true")

    pendingTransitions[1]?.resolveReady()
    pendingTransitions[1]?.resolveFinished()
    await Promise.resolve()
    await Promise.resolve()

    expect(rootEl.getAttribute("data-theme-transition")).toBeNull()
  })

  test("skips view transition when prefers-reduced-motion is reduce", () => {
    reducedMotion = true

    const next = toggleTheme()
    expect(next).toBe("dark")
    expect(pendingTransitions).toHaveLength(0)
    expect(rootEl.getAttribute("data-theme-transition")).toBeNull()
    expect(rootEl.getAttribute("data-theme")).toBe("dark")
  })

  test("applyTheme updates meta tags and attribute cleanly", () => {
    applyTheme("dark")
    expect(rootEl.getAttribute("data-theme")).toBe("dark")
    expect(rootEl.getAttribute("data-theme-mode")).toBe("dark")
    expect(colorSchemeMeta.getAttribute("content")).toBe("dark")
    expect(themeColorMetas.map((m) => m.getAttribute("content"))).toEqual(["#211f1c", "#211f1c"])
  })

  test("system preference resolves from prefers-color-scheme", () => {
    systemDark = false
    expect(resolveTheme("system")).toBe("light")
    systemDark = true
    expect(resolveTheme("system")).toBe("dark")
  })

  test("applying system stores the preference but resolves the visible theme", () => {
    systemDark = true
    applyTheme("system")
    expect(rootEl.getAttribute("data-theme")).toBe("dark")
    expect(rootEl.getAttribute("data-theme-mode")).toBe("system")
    expect(storage.get("theme")).toBe("system")
    expect(dispatchedEvents.at(-1)?.detail).toBe("system")
  })

  test("cycles light → dark → system → light", () => {
    expect(nextTheme("light")).toBe("dark")
    expect(nextTheme("dark")).toBe("system")
    expect(nextTheme("system")).toBe("light")

    reducedMotion = true
    applyTheme("light")
    expect(toggleTheme()).toBe("dark")
    expect(toggleTheme()).toBe("system")
    expect(toggleTheme()).toBe("light")
  })
})
