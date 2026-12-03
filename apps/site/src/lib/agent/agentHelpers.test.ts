import { describe, expect, test } from "bun:test"
import { extractMemoTasks } from "../notes/taskList"
import { buildAgentHelp } from "./help"
import { formatFrontmatterMarkdown, wantsMarkdownResponse } from "./markdownNegotiation"
import { buildOpenApiSpec } from "./openapi"

describe("agent discovery & markdown helpers", () => {
  test("wantsMarkdownResponse matches ?format=md and Accept: text/markdown without text/html", () => {
    expect(
      wantsMarkdownResponse(
        new Request("https://anh.pw/posts/hello?format=md"),
        new URL("https://anh.pw/posts/hello?format=md"),
      ),
    ).toBe(true)

    expect(
      wantsMarkdownResponse(
        new Request("https://anh.pw/posts/hello", {
          headers: { Accept: "text/markdown, text/plain;q=0.8" },
        }),
        new URL("https://anh.pw/posts/hello"),
      ),
    ).toBe(true)

    expect(
      wantsMarkdownResponse(
        new Request("https://anh.pw/posts/hello", {
          headers: { Accept: "text/html,application/xhtml+xml,text/markdown;q=0.5" },
        }),
        new URL("https://anh.pw/posts/hello"),
      ),
    ).toBe(false)
  })

  test("formatFrontmatterMarkdown emits YAML frontmatter including nested metadata and body", () => {
    const md = formatFrontmatterMarkdown(
      {
        title: "Hello",
        tags: ["notes", "ai"],
        isPinned: false,
        task: { enabled: true, status: "todo", dueAt: "2026-12-05" },
        geo: { lat: 10.77, lng: 106.7, label: "Office" },
      },
      "\n# Heading\n\nBody text.",
    )
    expect(md).toContain("---\n")
    expect(md).toContain('title: "Hello"')
    expect(md).toContain('tags: ["notes", "ai"]')
    expect(md).toContain("isPinned: false")
    expect(md).toContain('task:\n  enabled: true\n  status: "todo"\n  dueAt: "2026-12-05"')
    expect(md).toContain('geo:\n  lat: 10.77\n  lng: 106.7\n  label: "Office"')
    expect(md).toContain("# Heading\n\nBody text.")
  })

  test("extractMemoTasks extracts ordered checklist items matching toggleMemoTask", () => {
    const tasks = extractMemoTasks(
      ["Intro", "- [ ] Buy milk", "* [x] Ship API", "+ [X] Write tests", "Footer"].join("\n"),
    )
    expect(tasks).toEqual([
      { index: 0, text: "Buy milk", completed: false },
      { index: 1, text: "Ship API", completed: true },
      { index: 2, text: "Write tests", completed: true },
    ])
  })

  test("buildAgentHelp includes Notes, Content, Settings, and OpenAPI docs", () => {
    const help = buildAgentHelp("https://anh.pw")
    expect(help.openApiUrl).toBe("https://anh.pw/api/agent/openapi.json")
    expect(help.llmsTxtUrl).toBe("https://anh.pw/llms.txt")
    expect(help.endpoints.some((e) => e.path === "/notes" && e.method === "GET")).toBe(true)
    expect(help.endpoints.some((e) => e.path === "/notes/:id/promote" && e.method === "POST")).toBe(
      true,
    )
    expect(help.endpoints.some((e) => e.path === "/notes/spaces" && e.method === "POST")).toBe(true)
    expect(help.endpoints.some((e) => e.path === "/overview" && e.method === "GET")).toBe(true)
    expect(help.shapes.Memo).toBeDefined()
  })

  test("buildOpenApiSpec generates valid OpenAPI 3.1 document with bearerAuth", () => {
    const spec = buildOpenApiSpec("https://anh.pw")
    expect(spec.openapi).toBe("3.1.0")
    expect(spec.servers[0]?.url).toBe("https://anh.pw/api/agent")
    expect(spec.components.securitySchemes.bearerAuth).toBeDefined()
    expect(spec.paths["/notes"]).toBeDefined()
    expect(spec.paths["/notes/{id}"]).toBeDefined()
    expect(spec.paths["/notes/{id}/promote"]).toBeDefined()
    expect(spec.paths["/content/{id}/publish"]).toBeDefined()
  })
})
