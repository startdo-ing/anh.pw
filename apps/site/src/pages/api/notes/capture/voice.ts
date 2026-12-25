import type { APIRoute } from "astro"
import { aiRateLimit, isPrivateAiAllowed } from "../../../../lib/ai/guard"
import { jsonData } from "../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import {
  audioTypeOf,
  CAPTURE_MAX_UPLOAD_BYTES,
  captureFilename,
  composeVoiceContent,
} from "../../../../lib/capture/media"
import { getCaptureStatus } from "../../../../lib/capture/status"
import { captureToInbox, loadTriageContext, toInboxItemDto } from "../../../../lib/inbox/service"
import { saveUpload } from "../../../../lib/media/storage"
import { transcribeAudioBuffer } from "../../../../lib/telegram/bot"

const limiter = createOwnerRateLimiter(12)

function refuse(code: string, message: string, status: number): Response {
  return Response.json(
    { ok: false, code, message },
    { status, headers: { "Cache-Control": "private, no-store" } },
  )
}

/**
 * A voice note recorded in the app: multipart `file` (+ optional `note`).
 * The recording is transcribed when the owner allowed private data to go to
 * the AI provider, stored when media storage is configured, and saved to the
 * Inbox when at least one of the two worked.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(limiter)
  if (limited) return limited

  const status = await getCaptureStatus()
  if (!status.voiceEnabled) {
    return refuse("voice_off", "Voice notes are switched off in settings.", 403)
  }
  const mayTranscribe = status.transcriptionConfigured && (await isPrivateAiAllowed())
  if (!mayTranscribe && !status.storageConfigured) {
    return refuse(
      "voice_unavailable",
      "Voice notes need the AI provider (to transcribe) or media storage (to keep the recording). Neither is available.",
      503,
    )
  }

  const declared = Number(request.headers.get("content-length") ?? "0")
  if (Number.isFinite(declared) && declared > CAPTURE_MAX_UPLOAD_BYTES + 64 * 1024) {
    return refuse("too_large", "The recording is larger than 10 MB.", 413)
  }
  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return refuse("invalid", "The upload could not be read.", 400)
  }
  const file = form.get("file")
  if (!(file instanceof File) || file.size === 0) {
    return refuse("invalid", "No recording was sent.", 400)
  }
  if (file.size > CAPTURE_MAX_UPLOAD_BYTES) {
    return refuse("too_large", "The recording is larger than 10 MB.", 413)
  }
  const type = audioTypeOf(file.type)
  if (!type) return refuse("invalid", "That is not a recording this app can keep.", 415)

  const buffer = await file.arrayBuffer()
  const filename = captureFilename("voice", type.ext)

  let transcript: string | null = null
  let transcriptState: "done" | "off" | "limited" | "failed" = "off"
  if (mayTranscribe) {
    if (aiRateLimit("voice").allowed) {
      transcript = await transcribeAudioBuffer(buffer, filename, type.mime)
      transcriptState = transcript ? "done" : "failed"
    } else {
      transcriptState = "limited"
    }
  }

  let audioUrl: string | null = null
  if (status.storageConfigured) {
    try {
      const asset = await saveUpload(new File([buffer], filename, { type: type.mime }))
      audioUrl = asset?.cdnUrl ?? null
    } catch (error) {
      console.error("[POST /api/notes/capture/voice] could not store the recording:", error)
    }
  }
  if (!transcript && !audioUrl) {
    return refuse(
      "voice_failed",
      "The recording could not be transcribed or stored, so nothing was saved.",
      502,
    )
  }

  const caption = form.get("note")
  const result = await captureToInbox({
    kind: "voice",
    content: composeVoiceContent({
      transcript,
      caption: typeof caption === "string" ? caption : "",
      audioUrl,
      fallbackLabel: "Voice note (no transcript)",
    }),
  })
  if (!result.ok) return refuse("failed", result.error, 400)
  return jsonData({
    ok: true,
    inInbox: result.inInbox,
    actionId: result.actionId,
    transcript: transcriptState,
    stored: Boolean(audioUrl),
    item: toInboxItemDto(result.memo, await loadTriageContext()),
  })
}
