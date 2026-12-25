import type { APIRoute } from "astro"
import { jsonData } from "../../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  unauthorized,
} from "../../../../../lib/api/ownerApi"
import { isVaultImage, vaultContentDisposition } from "../../../../../lib/vault/files"
import { vaultError, vaultErrorFrom } from "../../../../../lib/vault/http"
import { deleteVaultFile, readVaultFile } from "../../../../../lib/vault/model"

const downloadLimiter = createOwnerRateLimiter(90)
const writeLimiter = createOwnerRateLimiter(30)

/**
 * Sends one decrypted file to the signed-in owner. The whole file is verified
 * before the first byte leaves, it is never cached, and it is served as a
 * download; only images may be shown in place with `?inline=1`.
 */
export const GET: APIRoute = async ({ params, url, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(downloadLimiter)
  if (limited) return limited
  try {
    const result = await readVaultFile(params.fileId ?? "")
    if (!result.ok) return vaultError(result.code === "missing" ? "file_missing" : "not_found")
    const { file } = result
    const inline = url.searchParams.get("inline") === "1" && isVaultImage(file.mime)
    return new Response(new Uint8Array(file.bytes), {
      status: 200,
      headers: {
        "Content-Type": file.mime,
        "Content-Length": String(file.bytes.length),
        "Content-Disposition": vaultContentDisposition(file.name, inline ? "inline" : "attachment"),
        "Cache-Control": "no-store",
        Pragma: "no-cache",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Referrer-Policy": "no-referrer",
      },
    })
  } catch (error) {
    return vaultErrorFrom(error, "download")
  }
}

/** Removes one file from its document and from disk. */
export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  try {
    const deleted = await deleteVaultFile(params.fileId ?? "")
    return deleted ? jsonData({ ok: true }) : vaultError("not_found")
  } catch (error) {
    return vaultErrorFrom(error, "delete file")
  }
}
