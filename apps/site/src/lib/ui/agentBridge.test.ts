import { afterEach, describe, expect, test } from "bun:test"
import { getUiSdkAgent, mountUiSdkAgent } from "./agentBridge"

describe("ui-sdk agentBridge", () => {
  const originalDocument = globalThis.document
  const originalWindow = globalThis.window
  const originalMutationObserver = globalThis.MutationObserver

  afterEach(() => {
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: originalDocument,
    })
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: originalWindow,
    })
    Object.defineProperty(globalThis, "MutationObserver", {
      configurable: true,
      value: originalMutationObserver,
    })
  })

  test("returns null / no-op when document is unavailable (SSR)", () => {
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: undefined,
    })
    expect(getUiSdkAgent()).toBeNull()
    const unmount = mountUiSdkAgent()
    expect(() => unmount()).not.toThrow()
  })

  test("registers and unregisters WebMCP tools via document.modelContext", async () => {
    const registered = new Map<string, { name: string; execute: (input: object) => unknown }>()
    const unregistered: string[] = []
    let confirmPrompt: string | null = null

    class FakeMutationObserver {
      observe() {}
      disconnect() {}
    }

    Object.defineProperty(globalThis, "MutationObserver", {
      configurable: true,
      value: FakeMutationObserver,
    })

    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        confirm: (msg: string) => {
          confirmPrompt = msg
          return false
        },
      },
    })

    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        body: {},
        querySelectorAll: () => [],
        modelContext: {
          registerTool: async (tool: { name: string; execute: (input: object) => unknown }) => {
            registered.set(tool.name, tool)
            return () => unregistered.push(tool.name)
          },
        },
      },
    })

    const unmountA = mountUiSdkAgent()
    const unmountB = mountUiSdkAgent()
    await Promise.resolve()

    expect(Array.from(registered.keys()).sort()).toEqual(["act", "query", "snapshot"])
    const snap = await registered.get("snapshot")?.execute({})
    expect(Array.isArray(snap)).toBe(true)

    unmountA()
    expect(unregistered).toEqual([])
    unmountB()
    expect(confirmPrompt).toBeNull()
  })
})
