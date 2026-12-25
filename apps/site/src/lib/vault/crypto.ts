/**
 * Encryption of vault files. Server only.
 *
 * AES-256-GCM with a random 96-bit nonce per file. The file key is derived
 * with HKDF-SHA256 from the `VAULT_KEY` secret, a random salt per file and a
 * purpose label, so the secret itself never encrypts anything and no two files
 * share a key. The file's id is bound in as additional data: a blob copied over
 * another file's blob fails to decrypt.
 *
 * Stored layout: magic "AVLT1" (5) | salt (16) | nonce (12) | ciphertext | tag (16).
 * Decryption checks the tag before returning a single byte.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto"

const MAGIC = Buffer.from("AVLT1", "ascii")
const SALT_BYTES = 16
const NONCE_BYTES = 12
const TAG_BYTES = 16
const KEY_BYTES = 32
const HEADER_BYTES = MAGIC.length + SALT_BYTES + NONCE_BYTES

/** Bytes the stored blob is larger than the original file. */
export const VAULT_BLOB_OVERHEAD = HEADER_BYTES + TAG_BYTES

/** Shortest `VAULT_KEY` that is accepted. */
export const VAULT_KEY_MIN_LENGTH = 32

export type VaultKeyState = "ok" | "missing" | "weak"

export type VaultPurpose = "file"

/** The secret is not set, or too short to be one. */
export class VaultKeyError extends Error {
  readonly state: Exclude<VaultKeyState, "ok">
  constructor(state: Exclude<VaultKeyState, "ok">) {
    super(
      state === "missing"
        ? "VAULT_KEY is not set, so the vault cannot store or open files."
        : `VAULT_KEY is too short. Use at least ${VAULT_KEY_MIN_LENGTH} random characters.`,
    )
    this.name = "VaultKeyError"
    this.state = state
  }
}

/** The stored bytes are not a vault file, were changed, or belong to another key or file. */
export class VaultIntegrityError extends Error {
  constructor(message = "The stored file could not be verified.") {
    super(message)
    this.name = "VaultIntegrityError"
  }
}

type VaultEnv = Record<string, string | undefined>

export function vaultKeyState(env: VaultEnv = process.env): VaultKeyState {
  const secret = env.VAULT_KEY?.trim() ?? ""
  if (!secret) return "missing"
  return secret.length >= VAULT_KEY_MIN_LENGTH ? "ok" : "weak"
}

/** The `VAULT_KEY` secret. Throws `VaultKeyError` when it is missing or too short. */
export function requireVaultSecret(env: VaultEnv = process.env): string {
  const state = vaultKeyState(env)
  if (state !== "ok") throw new VaultKeyError(state)
  return (env.VAULT_KEY ?? "").trim()
}

function deriveKey(secret: string, purpose: VaultPurpose, salt: Uint8Array): Buffer {
  if (secret.length < VAULT_KEY_MIN_LENGTH) throw new VaultKeyError(secret ? "weak" : "missing")
  const info = Buffer.from(`anh.pw/vault/${purpose}/v1`, "utf8")
  return Buffer.from(hkdfSync("sha256", Buffer.from(secret, "utf8"), salt, info, KEY_BYTES))
}

function additionalData(purpose: VaultPurpose, context: string): Buffer {
  return Buffer.concat([MAGIC, Buffer.from(`\n${purpose}\n${context}`, "utf8")])
}

/**
 * Encrypts `plain`. `context` identifies what the bytes belong to (the file's
 * id) and must be given again to decrypt.
 */
export function encryptVaultBytes(
  plain: Uint8Array,
  secret: string,
  context: string,
  purpose: VaultPurpose = "file",
): Buffer {
  const salt = randomBytes(SALT_BYTES)
  const nonce = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv("aes-256-gcm", deriveKey(secret, purpose, salt), nonce, {
    authTagLength: TAG_BYTES,
  })
  cipher.setAAD(additionalData(purpose, context))
  const body = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.concat([MAGIC, salt, nonce, body, cipher.getAuthTag()])
}

/** Decrypts a blob made by `encryptVaultBytes`. Throws `VaultIntegrityError` on any mismatch. */
export function decryptVaultBytes(
  blob: Uint8Array,
  secret: string,
  context: string,
  purpose: VaultPurpose = "file",
): Buffer {
  const data = Buffer.from(blob.buffer, blob.byteOffset, blob.byteLength)
  if (data.length < VAULT_BLOB_OVERHEAD || !data.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new VaultIntegrityError("The stored file is not a vault file.")
  }
  const salt = data.subarray(MAGIC.length, MAGIC.length + SALT_BYTES)
  const nonce = data.subarray(MAGIC.length + SALT_BYTES, HEADER_BYTES)
  const body = data.subarray(HEADER_BYTES, data.length - TAG_BYTES)
  const tag = data.subarray(data.length - TAG_BYTES)
  try {
    const decipher = createDecipheriv("aes-256-gcm", deriveKey(secret, purpose, salt), nonce, {
      authTagLength: TAG_BYTES,
    })
    decipher.setAAD(additionalData(purpose, context))
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(body), decipher.final()])
  } catch (error) {
    if (error instanceof VaultKeyError) throw error
    throw new VaultIntegrityError()
  }
}
