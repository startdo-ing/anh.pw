import { describe, expect, test } from "bun:test"
import {
  applyTemplateStarterBody,
  applyTemplateToMetadata,
  STARTER_TEMPLATE_RECIPES,
  sanitizeNoteTemplateInput,
  sanitizeTemplateProperties,
} from "./templates"

describe("note templates", () => {
  test("sanitizeTemplateProperties keeps typed fields and drops invalid keys", () => {
    expect(
      sanitizeTemplateProperties([
        { key: "cost", type: "currency", default: "12.5", role: "money" },
        { key: "1bad", type: "text" },
        { key: "status", type: "select", options: ["active", "active", " paused "] },
        { key: "cost", type: "number" },
      ]),
    ).toEqual([
      { key: "cost", type: "currency", default: 12.5, role: "money" },
      { key: "status", type: "select", options: ["active", "paused"] },
    ])
  })

  test("applyTemplateToMetadata fills missing keys and keeps existing values", () => {
    const template = STARTER_TEMPLATE_RECIPES[0]
    const created = applyTemplateToMetadata({ custom: { cost: 9 } }, template, "create")
    expect(created.custom?.cost).toBe(9)
    expect(created.custom?.status).toBe("active")
    expect(created.custom?.vendor).toBeNull()
    expect(created.customTypes?.renewsOn).toBe("date")
    expect(created.customRoles?.renewsOn).toBe("lifecycle")
    expect(created.tags).toEqual(["subscription"])

    const moved = applyTemplateToMetadata(
      { custom: { cost: 20, vendor: "Figma" }, tags: ["work"] },
      template,
      "move",
    )
    expect(moved.custom?.cost).toBe(20)
    expect(moved.custom?.vendor).toBe("Figma")
    expect(moved.custom?.cycle).toBe("monthly")
    expect(moved.tags).toEqual(["work", "subscription"])
  })

  test("applyTemplateStarterBody only fills empty content", () => {
    expect(applyTemplateStarterBody("", "Hello")).toBe("Hello")
    expect(applyTemplateStarterBody("Keep me", "Hello")).toBe("Keep me")
  })

  test("sanitizeNoteTemplateInput requires a name", () => {
    expect(() => sanitizeNoteTemplateInput({ name: "  " })).toThrow(
      "Template name cannot be empty.",
    )
    expect(sanitizeNoteTemplateInput({ name: " Subscription ", tags: ["#pay"] }).tags).toEqual([
      "pay",
    ])
  })
})
