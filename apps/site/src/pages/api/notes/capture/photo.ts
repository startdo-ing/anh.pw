import type { APIRoute } from "astro"
import { callAiMessages } from "../../../../lib/ai/client"
import { aiRateLimit, isPrivateAiAllowed } from "../../../../lib/ai/guard"
import { getLoopbackTestEndpoint } from "../../../../lib/ai/testEndpoint"
import { jsonData } from "../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import {
  CAPTURE_MAX_UPLOAD_BYTES,
  captureFilename,
  cleanOcrText,
  composePhotoContent,
  OCR_MAX_IMAGE_BYTES,
  OCR_SYSTEM_PROMPT,
  sniffImage,
} from "../../../../lib/capture/media"
import { getCaptureStatus } from "../../../../lib/capture/status"
import { captureToInbox, loadTriageContext, toInboxItemDto } from "../../../../lib/inbox/service"
import { saveUpload } from "../../../../lib/media/storage"

const limiter = createOwnerRateLimiter(20)

function refuse(code: string, message: string, status: number): Response {
  return Response.json(
    { ok: false, code, message },
    { status, headers: { "Cache-Control": "private, no-store" } },
  )
}

/** Test hook (never in production): an OpenAI-compatible endpoint to use for OCR. */
function ocrConfigOverride() {
  const endpoint = getLoopbackTestEndpoint("INBOX_AI_TEST_ENDPOINT")
  return endpoint ? { endpoint, apiKey: "test", model: "fake-ocr" } : undefined
}

/**
 * A photo taken or picked in the app: multipart `file` (+ optional `note`).
 * Stored like every note attachment; its text is read by the AI provider only
 * when "Read text from photos" is on and private data may go to the provider.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(limiter)
  if (limited) return limited

  const status = await getCaptureStatus()
  if (!status.storageConfigured) {
    return refuse(
      "storage_not_configured",
      "Photos need media storage, which is not configured on this server.",
      503,
    )
  }

  const declared = Number(request.headers.get("content-length") ?? "0")
  if (Number.isFinite(declared) && declared > CAPTURE_MAX_UPLOAD_BYTES + 64 * 1024) {
    return refuse("too_large", "The photo is larger than 10 MB.", 413)
  }
  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return refuse("invalid", "The upload could not be read.", 400)
  }
  const file = form.get("file")
  if (!(file instanceof File) || file.size === 0)
    return refuse("invalid", "No photo was sent.", 400)
  if (file.size > CAPTURE_MAX_UPLOAD_BYTES) {
    return refuse("too_large", "The photo is larger than 10 MB.", 413)
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const image = sniffImage(bytes)
  if (!image) return refuse("invalid", "Only JPEG, PNG, WebP and GIF photos are accepted.", 415)

  let imageUrl: string
  try {
    const asset = await saveUpload(
      new File([bytes], captureFilename("photo", image.ext), { type: image.mime }),
    )
    if (!asset?.cdnUrl) throw new Error("no asset")
    imageUrl = asset.cdnUrl
  } catch (error) {
    console.error("[POST /api/notes/capture/photo] could not store the photo:", error)
    return refuse("storage_failed", "The photo could not be stored, so nothing was saved.", 502)
  }

  let ocrText = ""
  let ocr: "done" | "off" | "consent" | "too_large" | "limited" | "failed" | "empty" = "off"
  if (status.ocrEnabled) {
    if (!(await isPrivateAiAllowed())) ocr = "consent"
    else if (bytes.byteLength > OCR_MAX_IMAGE_BYTES) ocr = "too_large"
    else if (!aiRateLimit("ocr").allowed) ocr = "limited"
    else {
      try {
        const answer = await callAiMessages({
          feature: "ocr",
          messages: [
            { role: "system", content: OCR_SYSTEM_PROMPT },
            {
              role: "user",
              content: [
                { type: "text", text: "Read the text in this photo." },
                {
                  type: "image_url",
                  image_url: {
                    url: `data:${image.mime};base64,${Buffer.from(bytes).toString("base64")}`,
                    detail: "high",
                  },
                },
              ],
            },
          ],
          temperature: 0,
          maxTokens: 1_200,
          timeoutMs: 45_000,
          configOverride: ocrConfigOverride(),
        })
        ocrText = cleanOcrText(answer.content)
        ocr = ocrText ? "done" : "empty"
      } catch (error) {
        console.error("[POST /api/notes/capture/photo] text extraction failed:", error)
        ocr = "failed"
      }
    }
  }

  const caption = form.get("note")
  const result = await captureToInbox({
    kind: "photo",
    content: composePhotoContent({
      caption: typeof caption === "string" ? caption : "",
      imageUrl,
      ocrText,
    }),
  })
  if (!result.ok) return refuse("failed", result.error, 400)
  return jsonData({
    ok: true,
    inInbox: result.inInbox,
    actionId: result.actionId,
    ocr,
    item: toInboxItemDto(result.memo, await loadTriageContext()),
  })
}
