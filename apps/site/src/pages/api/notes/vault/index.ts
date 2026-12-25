import type { APIRoute } from "astro"
import { jsonData } from "../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import { todayKeyInNotesZone } from "../../../../lib/notes/pulse"
import { vaultKeyState } from "../../../../lib/vault/crypto"
import { sanitizeVaultDocumentInput } from "../../../../lib/vault/documents"
import { vaultError, vaultErrorFrom } from "../../../../lib/vault/http"
import { createVaultDocument, listVaultDocuments } from "../../../../lib/vault/model"

const writeLimiter = createOwnerRateLimiter(30)

/** Documents with the metadata of their files. Never file contents. */
export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  try {
    return jsonData({
      ok: true,
      todayKey: todayKeyInNotesZone(),
      keyState: vaultKeyState(),
      documents: await listVaultDocuments(),
    })
  } catch (error) {
    return vaultErrorFrom(error, "list")
  }
}

/** Creates a document (details only; files are added one by one afterwards). */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  const body = await readJsonBody(request, 16_384)
  if (!body.ok) return body.response
  const input = sanitizeVaultDocumentInput(body.value)
  if (!input.ok) return vaultError(input.code)
  try {
    const document = await createVaultDocument(input.value)
    if (!document) return vaultError("person")
    return jsonData({ ok: true, document }, 201)
  } catch (error) {
    return vaultErrorFrom(error, "create")
  }
}
