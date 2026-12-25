/**
 * Web Push without a dependency: VAPID (RFC 8292, ES256 JWT) and message
 * encryption (RFC 8291, `aes128gcm` content coding from RFC 8188), on `node:crypto`.
 *
 * Not exercised against a live push service on this machine: the crypto is
 * checked against the RFC 8291 test vector and a decrypt round trip.
 */
import {
  createCipheriv,
  createDecipheriv,
  createECDH,
  createPrivateKey,
  type ECDH,
  hkdfSync,
  randomBytes,
  sign,
} from "node:crypto"

const CURVE = "prime256v1"
const RECORD_SIZE = 4096
/** Largest plaintext that still fits one 4096-byte record (header 86, tag 16, delimiter 1). */
export const MAX_PUSH_PAYLOAD_BYTES = RECORD_SIZE - 86 - 16 - 1

export function base64UrlEncode(data: Uint8Array): string {
  return Buffer.from(data).toString("base64url")
}

export function base64UrlDecode(text: string): Buffer {
  return Buffer.from(text.replace(/=+$/, ""), "base64url")
}

// ─── VAPID ───────────────────────────────────────────────────────────────────

export interface VapidConfig {
  /** Uncompressed P-256 point, base64url (65 bytes). */
  publicKey: string
  /** P-256 private scalar, base64url (32 bytes). */
  privateKey: string
  /** `mailto:` or `https:` contact for the push service. */
  subject: string
}

function isValidVapidConfig(config: VapidConfig): boolean {
  try {
    const publicKey = base64UrlDecode(config.publicKey)
    const privateKey = base64UrlDecode(config.privateKey)
    return (
      publicKey.length === 65 &&
      publicKey[0] === 4 &&
      privateKey.length === 32 &&
      /^(mailto:|https:\/\/)/.test(config.subject)
    )
  } catch {
    return false
  }
}

/** VAPID settings from the environment, or `null` when unset or malformed. */
export function getVapidConfig(env: NodeJS.ProcessEnv = process.env): VapidConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim() ?? ""
  const privateKey = env.VAPID_PRIVATE_KEY?.trim() ?? ""
  const subject = env.VAPID_SUBJECT?.trim() ?? ""
  if (!publicKey || !privateKey || !subject) return null
  const config = { publicKey, privateKey, subject }
  return isValidVapidConfig(config) ? config : null
}

export function isWebPushConfigured(): boolean {
  return getVapidConfig() !== null
}

/** A new VAPID key pair, both base64url. */
export function generateVapidKeys(): { publicKey: string; privateKey: string } {
  const ecdh = createECDH(CURVE)
  ecdh.generateKeys()
  return {
    publicKey: base64UrlEncode(ecdh.getPublicKey()),
    privateKey: base64UrlEncode(ecdh.getPrivateKey()),
  }
}

/** The signed JWT for the `Authorization: vapid t=…, k=…` header. */
export function createVapidJwt(
  audience: string,
  config: VapidConfig,
  options: { now?: Date; ttlSeconds?: number } = {},
): string {
  const publicKey = base64UrlDecode(config.publicKey)
  const key = createPrivateKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      d: config.privateKey,
      x: base64UrlEncode(publicKey.subarray(1, 33)),
      y: base64UrlEncode(publicKey.subarray(33, 65)),
    },
  })
  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000)
  // Push services reject tokens that live longer than 24 hours.
  const ttl = Math.min(options.ttlSeconds ?? 12 * 3600, 24 * 3600)
  const header = base64UrlEncode(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })))
  const claims = base64UrlEncode(
    Buffer.from(JSON.stringify({ aud: audience, exp: nowSeconds + ttl, sub: config.subject })),
  )
  const signingInput = `${header}.${claims}`
  const signature = sign("sha256", Buffer.from(signingInput), {
    key,
    dsaEncoding: "ieee-p1363",
  })
  return `${signingInput}.${base64UrlEncode(signature)}`
}

// ─── RFC 8291 message encryption ─────────────────────────────────────────────

export interface PushKeys {
  /** The browser's P-256 public key, base64url (65 bytes). */
  p256dh: string
  /** The browser's auth secret, base64url (16 bytes). */
  auth: string
}

function hkdf(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Buffer {
  return Buffer.from(hkdfSync("sha256", ikm, salt, info, length))
}

function deriveContentKeys(
  sharedSecret: Buffer,
  authSecret: Buffer,
  receiverPublic: Buffer,
  senderPublic: Buffer,
  salt: Buffer,
): { key: Buffer; nonce: Buffer } {
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "ascii"),
    receiverPublic,
    senderPublic,
  ])
  const ikm = hkdf(sharedSecret, authSecret, keyInfo, 32)
  return {
    key: hkdf(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0", "ascii"), 16),
    nonce: hkdf(ikm, salt, Buffer.from("Content-Encoding: nonce\0", "ascii"), 12),
  }
}

/**
 * Encrypts a payload for one subscription. The result is the request body for
 * `Content-Encoding: aes128gcm`. `salt` and `senderKeys` exist for test vectors.
 */
export function encryptPushPayload(
  payload: Uint8Array,
  keys: PushKeys,
  options: { salt?: Buffer; senderKeys?: ECDH } = {},
): Buffer {
  if (payload.length > MAX_PUSH_PAYLOAD_BYTES) {
    throw new Error(`Push payload is larger than ${MAX_PUSH_PAYLOAD_BYTES} bytes.`)
  }
  const receiverPublic = base64UrlDecode(keys.p256dh)
  const authSecret = base64UrlDecode(keys.auth)
  if (receiverPublic.length !== 65 || receiverPublic[0] !== 4) {
    throw new Error("Invalid p256dh key.")
  }
  if (authSecret.length !== 16) throw new Error("Invalid auth secret.")

  const sender = options.senderKeys ?? createECDH(CURVE)
  if (!options.senderKeys) sender.generateKeys()
  const senderPublic = sender.getPublicKey()
  const sharedSecret = sender.computeSecret(receiverPublic)
  const salt = options.salt ?? randomBytes(16)
  const { key, nonce } = deriveContentKeys(
    sharedSecret,
    authSecret,
    receiverPublic,
    senderPublic,
    salt,
  )

  const cipher = createCipheriv("aes-128-gcm", key, nonce)
  // 0x02 marks the last (here: only) record.
  const ciphertext = Buffer.concat([
    cipher.update(Buffer.from(payload)),
    cipher.update(Buffer.from([2])),
    cipher.final(),
    cipher.getAuthTag(),
  ])

  const header = Buffer.alloc(21)
  salt.copy(header, 0)
  header.writeUInt32BE(RECORD_SIZE, 16)
  header.writeUInt8(senderPublic.length, 20)
  return Buffer.concat([header, senderPublic, ciphertext])
}

/** The receiving side, as a browser would do it. Used by tests to prove a round trip. */
export function decryptPushPayload(
  body: Uint8Array,
  receiver: { privateKey: string; publicKey: string; auth: string },
): Buffer {
  const data = Buffer.from(body)
  const salt = data.subarray(0, 16)
  const keyLength = data.readUInt8(20)
  const senderPublic = data.subarray(21, 21 + keyLength)
  const ciphertext = data.subarray(21 + keyLength)

  const ecdh = createECDH(CURVE)
  ecdh.setPrivateKey(base64UrlDecode(receiver.privateKey))
  const sharedSecret = ecdh.computeSecret(senderPublic)
  const { key, nonce } = deriveContentKeys(
    sharedSecret,
    base64UrlDecode(receiver.auth),
    base64UrlDecode(receiver.publicKey),
    Buffer.from(senderPublic),
    Buffer.from(salt),
  )
  const decipher = createDecipheriv("aes-128-gcm", key, nonce)
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16))
  const padded = Buffer.concat([
    decipher.update(ciphertext.subarray(0, ciphertext.length - 16)),
    decipher.final(),
  ])
  // Strip the padding delimiter (0x02 for the last record) and any zero padding after it.
  let end = padded.length - 1
  while (end >= 0 && padded[end] === 0) end -= 1
  if (end < 0 || padded[end] !== 2) throw new Error("Malformed push record.")
  return padded.subarray(0, end)
}

// ─── Sending ─────────────────────────────────────────────────────────────────

/** Push services browsers actually hand out. Anything else is refused (no arbitrary outbound POSTs). */
export const PUSH_ENDPOINT_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "push.services.mozilla.com",
  "notify.windows.com",
  "push.apple.com",
] as const

export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return false
  }
  if (url.protocol !== "https:" || url.username || url.password) return false
  if (url.port && url.port !== "443") return false
  const host = url.hostname.toLowerCase()
  return PUSH_ENDPOINT_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`),
  )
}

export interface PushTarget extends PushKeys {
  endpoint: string
}

export type PushSendResult =
  | { ok: true; status: number }
  /** `gone`: the push service says the subscription no longer exists (404/410) — delete it. */
  | { ok: false; status: number | null; gone: boolean; reason: string }

export function buildPushRequest(
  target: PushTarget,
  payload: Uint8Array,
  config: VapidConfig,
  options: {
    ttlSeconds?: number
    urgency?: "very-low" | "low" | "normal" | "high"
    now?: Date
  } = {},
): { url: string; headers: Record<string, string>; body: Buffer } {
  const audience = new URL(target.endpoint).origin
  const jwt = createVapidJwt(audience, config, { now: options.now })
  return {
    url: target.endpoint,
    headers: {
      Authorization: `vapid t=${jwt}, k=${config.publicKey}`,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(options.ttlSeconds ?? 24 * 3600),
      Urgency: options.urgency ?? "normal",
    },
    body: encryptPushPayload(payload, target),
  }
}

/** Sends one encrypted push message. Never throws. */
export async function sendWebPush(
  target: PushTarget,
  payload: Uint8Array,
  config: VapidConfig,
  options: { ttlSeconds?: number; urgency?: "very-low" | "low" | "normal" | "high" } = {},
): Promise<PushSendResult> {
  if (!isAllowedPushEndpoint(target.endpoint)) {
    return { ok: false, status: null, gone: false, reason: "endpoint_not_allowed" }
  }
  try {
    const request = buildPushRequest(target, payload, config, options)
    const res = await fetch(request.url, {
      method: "POST",
      headers: request.headers,
      body: new Uint8Array(request.body),
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    })
    if (res.ok) return { ok: true, status: res.status }
    return {
      ok: false,
      status: res.status,
      gone: res.status === 404 || res.status === 410,
      reason: "http",
    }
  } catch (error) {
    return {
      ok: false,
      status: null,
      gone: false,
      reason: error instanceof Error ? error.name : "network",
    }
  }
}
