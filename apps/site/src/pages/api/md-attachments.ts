import { createAttachmentHandlers } from "@startdoing/markdown-editor/server"
import { createS3Storage } from "@startdoing/markdown-editor/server/s3"
import type { APIRoute } from "astro"
import { SESSION_AUTH_KEY } from "../../lib/auth/constants"
import { hasPermission } from "../../lib/auth/permissions"

function requireEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`Missing required R2 environment variable: ${name}`)
  }
  return value
}

let cachedHandlers: ReturnType<typeof createAttachmentHandlers> | null = null

function getHandlers() {
  if (cachedHandlers) return cachedHandlers
  const accountId = requireEnv("R2_ACCOUNT_ID")
  const storage = createS3Storage({
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    bucket: requireEnv("R2_BUCKET_NAME"),
    accessKeyId: requireEnv("R2_ACCESS_KEY_ID"),
    secretAccessKey: requireEnv("R2_SECRET_ACCESS_KEY"),
    region: "auto",
    publicBaseUrl: requireEnv("CDN_BASE_URL").replace(/\/$/, ""),
  })

  cachedHandlers = createAttachmentHandlers({
    storage,
    prefix: "md",
    policy: (_action, { request }) => {
      // Policy is evaluated per-request via locals stored in a WeakMap below.
      return requestPermissions.get(request) === true
    },
  })
  return cachedHandlers
}

const requestPermissions = new WeakMap<Request, boolean>()

const handleRequest: APIRoute = async ({ request, locals }) => {
  const userId = locals.session?.[SESSION_AUTH_KEY]?.userId ?? locals.readerAuth?.sub ?? null
  const canManageAttachments = locals.viewer != null && hasPermission(locals.viewer, "media:upload")
  requestPermissions.set(request, canManageAttachments)
  try {
    return await getHandlers().handle(request, userId)
  } finally {
    requestPermissions.delete(request)
  }
}

export const GET = handleRequest
export const POST = handleRequest
