import { describe, expect, it } from "bun:test"
import { getAiPrompt, listAiPrompts, restoreAiPromptDefault, updateAiPrompt } from "./prompts"

describe("AI Prompts model (db)", () => {
  it("lists prompts and gets specific prompt", async () => {
    const prompts = await listAiPrompts()
    expect(prompts.length).toBeGreaterThanOrEqual(2)

    const writingPrompt = await getAiPrompt("article_writing")
    expect(writingPrompt).not.toBeNull()
    expect(writingPrompt?.key).toBe("article_writing")
  })

  it("updates and restores prompt default", async () => {
    const original = await getAiPrompt("article_writing")
    expect(original).not.toBeNull()

    // Update
    const customText = "Custom prompt text for testing"
    const updated = await updateAiPrompt("article_writing", customText)
    expect(updated?.prompt).toBe(customText)

    // Verify retrieval
    const refetched = await getAiPrompt("article_writing")
    expect(refetched?.prompt).toBe(customText)

    // Restore default
    const restored = await restoreAiPromptDefault("article_writing")
    expect(restored?.prompt).toBe(original?.defaultPrompt)
  })
})
