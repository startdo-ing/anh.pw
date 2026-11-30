import { describe, expect, it } from "bun:test"
import { normalizeDashContentInput } from "./normalizeContentInput"

function makePostForm(fields: Record<string, string>): FormData {
  const form = new FormData()
  form.set("type", "post")
  form.set("title", "Scheduled post title")
  form.set("body", "Scheduled post body")
  for (const [k, v] of Object.entries(fields)) {
    form.set(k, v)
  }
  return form
}

describe("normalizeDashContentInput scheduling", () => {
  it("accepts a future ISO timestamp when status is scheduled", () => {
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString()
    const result = normalizeDashContentInput(
      makePostForm({ status: "scheduled", scheduled_at: future }),
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.status).toBe("scheduled")
    expect(result.data.scheduledAt?.toISOString()).toBe(future)
  })

  it("rejects scheduled status without scheduled_at", () => {
    const result = normalizeDashContentInput(makePostForm({ status: "scheduled" }))
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.field).toBe("scheduled_at")
  })

  it("rejects invalid scheduled_at date string", () => {
    const result = normalizeDashContentInput(
      makePostForm({ status: "scheduled", scheduled_at: "not-a-date" }),
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.field).toBe("scheduled_at")
  })

  it("rejects scheduled_at in the past", () => {
    const past = new Date(Date.now() - 60 * 1000).toISOString()
    const result = normalizeDashContentInput(
      makePostForm({ status: "scheduled", scheduled_at: past }),
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.field).toBe("scheduled_at")
    expect(result.error.message).toContain("future")
  })

  it("clears scheduledAt when status is not scheduled", () => {
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString()
    const result = normalizeDashContentInput(
      makePostForm({ status: "draft", scheduled_at: future }),
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.status).toBe("draft")
    expect(result.data.scheduledAt).toBeNull()
  })
})
