import { describe, expect, test } from "bun:test"
import { randomBytes } from "node:crypto"
import { existsSync } from "node:fs"
import path from "node:path"
import {
  decryptVaultBytes,
  encryptVaultBytes,
  requireVaultSecret,
  VAULT_BLOB_OVERHEAD,
  VaultIntegrityError,
  VaultKeyError,
  vaultKeyState,
} from "./crypto"
import {
  parseVaultDateKey,
  sanitizeReminderDays,
  sanitizeVaultDocumentInput,
  sortVaultDocuments,
  vaultExpiryState,
} from "./documents"
import {
  checkVaultUpload,
  formatVaultBytes,
  isVaultStorageKey,
  sanitizeVaultFilename,
  sniffVaultMime,
  VAULT_MAX_FILE_BYTES,
  vaultContentDisposition,
} from "./files"
import {
  ensureVaultDir,
  isPublicVaultDir,
  readVaultBlob,
  VaultStorageError,
  vaultDir,
  writeVaultBlob,
} from "./storage"

const SECRET = "test-secret-0123456789-abcdefghijklmnopqrstuvwxyz"
const OTHER_SECRET = "another-secret-0123456789-abcdefghijklmnopqrstuv"
const FILE_ID = "5b2f1c1e-0000-4000-8000-000000000001"

const PDF = Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(2048)])
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  randomBytes(64),
])
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(64)])
const GIF = Buffer.concat([Buffer.from("GIF89a"), randomBytes(64)])
const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([1, 2, 3, 4]),
  Buffer.from("WEBP"),
  randomBytes(64),
])

describe("vault key", () => {
  test("missing, weak and ok", () => {
    expect(vaultKeyState({})).toBe("missing")
    expect(vaultKeyState({ VAULT_KEY: "   " })).toBe("missing")
    expect(vaultKeyState({ VAULT_KEY: "short" })).toBe("weak")
    expect(vaultKeyState({ VAULT_KEY: SECRET })).toBe("ok")
  })

  test("requireVaultSecret refuses a missing or short key", () => {
    expect(() => requireVaultSecret({})).toThrow(VaultKeyError)
    expect(() => requireVaultSecret({ VAULT_KEY: "short" })).toThrow(VaultKeyError)
    expect(requireVaultSecret({ VAULT_KEY: ` ${SECRET} ` })).toBe(SECRET)
  })

  test("the error never contains the key", () => {
    try {
      requireVaultSecret({ VAULT_KEY: "tooshort-secret" })
      throw new Error("expected a VaultKeyError")
    } catch (error) {
      expect(error).toBeInstanceOf(VaultKeyError)
      expect((error as Error).message).not.toContain("tooshort-secret")
    }
  })
})

describe("vault crypto", () => {
  test("round trip returns the identical bytes", () => {
    const blob = encryptVaultBytes(PDF, SECRET, FILE_ID)
    expect(blob.length).toBe(PDF.length + VAULT_BLOB_OVERHEAD)
    expect(decryptVaultBytes(blob, SECRET, FILE_ID).equals(PDF)).toBe(true)
  })

  test("the stored bytes do not contain the original", () => {
    const plain = Buffer.from(`%PDF-1.7 ${"Passport number C1234567 ".repeat(40)}`)
    const blob = encryptVaultBytes(plain, SECRET, FILE_ID)
    expect(blob.includes(Buffer.from("Passport number"))).toBe(false)
    expect(blob.includes(Buffer.from("%PDF"))).toBe(false)
    expect(sniffVaultMime(blob)).toBeNull()
  })

  test("the same file encrypts differently every time", () => {
    const first = encryptVaultBytes(PDF, SECRET, FILE_ID)
    const second = encryptVaultBytes(PDF, SECRET, FILE_ID)
    expect(first.equals(second)).toBe(false)
    // Salt and nonce both differ.
    expect(first.subarray(5, 21).equals(second.subarray(5, 21))).toBe(false)
    expect(first.subarray(21, 33).equals(second.subarray(21, 33))).toBe(false)
  })

  test("a flipped byte anywhere fails", () => {
    const blob = encryptVaultBytes(PDF, SECRET, FILE_ID)
    // Magic, salt, nonce, first, middle and last ciphertext byte, and the tag.
    const positions = [0, 6, 22, 33, Math.floor(blob.length / 2), blob.length - 17, blob.length - 1]
    for (const position of positions) {
      const tampered = Buffer.from(blob)
      tampered[position] ^= 0x01
      expect(() => decryptVaultBytes(tampered, SECRET, FILE_ID)).toThrow(VaultIntegrityError)
    }
  })

  test("a truncated or extended blob fails", () => {
    const blob = encryptVaultBytes(PDF, SECRET, FILE_ID)
    expect(() => decryptVaultBytes(blob.subarray(0, blob.length - 1), SECRET, FILE_ID)).toThrow(
      VaultIntegrityError,
    )
    expect(() =>
      decryptVaultBytes(Buffer.concat([blob, Buffer.from([0])]), SECRET, FILE_ID),
    ).toThrow(VaultIntegrityError)
    expect(() => decryptVaultBytes(Buffer.alloc(10), SECRET, FILE_ID)).toThrow(VaultIntegrityError)
    expect(() => decryptVaultBytes(PDF, SECRET, FILE_ID)).toThrow(VaultIntegrityError)
  })

  test("the wrong key fails", () => {
    const blob = encryptVaultBytes(PDF, SECRET, FILE_ID)
    expect(() => decryptVaultBytes(blob, OTHER_SECRET, FILE_ID)).toThrow(VaultIntegrityError)
  })

  test("a blob moved to another file's id fails", () => {
    const blob = encryptVaultBytes(PDF, SECRET, FILE_ID)
    const otherId = "5b2f1c1e-0000-4000-8000-000000000002"
    expect(() => decryptVaultBytes(blob, SECRET, otherId)).toThrow(VaultIntegrityError)
  })

  test("a short secret is refused before anything is encrypted", () => {
    expect(() => encryptVaultBytes(PDF, "short", FILE_ID)).toThrow(VaultKeyError)
    expect(() => encryptVaultBytes(PDF, "", FILE_ID)).toThrow(VaultKeyError)
  })

  test("an empty file round-trips", () => {
    const blob = encryptVaultBytes(new Uint8Array(0), SECRET, FILE_ID)
    expect(decryptVaultBytes(blob, SECRET, FILE_ID).length).toBe(0)
  })
})

describe("file types and size", () => {
  test("detects the allowed types by their first bytes", () => {
    expect(sniffVaultMime(PDF)).toBe("application/pdf")
    expect(sniffVaultMime(PNG)).toBe("image/png")
    expect(sniffVaultMime(JPEG)).toBe("image/jpeg")
    expect(sniffVaultMime(GIF)).toBe("image/gif")
    expect(sniffVaultMime(WEBP)).toBe("image/webp")
  })

  test("rejects everything else, whatever the name says", () => {
    const html = Buffer.from("<!doctype html><script>alert(1)</script>")
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')
    const exe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03])
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14])
    for (const bytes of [html, svg, exe, zip, Buffer.from("GIF88a"), Buffer.from("RIFFxxxxWAVE")]) {
      expect(sniffVaultMime(bytes)).toBeNull()
    }
    expect(checkVaultUpload(html, "passport.pdf")).toEqual({ ok: false, code: "type" })
    expect(checkVaultUpload(exe, "scan.png")).toEqual({ ok: false, code: "type" })
  })

  test("the type comes from the bytes and the name is corrected to match", () => {
    expect(checkVaultUpload(PDF, "scan.png")).toEqual({
      ok: true,
      mime: "application/pdf",
      name: "scan.png.pdf",
    })
    expect(checkVaultUpload(JPEG, "IMG_0001.JPEG")).toEqual({
      ok: true,
      mime: "image/jpeg",
      name: "IMG_0001.jpeg",
    })
  })

  test("empty and oversized files are refused", () => {
    expect(checkVaultUpload(new Uint8Array(0), "a.pdf")).toEqual({ ok: false, code: "empty" })
    const big = new Uint8Array(VAULT_MAX_FILE_BYTES + 1)
    big.set(PDF.subarray(0, 8))
    expect(checkVaultUpload(big, "a.pdf")).toEqual({ ok: false, code: "too_large" })
    const limit = new Uint8Array(VAULT_MAX_FILE_BYTES)
    limit.set(PDF.subarray(0, 8))
    expect(checkVaultUpload(limit, "a.pdf")).toMatchObject({ ok: true })
  })
})

describe("filenames", () => {
  test("strips paths", () => {
    expect(sanitizeVaultFilename("../../etc/passwd", "application/pdf")).toBe("passwd.pdf")
    expect(sanitizeVaultFilename("C:\\Users\\me\\Passport.pdf", "application/pdf")).toBe(
      "Passport.pdf",
    )
    expect(sanitizeVaultFilename("/var/tmp/scan.PDF", "application/pdf")).toBe("scan.pdf")
  })

  test("removes control, quoting and header-breaking characters", () => {
    expect(sanitizeVaultFilename('a"b\r\nSet-Cookie: x=1;.pdf', "application/pdf")).toBe(
      "abSet-Cookie x=1.pdf",
    )
    expect(sanitizeVaultFilename("evil\u202Efdp.exe", "application/pdf")).toBe("evilfdp.exe.pdf")
    expect(sanitizeVaultFilename("a<b>c|d?e*f.png", "image/png")).toBe("abcdef.png")
  })

  test("keeps Vietnamese and Chinese names", () => {
    expect(sanitizeVaultFilename("Hộ chiếu của mẹ.pdf", "application/pdf")).toBe(
      "Hộ chiếu của mẹ.pdf",
    )
    expect(sanitizeVaultFilename("护照 扫描.jpg", "image/jpeg")).toBe("护照 扫描.jpg")
  })

  test("falls back to a neutral name and never keeps a dotfile", () => {
    expect(sanitizeVaultFilename("", "image/png")).toBe("document.png")
    expect(sanitizeVaultFilename("...", "image/png")).toBe("document.png")
    expect(sanitizeVaultFilename(".htaccess", "application/pdf")).toBe("htaccess.pdf")
    expect(sanitizeVaultFilename(".pdf", "application/pdf")).toBe("pdf.pdf")
  })

  test("caps the length and keeps the extension", () => {
    const long = sanitizeVaultFilename(`${"ơ".repeat(400)}.pdf`, "application/pdf")
    expect(Array.from(long).length).toBeLessThanOrEqual(120)
    expect(long.endsWith(".pdf")).toBe(true)
  })

  test("Content-Disposition is one safe header line", () => {
    const header = vaultContentDisposition("Hộ chiếu (mẹ).pdf")
    expect(header.startsWith('attachment; filename="')).toBe(true)
    expect(header).toContain("filename*=UTF-8''H%E1%BB%99%20chi%E1%BA%BFu%20%28m%E1%BA%B9%29.pdf")
    expect(/[\r\n]/.test(header)).toBe(false)
    // The ASCII fallback has no quote, backslash or non-ASCII character.
    const fallback = /filename="([^"]*)"/.exec(header)?.[1] ?? ""
    expect(/^[\x20-\x7e]+$/.test(fallback)).toBe(true)
    expect(vaultContentDisposition('a"b\\c.png', "inline")).toBe(
      "inline; filename=\"abc.png\"; filename*=UTF-8''a%22b%5Cc.png",
    )
    expect(vaultContentDisposition("护照.pdf")).toContain('filename=".pdf"')
  })

  test("storage keys are 32 hex characters and nothing else", () => {
    expect(isVaultStorageKey("0123456789abcdef0123456789abcdef")).toBe(true)
    expect(isVaultStorageKey("../../../etc/passwd")).toBe(false)
    expect(isVaultStorageKey("0123456789ABCDEF0123456789ABCDEF")).toBe(false)
    expect(isVaultStorageKey("0123456789abcdef0123456789abcdef.bin")).toBe(false)
  })

  test("sizes read naturally", () => {
    expect(formatVaultBytes(0)).toBe("0 KB")
    expect(formatVaultBytes(500)).toBe("1 KB")
    expect(formatVaultBytes(320 * 1024)).toBe("320 KB")
    expect(formatVaultBytes(1.44 * 1024 * 1024)).toBe("1.4 MB")
    expect(formatVaultBytes(15 * 1024 * 1024)).toBe("15 MB")
  })
})

describe("storage location", () => {
  test("the default is a data folder under the server's working directory", () => {
    expect(vaultDir({})).toBe(path.resolve(process.cwd(), "data", "vault"))
    expect(vaultDir({ VAULT_DIR: " /srv/private/vault " })).toBe("/srv/private/vault")
  })

  test("a folder the web server hands out is recognised as public", () => {
    const cwd = "/srv/app"
    expect(isPublicVaultDir("/srv/app/public", cwd)).toBe(true)
    expect(isPublicVaultDir("/srv/app/public/vault", cwd)).toBe(true)
    expect(isPublicVaultDir("/srv/app/dist/client/files", cwd)).toBe(true)
    expect(isPublicVaultDir("/srv/app/public/../public/x", cwd)).toBe(true)
    expect(isPublicVaultDir("/srv/app/data/vault", cwd)).toBe(false)
    expect(isPublicVaultDir("/srv/app/public-notes", cwd)).toBe(false)
    expect(isPublicVaultDir("/var/lib/vault", cwd)).toBe(false)
  })

  test("nothing is written when VAULT_DIR is public", async () => {
    const env = { VAULT_DIR: path.join(process.cwd(), "public", "vault-test-never-created") }
    await expect(ensureVaultDir(env)).rejects.toBeInstanceOf(VaultStorageError)
    await expect(
      writeVaultBlob("0123456789abcdef0123456789abcdef", new Uint8Array([1]), env),
    ).rejects.toBeInstanceOf(VaultStorageError)
    expect(existsSync(env.VAULT_DIR)).toBe(false)
  })

  test("a storage key that is not 32 hex characters never becomes a path", async () => {
    await expect(writeVaultBlob("../../escape", new Uint8Array([1]), {})).rejects.toThrow()
    await expect(readVaultBlob("../../../etc/passwd", {})).rejects.toThrow()
  })
})

describe("documents", () => {
  const TODAY = "2026-12-25"

  test("expiry states at the day boundaries", () => {
    expect(vaultExpiryState(null, [30, 7], TODAY)).toBe("none")
    expect(vaultExpiryState("2026-12-24", [30, 7], TODAY)).toBe("expired")
    expect(vaultExpiryState(TODAY, [30, 7], TODAY)).toBe("expiring") // last valid day
    expect(vaultExpiryState("2027-01-24", [30, 7], TODAY)).toBe("expiring") // 30 days
    expect(vaultExpiryState("2027-01-25", [30, 7], TODAY)).toBe("valid") // 31 days
    expect(vaultExpiryState("2027-06-01", [180], TODAY)).toBe("expiring")
    expect(vaultExpiryState("2026-12-26", [], TODAY)).toBe("valid")
    expect(vaultExpiryState(TODAY, [], TODAY)).toBe("expiring")
  })

  test("reminder days are whole, in range, unique and largest first", () => {
    expect(sanitizeReminderDays([7, 30, 7, -1, 1.5, 9999, "14"])).toEqual([30, 7])
    expect(sanitizeReminderDays([])).toEqual([])
    expect(sanitizeReminderDays("30")).toEqual([30, 7])
    expect(sanitizeReminderDays([1, 2, 3, 4, 5, 6, 7, 8])).toHaveLength(6)
  })

  test("dates must be real calendar dates", () => {
    expect(parseVaultDateKey("2028-02-29")).toBe("2028-02-29")
    expect(parseVaultDateKey("2027-02-29")).toBeNull()
    expect(parseVaultDateKey("2027-13-01")).toBeNull()
    expect(parseVaultDateKey("27-01-01")).toBeNull()
    expect(parseVaultDateKey(20270101)).toBeNull()
  })

  test("input is validated and capped", () => {
    expect(sanitizeVaultDocumentInput({ title: "  " })).toEqual({ ok: false, code: "title" })
    expect(sanitizeVaultDocumentInput(null)).toEqual({ ok: false, code: "title" })
    expect(sanitizeVaultDocumentInput({ title: "x", expiryDateKey: "soon" })).toEqual({
      ok: false,
      code: "dates",
    })
    expect(
      sanitizeVaultDocumentInput({
        title: "x",
        issueDateKey: "2027-01-02",
        expiryDateKey: "2027-01-01",
      }),
    ).toEqual({ ok: false, code: "dates" })
    expect(sanitizeVaultDocumentInput({ title: "x", personId: "1 OR 1=1" })).toEqual({
      ok: false,
      code: "person",
    })

    const result = sanitizeVaultDocumentInput({
      title: `  Hộ chiếu\tcủa mẹ ${"x".repeat(400)}`,
      docType: "nonsense",
      holderName: "Nguyễn Thị Hoa",
      issueDateKey: "2020-03-01",
      expiryDateKey: "2030-03-01",
      reminderDays: [180, 30],
      notes: "Line one\nLine two\u0000",
      extra: "ignored",
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.title.startsWith("Hộ chiếu của mẹ")).toBe(true)
    expect(result.value.title.length).toBe(160)
    expect(result.value).toMatchObject({
      docType: "other",
      holderName: "Nguyễn Thị Hoa",
      personId: null,
      issueDateKey: "2020-03-01",
      expiryDateKey: "2030-03-01",
      reminderDays: [180, 30],
      notes: "Line one\nLine two",
    })
    expect("extra" in result.value).toBe(false)
  })

  test("sorts expired first, then soonest, then undated by title", () => {
    const docs = [
      { title: "No date B", expiryDateKey: null, reminderDays: [30] },
      { title: "Valid", expiryDateKey: "2029-01-01", reminderDays: [30] },
      { title: "Expired", expiryDateKey: "2026-01-01", reminderDays: [30] },
      { title: "Expiring", expiryDateKey: "2027-01-05", reminderDays: [30] },
      { title: "No date A", expiryDateKey: null, reminderDays: [30] },
    ]
    expect(sortVaultDocuments(docs, TODAY).map((doc) => doc.title)).toEqual([
      "Expired",
      "Expiring",
      "Valid",
      "No date A",
      "No date B",
    ])
  })
})
