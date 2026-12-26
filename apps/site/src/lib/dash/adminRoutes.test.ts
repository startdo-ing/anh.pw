import { afterEach, expect, test } from "bun:test"
import { POST as approve } from "../../pages/api/dash/comments/[id]/approve"
import { POST as remove } from "../../pages/api/dash/comments/[id]/delete"
import { POST as reject } from "../../pages/api/dash/comments/[id]/reject"
import { POST as spam } from "../../pages/api/dash/comments/[id]/spam"
import { POST as approvePending } from "../../pages/api/dash/comments/approve-pending"
import { POST as bulk } from "../../pages/api/dash/comments/bulk"
import { POST as suggest } from "../../pages/api/notes/views/suggest"
import { getLoopbackTestEndpoint } from "../ai/testEndpoint"

const saved = { endpoint: process.env.INBOX_AI_TEST_ENDPOINT, env: process.env.NODE_ENV }
afterEach(() => {
  if (saved.endpoint === undefined) delete process.env.INBOX_AI_TEST_ENDPOINT
  else process.env.INBOX_AI_TEST_ENDPOINT = saved.endpoint
  Object.assign(process.env, { NODE_ENV: saved.env })
})

function call(route: typeof bulk, path: string, init: RequestInit, isAdmin: boolean) {
  const url = new URL(path, "http://localhost")
  return route({
    url,
    request: new Request(url, { method: "POST", ...init }),
    // An id that is not one, so a route without the check would still touch nothing.
    params: { id: "not-an-id" },
    locals: { isAdmin, session: {} },
  } as unknown as Parameters<typeof bulk>[0]) as Promise<Response>
}

test("comment routes send anyone but the owner to the login page, like the middleware", async () => {
  for (const [route, path] of [
    [bulk, "/api/dash/comments/bulk"],
    [approvePending, "/api/dash/comments/approve-pending"],
    [remove, "/api/dash/comments/not-an-id/delete"],
    [approve, "/api/dash/comments/not-an-id/approve"],
    [spam, "/api/dash/comments/not-an-id/spam"],
    [reject, "/api/dash/comments/not-an-id/reject"],
  ] as const) {
    // No form body: without the check these answer with a redirect to the comments list.
    const response = await call(route, path, {}, false)
    expect(response.status).toBe(302)
    expect(response.headers.get("location")).toBe(
      `/auth/login?returnTo=${encodeURIComponent(path)}`,
    )
  }
})

test("a view suggestion refuses an oversized body", async () => {
  const body = JSON.stringify({ space: "s", question: "x", padding: "x".repeat(70 * 1024) })
  expect((await call(suggest, "/api/notes/views/suggest", { body }, true)).status).toBe(413)
  const small = JSON.stringify({ space: "s", question: "x" })
  expect((await call(suggest, "/api/notes/views/suggest", { body: small }, true)).status).toBe(400)
})

test("the Inbox test endpoint is loopback only and ignored in production", () => {
  const read = (value: string) => {
    process.env.INBOX_AI_TEST_ENDPOINT = value
    return getLoopbackTestEndpoint("INBOX_AI_TEST_ENDPOINT")
  }
  expect(read("http://127.0.0.1:4000/v1/")).toBe("http://127.0.0.1:4000/v1")
  for (const value of [
    "https://evil.test/v1",
    "http://evil.test/v1",
    "http://127.0.0.1.evil.test",
    "x",
  ]) {
    expect(read(value)).toBeNull()
  }
  Object.assign(process.env, { NODE_ENV: "production" })
  expect(read("http://127.0.0.1:4000/v1")).toBeNull()
})
