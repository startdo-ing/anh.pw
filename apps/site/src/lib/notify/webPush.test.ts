import { describe, expect, test } from "bun:test"
import { createECDH, createPublicKey, randomBytes, verify } from "node:crypto"
import {
  base64UrlDecode,
  base64UrlEncode,
  buildPushRequest,
  createVapidJwt,
  decryptPushPayload,
  encryptPushPayload,
  generateVapidKeys,
  getVapidConfig,
  isAllowedPushEndpoint,
  MAX_PUSH_PAYLOAD_BYTES,
} from "./webPush"

function receiverKeys() {
  const ecdh = createECDH("prime256v1")
  ecdh.generateKeys()
  return {
    privateKey: base64UrlEncode(ecdh.getPrivateKey()),
    publicKey: base64UrlEncode(ecdh.getPublicKey()),
    auth: base64UrlEncode(randomBytes(16)),
  }
}

describe("RFC 8291 payload encryption", () => {
  test("reproduces the RFC 8291 section 5 / appendix A test vector", () => {
    const sender = createECDH("prime256v1")
    sender.setPrivateKey(base64UrlDecode("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"))
    expect(base64UrlEncode(sender.getPublicKey())).toBe(
      "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
    )

    const body = encryptPushPayload(
      Buffer.from("When I grow up, I want to be a watermelon"),
      {
        p256dh:
          "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
        auth: "BTBZMqHH6r4Tts7J_aSIgg",
      },
      { salt: base64UrlDecode("DGv6ra1nlYgDCS1FRnbzlw"), senderKeys: sender },
    )
    expect(base64UrlEncode(body)).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    )

    // And the receiver in the RFC can read it.
    const plaintext = decryptPushPayload(body, {
      privateKey: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
      publicKey:
        "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
      auth: "BTBZMqHH6r4Tts7J_aSIgg",
    })
    expect(plaintext.toString("utf8")).toBe("When I grow up, I want to be a watermelon")
  })

  test("round trip: the receiver key decrypts what was encrypted for it", () => {
    const receiver = receiverKeys()
    const message = JSON.stringify({
      title: "Bản tin sáng",
      body: "3 việc hôm nay · 日程",
      url: "/notes",
    })
    const body = encryptPushPayload(Buffer.from(message), {
      p256dh: receiver.publicKey,
      auth: receiver.auth,
    })
    expect(body.readUInt32BE(16)).toBe(4096)
    expect(body.readUInt8(20)).toBe(65)
    expect(decryptPushPayload(body, receiver).toString("utf8")).toBe(message)

    // A fresh salt and sender key every time: the same message never encrypts the same way.
    const again = encryptPushPayload(Buffer.from(message), {
      p256dh: receiver.publicKey,
      auth: receiver.auth,
    })
    expect(again.equals(body)).toBe(false)
  })

  test("another receiver, or a tampered body, cannot decrypt", () => {
    const receiver = receiverKeys()
    const body = encryptPushPayload(Buffer.from("secret"), {
      p256dh: receiver.publicKey,
      auth: receiver.auth,
    })
    expect(() => decryptPushPayload(body, receiverKeys())).toThrow()
    expect(() =>
      decryptPushPayload(body, { ...receiver, auth: base64UrlEncode(randomBytes(16)) }),
    ).toThrow()
    const tampered = Buffer.from(body)
    tampered[tampered.length - 20] ^= 1
    expect(() => decryptPushPayload(tampered, receiver)).toThrow()
  })

  test("rejects malformed keys and oversized payloads", () => {
    const receiver = receiverKeys()
    const keys = { p256dh: receiver.publicKey, auth: receiver.auth }
    expect(() => encryptPushPayload(Buffer.from("x"), { ...keys, p256dh: "AAAA" })).toThrow()
    expect(() => encryptPushPayload(Buffer.from("x"), { ...keys, auth: "AAAA" })).toThrow()
    expect(() => encryptPushPayload(Buffer.alloc(MAX_PUSH_PAYLOAD_BYTES + 1), keys)).toThrow()
    expect(encryptPushPayload(Buffer.alloc(MAX_PUSH_PAYLOAD_BYTES), keys).length).toBe(4096)
  })
})

describe("VAPID", () => {
  const keys = generateVapidKeys()
  const config = { ...keys, subject: "mailto:owner@example.com" }

  test("generates a P-256 key pair in the format browsers expect", () => {
    expect(base64UrlDecode(keys.publicKey).length).toBe(65)
    expect(base64UrlDecode(keys.publicKey)[0]).toBe(4)
    expect(base64UrlDecode(keys.privateKey).length).toBe(32)
  })

  test("signs an ES256 JWT that verifies with the public key", () => {
    const now = new Date("2026-12-25T00:00:00Z")
    const jwt = createVapidJwt("https://fcm.googleapis.com", config, { now })
    const [header, claims, signature] = jwt.split(".")
    expect(JSON.parse(base64UrlDecode(header).toString())).toEqual({ typ: "JWT", alg: "ES256" })
    expect(JSON.parse(base64UrlDecode(claims).toString())).toEqual({
      aud: "https://fcm.googleapis.com",
      exp: Math.floor(now.getTime() / 1000) + 12 * 3600,
      sub: "mailto:owner@example.com",
    })

    const point = base64UrlDecode(keys.publicKey)
    const publicKey = createPublicKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        x: base64UrlEncode(point.subarray(1, 33)),
        y: base64UrlEncode(point.subarray(33, 65)),
      },
    })
    const signed = Buffer.from(`${header}.${claims}`)
    const sig = base64UrlDecode(signature)
    expect(sig.length).toBe(64)
    expect(verify("sha256", signed, { key: publicKey, dsaEncoding: "ieee-p1363" }, sig)).toBe(true)
    expect(
      verify(
        "sha256",
        Buffer.from(`${header}.${claims}x`),
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        sig,
      ),
    ).toBe(false)
  })

  test("never issues a token that lives longer than a day", () => {
    const now = new Date("2026-12-25T00:00:00Z")
    const jwt = createVapidJwt("https://example.com", config, { now, ttlSeconds: 999_999 })
    const claims = JSON.parse(base64UrlDecode(jwt.split(".")[1]).toString())
    expect(claims.exp - Math.floor(now.getTime() / 1000)).toBe(24 * 3600)
  })

  test("builds the push request headers and an encrypted body", () => {
    const receiver = receiverKeys()
    const request = buildPushRequest(
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/abc",
        p256dh: receiver.publicKey,
        auth: receiver.auth,
      },
      Buffer.from("hello"),
      config,
    )
    expect(request.url).toBe("https://fcm.googleapis.com/fcm/send/abc")
    expect(request.headers["Content-Encoding"]).toBe("aes128gcm")
    expect(request.headers.TTL).toBe("86400")
    expect(request.headers.Authorization).toMatch(
      new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${keys.publicKey}$`),
    )
    expect(decryptPushPayload(request.body, receiver).toString()).toBe("hello")
  })

  test("reads the configuration from the environment, or reports it missing", () => {
    expect(getVapidConfig({})).toBeNull()
    expect(
      getVapidConfig({ VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey }),
    ).toBeNull()
    expect(
      getVapidConfig({
        VAPID_PUBLIC_KEY: "not-a-key",
        VAPID_PRIVATE_KEY: keys.privateKey,
        VAPID_SUBJECT: "mailto:a@b.c",
      }),
    ).toBeNull()
    expect(
      getVapidConfig({
        VAPID_PUBLIC_KEY: keys.publicKey,
        VAPID_PRIVATE_KEY: keys.privateKey,
        VAPID_SUBJECT: "owner@example.com",
      }),
    ).toBeNull()
    expect(
      getVapidConfig({
        VAPID_PUBLIC_KEY: ` ${keys.publicKey} `,
        VAPID_PRIVATE_KEY: keys.privateKey,
        VAPID_SUBJECT: "mailto:owner@example.com",
      }),
    ).toEqual(config)
  })
})

describe("push endpoint allow-list", () => {
  test("accepts the push services browsers use", () => {
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://db5p.notify.windows.com/w/?token=abc",
      "https://web.push.apple.com/abc",
    ]) {
      expect(isAllowedPushEndpoint(endpoint)).toBe(true)
    }
  })

  test("refuses everything else", () => {
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://localhost/push",
      "https://127.0.0.1/push",
      "https://169.254.169.254/latest/meta-data",
      "https://evil.example/fcm.googleapis.com",
      "https://fcm.googleapis.com.evil.example/x",
      "https://user:pw@fcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "notaurl",
      "",
    ]) {
      expect(isAllowedPushEndpoint(endpoint)).toBe(false)
    }
  })
})
