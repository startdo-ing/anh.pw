import type { APIRoute } from "astro"
import { jsonData } from "../../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  unauthorized,
} from "../../../../../lib/api/ownerApi"
import { requireVaultSecret } from "../../../../../lib/vault/crypto"
import { VAULT_MAX_FILE_BYTES } from "../../../../../lib/vault/files"
import {
  readCappedBody,
  readUploadFilename,
  vaultError,
  vaultErrorFrom,
} from "../../../../../lib/vault/http"
import { addVaultFile } from "../../../../../lib/vault/model"

/** 30 uploads per 10 minutes. */
const uploadLimiter = createOwnerRateLimiter(30, 10 * 60_000)

/**
 * Adds one file to a document. The body is the raw file; its name comes
 * percent-encoded in `X-Vault-Filename`. The type is decided from the bytes
 * (PDF or image), the size is capped while reading, and the file is encrypted
 * before it touches the disk. Without a usable `VAULT_KEY` nothing is read.
 */
export const POST: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(uploadLimiter)
  if (limited) return limited
  try {
    requireVaultSecret()
    const body = await readCappedBody(request, VAULT_MAX_FILE_BYTES)
    if (!body.ok) return vaultError(body.code)
    const result = await addVaultFile(params.id ?? "", {
      bytes: body.bytes,
      name: readUploadFilename(request),
    })
    if (!result.ok) return vaultError(result.code)
    return jsonData({ ok: true, file: result.file }, 201)
  } catch (error) {
    return vaultErrorFrom(error, "upload")
  }
}
