/** Browser calls to the vault API. */
import { type ApiResult, lifeRequest } from "../habits/client"
import type { VaultKeyState } from "./crypto"
import type { VaultDocumentDto, VaultDocumentInput, VaultFileDto } from "./documents"
import { sniffVaultMime, VAULT_MAX_FILE_BYTES, type VaultUploadRejection } from "./files"

function json(method: string, body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
}

export function fetchVault() {
  return lifeRequest<{ todayKey: string; keyState: VaultKeyState; documents: VaultDocumentDto[] }>(
    "/api/notes/vault",
  )
}

export function createVaultDocumentRequest(input: VaultDocumentInput) {
  return lifeRequest<{ document: VaultDocumentDto }>("/api/notes/vault", json("POST", input))
}

export function updateVaultDocumentRequest(id: string, input: VaultDocumentInput) {
  return lifeRequest<{ document: VaultDocumentDto }>(`/api/notes/vault/${id}`, json("PUT", input))
}

export function deleteVaultDocumentRequest(id: string) {
  return lifeRequest<{ filesRemoved: number }>(`/api/notes/vault/${id}`, { method: "DELETE" })
}

export function deleteVaultFileRequest(fileId: string) {
  return lifeRequest<Record<string, never>>(`/api/notes/vault/files/${fileId}`, {
    method: "DELETE",
  })
}

/** Address of the session-checked download. `inline` only has an effect for images. */
export function vaultFileUrl(fileId: string, inline = false): string {
  return `/api/notes/vault/files/${fileId}${inline ? "?inline=1" : ""}`
}

/** The same size and type check the server makes, so a wrong file fails before it is sent. */
export async function precheckVaultFile(file: File): Promise<VaultUploadRejection | null> {
  if (file.size === 0) return "empty"
  if (file.size > VAULT_MAX_FILE_BYTES) return "too_large"
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  return sniffVaultMime(head) ? null : "type"
}

/** Sends one file as the raw request body; the server encrypts it before storing it. */
export function uploadVaultFile(
  documentId: string,
  file: File,
): Promise<ApiResult<{ file: VaultFileDto }>> {
  return lifeRequest<{ file: VaultFileDto }>(`/api/notes/vault/${documentId}/files`, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "X-Vault-Filename": encodeURIComponent(file.name),
    },
    body: file,
  })
}
