import type { APIRoute } from "astro"
import { jsonData } from "../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import { sanitizeVaultDocumentInput } from "../../../../lib/vault/documents"
import { vaultError, vaultErrorFrom } from "../../../../lib/vault/http"
import {
  deleteVaultDocument,
  getVaultDocument,
  updateVaultDocument,
} from "../../../../lib/vault/model"

const writeLimiter = createOwnerRateLimiter(30)

export const GET: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  try {
    const document = await getVaultDocument(params.id ?? "")
    return document ? jsonData({ ok: true, document }) : vaultError("not_found")
  } catch (error) {
    return vaultErrorFrom(error, "read")
  }
}

/** Replaces the document's details. Files are untouched. */
export const PUT: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  const body = await readJsonBody(request, 16_384)
  if (!body.ok) return body.response
  const input = sanitizeVaultDocumentInput(body.value)
  if (!input.ok) return vaultError(input.code)
  try {
    const result = await updateVaultDocument(params.id ?? "", input.value)
    return result.ok ? jsonData({ ok: true, document: result.document }) : vaultError(result.code)
  } catch (error) {
    return vaultErrorFrom(error, "update")
  }
}

/** Deletes the document and every one of its files, in the database and on disk. */
export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  try {
    const result = await deleteVaultDocument(params.id ?? "")
    if (!result.deleted) return vaultError("not_found")
    return jsonData({ ok: true, filesRemoved: result.filesRemoved })
  } catch (error) {
    return vaultErrorFrom(error, "delete")
  }
}
