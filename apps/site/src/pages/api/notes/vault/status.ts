import type { APIRoute } from "astro"
import { jsonData } from "../../../../lib/api/jsonResponse"
import { unauthorized } from "../../../../lib/api/ownerApi"
import { VAULT_MAX_FILE_BYTES } from "../../../../lib/vault/files"
import { vaultErrorFrom } from "../../../../lib/vault/http"
import { getVaultStatus } from "../../../../lib/vault/model"

/** Whether the key is usable, where files are kept and how much is stored. Never the key. */
export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  try {
    return jsonData({
      ok: true,
      status: await getVaultStatus(),
      maxFileBytes: VAULT_MAX_FILE_BYTES,
    })
  } catch (error) {
    return vaultErrorFrom(error, "status")
  }
}
