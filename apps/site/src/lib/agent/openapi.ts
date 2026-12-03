import { buildAgentHelp } from "./help"

function toOpenApiPath(path: string): string {
  return path.replace(/:([a-zA-Z0-9_]+)/g, "{$1}")
}

function extractPathParams(path: string): Array<{
  name: string
  in: "path"
  required: true
  schema: { type: "string" }
}> {
  const params: Array<{
    name: string
    in: "path"
    required: true
    schema: { type: "string" }
  }> = []
  for (const match of path.matchAll(/:([a-zA-Z0-9_]+)/g)) {
    if (match[1]) {
      params.push({
        name: match[1],
        in: "path",
        required: true,
        schema: { type: "string" },
      })
    }
  }
  return params
}

function tagForPath(path: string): string {
  if (path.startsWith("/notes") || path.startsWith("/memos")) return "Notes"
  if (path.startsWith("/content")) return "Content"
  if (path.startsWith("/pages")) return "Pages"
  if (path.startsWith("/media")) return "Media"
  if (path.startsWith("/tags")) return "Tags"
  if (path.startsWith("/comments")) return "Comments"
  if (path.startsWith("/reserved-paths")) return "Reserved Paths"
  if (path.startsWith("/prompts") || path.startsWith("/ai")) return "AI & Prompts"
  if (path.startsWith("/posse")) return "POSSE"
  return "Site & Discovery"
}

export function buildOpenApiSpec(baseUrl?: string) {
  const help = buildAgentHelp(baseUrl)
  const paths: Record<string, Record<string, unknown>> = {}

  for (const endpoint of help.endpoints) {
    const openApiPath = toOpenApiPath(endpoint.path)
    const method = endpoint.method.toLowerCase()
    const pathParams = extractPathParams(endpoint.path)
    const queryParams = endpoint.query
      ? Object.entries(endpoint.query).map(([name, description]) => ({
          name,
          in: "query",
          required: endpoint.required?.includes(name) ?? false,
          description,
          schema: { type: "string" },
        }))
      : []

    const parameters = [...pathParams, ...queryParams]

    let requestBody: Record<string, unknown> | undefined
    if (endpoint.body && method !== "get") {
      if (endpoint.contentType === "multipart/form-data") {
        requestBody = {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                required: endpoint.required ?? [],
                properties: Object.fromEntries(
                  Object.entries(endpoint.body).map(([k, desc]) => [
                    k,
                    k === "file"
                      ? { type: "string", format: "binary", description: desc }
                      : { type: "string", description: desc },
                  ]),
                ),
              },
            },
          },
        }
      } else {
        requestBody = {
          required: (endpoint.required?.length ?? 0) > 0,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: endpoint.required ?? [],
                properties: Object.fromEntries(
                  Object.entries(endpoint.body).map(([k, desc]) => [k, { description: desc }]),
                ),
              },
            },
          },
        }
      }
    }

    const operationId =
      endpoint.mcpTool ??
      `${method}_${openApiPath.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "")}`

    paths[openApiPath] ??= {}
    paths[openApiPath][method] = {
      operationId,
      tags: [tagForPath(endpoint.path)],
      summary: endpoint.summary,
      ...(endpoint.scope ? { "x-required-scope": endpoint.scope } : {}),
      ...(parameters.length > 0 ? { parameters } : {}),
      ...(requestBody ? { requestBody } : {}),
      responses: {
        "200": {
          description: endpoint.response ?? "Success",
        },
        "400": { description: "Bad request" },
        "401": { description: "Unauthorized" },
        "403": { description: "Forbidden (missing token scope)" },
      },
    }
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "anh.pw Agent Management API",
      version: `1.0.${help.version}`,
      description:
        "Machine-facing API for AI assistants to manage anh.pw notes (memos), articles/posts, media, tags, pages, comments, prompts, and settings. Create Bearer tokens in /dash/tokens.",
    },
    servers: [{ url: help.apiBase }],
    security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "API token created in /dash/tokens (anh_...) or MANAGEMENT_API_TOKEN",
        },
        apiKeyAuth: {
          type: "apiKey",
          in: "header",
          name: "X-API-Key",
        },
      },
      schemas: help.shapes,
    },
    paths,
  }
}
