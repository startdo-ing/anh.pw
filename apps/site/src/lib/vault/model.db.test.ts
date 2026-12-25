import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { randomBytes } from "node:crypto"
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { db } from "@anh-pw/db"
import { vaultDocuments, vaultFiles } from "@anh-pw/db/schema"
import { eq, like } from "drizzle-orm"
import { createPerson, deletePerson } from "../models/relationships"
import { VaultIntegrityError, VaultKeyError } from "./crypto"
import type { VaultDocumentInput } from "./documents"
import { VAULT_MAX_FILE_BYTES, VAULT_MAX_FILES_PER_DOCUMENT } from "./files"
import {
  addVaultFile,
  createVaultDocument,
  deleteVaultDocument,
  deleteVaultFile,
  getVaultDocument,
  getVaultStatus,
  listVaultDocuments,
  listVaultExpiries,
  listVaultRemindersDue,
  readVaultFile,
  updateVaultDocument,
  vaultFileOnDisk,
} from "./model"

const RUN = `vaulttest${Date.now()}`
const SECRET = `unit-test-vault-key-${"k".repeat(32)}`
const PDF = Buffer.concat([Buffer.from("%PDF-1.7\nPassport number C1234567\n"), randomBytes(4096)])
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  randomBytes(512),
])

let directory = ""
const previous = { key: process.env.VAULT_KEY, dir: process.env.VAULT_DIR }
const personIds: string[] = []

function input(title: string, patch: Partial<VaultDocumentInput> = {}): VaultDocumentInput {
  return {
    title: `${title} ${RUN}`,
    docType: "passport",
    holderName: "",
    personId: null,
    issueDateKey: null,
    expiryDateKey: null,
    reminderDays: [30, 7],
    notes: "",
    ...patch,
  }
}

async function make(title: string, patch: Partial<VaultDocumentInput> = {}) {
  const document = await createVaultDocument(input(title, patch))
  if (!document) throw new Error("createVaultDocument returned null")
  return document
}

/** Every encrypted blob in the test directory. */
async function blobsOnDisk(): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true, recursive: true })
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".bin"))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort()
}

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "anhpw-vault-test-"))
  process.env.VAULT_KEY = SECRET
  process.env.VAULT_DIR = directory
})

afterAll(async () => {
  await db.delete(vaultDocuments).where(like(vaultDocuments.title, `%${RUN}%`))
  for (const id of personIds) await deletePerson(id)
  await rm(directory, { recursive: true, force: true })
  if (previous.key === undefined) delete process.env.VAULT_KEY
  else process.env.VAULT_KEY = previous.key
  if (previous.dir === undefined) delete process.env.VAULT_DIR
  else process.env.VAULT_DIR = previous.dir
})

describe("vault documents", () => {
  test("create, read, update, list", async () => {
    const person = await createPerson({ name: `Mẹ ${RUN}` })
    personIds.push(person.id)
    const document = await make("Hộ chiếu", {
      holderName: "Nguyễn Thị Hoa",
      personId: person.id,
      issueDateKey: "2020-03-01",
      expiryDateKey: "2030-03-01",
      reminderDays: [180, 30],
      notes: "Bản gốc ở ngăn kéo.",
    })
    expect(document).toMatchObject({
      docType: "passport",
      holderName: "Nguyễn Thị Hoa",
      personId: person.id,
      personName: `Mẹ ${RUN}`,
      issueDateKey: "2020-03-01",
      expiryDateKey: "2030-03-01",
      reminderDays: [180, 30],
      files: [],
    })

    const updated = await updateVaultDocument(
      document.id,
      input("Hộ chiếu", { docType: "id", expiryDateKey: "2031-01-01", reminderDays: [] }),
    )
    expect(updated).toMatchObject({
      ok: true,
      document: { docType: "id", expiryDateKey: "2031-01-01", personId: null, reminderDays: [] },
    })
    expect((await listVaultDocuments()).some((item) => item.id === document.id)).toBe(true)
    expect(await getVaultDocument("nope")).toBeNull()
    expect(await updateVaultDocument(crypto.randomUUID(), input("x"))).toEqual({
      ok: false,
      code: "not_found",
    })
  })

  test("a link to a person that does not exist is refused", async () => {
    expect(await createVaultDocument(input("Ghost", { personId: crypto.randomUUID() }))).toBeNull()
    const document = await make("Real")
    expect(
      await updateVaultDocument(document.id, input("Real", { personId: crypto.randomUUID() })),
    ).toEqual({ ok: false, code: "person" })
  })

  test("deleting the linked person keeps the document", async () => {
    const person = await createPerson({ name: `Bố ${RUN}` })
    const document = await make("Bảo hiểm", { personId: person.id })
    await deletePerson(person.id)
    expect(await getVaultDocument(document.id)).toMatchObject({ personId: null, personName: null })
  })
})

describe("vault files", () => {
  test("a file comes back identical and is not readable on disk", async () => {
    const document = await make("Passport scan")
    const before = await blobsOnDisk()
    const added = await addVaultFile(document.id, { bytes: PDF, name: "../Hộ chiếu.pdf" })
    expect(added).toMatchObject({
      ok: true,
      file: { name: "Hộ chiếu.pdf", mime: "application/pdf", sizeBytes: PDF.length },
    })
    if (!added.ok) return

    const read = await readVaultFile(added.file.id)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.file.bytes.equals(PDF)).toBe(true)
    expect(read.file).toMatchObject({ name: "Hộ chiếu.pdf", mime: "application/pdf" })

    const created = (await blobsOnDisk()).filter((file) => !before.includes(file))
    expect(created).toHaveLength(1)
    const stored = await readFile(created[0])
    expect(stored.equals(PDF)).toBe(false)
    expect(stored.includes(Buffer.from("%PDF"))).toBe(false)
    expect(stored.includes(Buffer.from("Passport number"))).toBe(false)
    // Nothing about the document shows in the path either.
    expect(/^[a-f0-9]{32}\.bin$/.test(path.basename(created[0]))).toBe(true)
    expect(created[0]).not.toContain("chiếu")

    expect(await getVaultDocument(document.id)).toMatchObject({
      files: [{ id: added.file.id, name: "Hộ chiếu.pdf" }],
    })
  })

  test("a file changed on disk is refused, not served", async () => {
    const document = await make("Tampered")
    const before = await blobsOnDisk()
    const added = await addVaultFile(document.id, { bytes: PNG, name: "card.png" })
    if (!added.ok) throw new Error("upload failed")
    const [blobPath] = (await blobsOnDisk()).filter((file) => !before.includes(file))
    const stored = await readFile(blobPath)
    stored[stored.length - 40] ^= 0x01
    await writeFile(blobPath, stored)
    await expect(readVaultFile(added.file.id)).rejects.toBeInstanceOf(VaultIntegrityError)
  })

  test("the wrong key cannot open a stored file", async () => {
    const document = await make("Other key")
    const added = await addVaultFile(document.id, { bytes: PNG, name: "card.png" })
    if (!added.ok) throw new Error("upload failed")
    process.env.VAULT_KEY = `another-key-${"z".repeat(32)}`
    try {
      await expect(readVaultFile(added.file.id)).rejects.toBeInstanceOf(VaultIntegrityError)
    } finally {
      process.env.VAULT_KEY = SECRET
    }
    expect(await readVaultFile(added.file.id)).toMatchObject({ ok: true })
  })

  test("without a key nothing is stored or opened", async () => {
    const document = await make("No key")
    const before = await blobsOnDisk()
    delete process.env.VAULT_KEY
    try {
      await expect(addVaultFile(document.id, { bytes: PDF, name: "a.pdf" })).rejects.toBeInstanceOf(
        VaultKeyError,
      )
      await expect(readVaultFile(crypto.randomUUID())).rejects.toBeInstanceOf(VaultKeyError)
      process.env.VAULT_KEY = "short"
      await expect(addVaultFile(document.id, { bytes: PDF, name: "a.pdf" })).rejects.toBeInstanceOf(
        VaultKeyError,
      )
      expect((await getVaultStatus()).keyState).toBe("weak")
    } finally {
      process.env.VAULT_KEY = SECRET
    }
    expect(await blobsOnDisk()).toEqual(before)
    expect((await getVaultDocument(document.id))?.files).toEqual([])
  })

  test("type, size and count limits", async () => {
    const document = await make("Limits")
    const html = Buffer.from("<!doctype html><script>alert(1)</script>")
    expect(await addVaultFile(document.id, { bytes: html, name: "scan.pdf" })).toEqual({
      ok: false,
      code: "type",
    })
    expect(await addVaultFile(document.id, { bytes: new Uint8Array(0), name: "a.pdf" })).toEqual({
      ok: false,
      code: "empty",
    })
    const big = new Uint8Array(VAULT_MAX_FILE_BYTES + 1)
    big.set(PDF.subarray(0, 8))
    expect(await addVaultFile(document.id, { bytes: big, name: "big.pdf" })).toEqual({
      ok: false,
      code: "too_large",
    })
    expect(await addVaultFile(crypto.randomUUID(), { bytes: PNG, name: "a.png" })).toEqual({
      ok: false,
      code: "not_found",
    })
    for (let index = 0; index < VAULT_MAX_FILES_PER_DOCUMENT; index += 1) {
      expect(
        await addVaultFile(document.id, { bytes: PNG, name: `page-${index}.png` }),
      ).toMatchObject({ ok: true })
    }
    expect(await addVaultFile(document.id, { bytes: PNG, name: "one-too-many.png" })).toEqual({
      ok: false,
      code: "too_many",
    })
  })

  test("removing one file removes its blob and leaves the others", async () => {
    const document = await make("Two files")
    const first = await addVaultFile(document.id, { bytes: PDF, name: "front.pdf" })
    const second = await addVaultFile(document.id, { bytes: PNG, name: "back.png" })
    if (!first.ok || !second.ok) throw new Error("upload failed")
    expect(await vaultFileOnDisk(first.file.id)).toBe(true)
    const count = (await blobsOnDisk()).length

    expect(await deleteVaultFile(first.file.id)).toBe(true)
    expect(await blobsOnDisk()).toHaveLength(count - 1)
    expect(await readVaultFile(first.file.id)).toEqual({ ok: false, code: "not_found" })
    expect(await readVaultFile(second.file.id)).toMatchObject({ ok: true })
    expect(await deleteVaultFile(first.file.id)).toBe(false)
  })

  test("deleting a document removes its rows and its files on disk", async () => {
    const keep = await make("Keep")
    const kept = await addVaultFile(keep.id, { bytes: PNG, name: "keep.png" })
    const document = await make("Delete me")
    const before = await blobsOnDisk()
    const a = await addVaultFile(document.id, { bytes: PDF, name: "a.pdf" })
    const b = await addVaultFile(document.id, { bytes: PNG, name: "b.png" })
    if (!a.ok || !b.ok || !kept.ok) throw new Error("upload failed")
    expect(await blobsOnDisk()).toHaveLength(before.length + 2)

    expect(await deleteVaultDocument(document.id)).toEqual({ deleted: true, filesRemoved: 2 })
    expect(await blobsOnDisk()).toEqual(before)
    expect(await getVaultDocument(document.id)).toBeNull()
    expect(
      await db.select().from(vaultFiles).where(eq(vaultFiles.documentId, document.id)),
    ).toEqual([])
    expect(await readVaultFile(a.file.id)).toEqual({ ok: false, code: "not_found" })
    // The other document's file is untouched.
    expect(await readVaultFile(kept.file.id)).toMatchObject({ ok: true })
    expect(await deleteVaultDocument(document.id)).toEqual({ deleted: false, filesRemoved: 0 })
  })

  test("a file whose blob is gone reports it, without an error", async () => {
    const document = await make("Lost blob")
    const before = await blobsOnDisk()
    const added = await addVaultFile(document.id, { bytes: PNG, name: "lost.png" })
    if (!added.ok) throw new Error("upload failed")
    const [blobPath] = (await blobsOnDisk()).filter((file) => !before.includes(file))
    await rm(blobPath)
    expect(await readVaultFile(added.file.id)).toEqual({ ok: false, code: "missing" })
    expect(await vaultFileOnDisk(added.file.id)).toBe(false)
  })

  test("status counts documents and files, and names the directory", async () => {
    const status = await getVaultStatus()
    expect(status.keyState).toBe("ok")
    expect(status.directory).toBe(directory)
    expect(status.documentCount).toBeGreaterThan(0)
    expect(status.fileCount).toBeGreaterThan(0)
    expect(status.totalBytes).toBeGreaterThan(0)
    expect(status.filesOnDisk).toBeGreaterThan(0)
    expect(JSON.stringify(status)).not.toContain(SECRET)
  })
})

describe("vault expiries", () => {
  test("lists documents that expire inside the range, soonest first", async () => {
    const soon = await make("Expires soon", { expiryDateKey: "2031-05-10" })
    const later = await make("Expires later", { expiryDateKey: "2031-05-20" })
    await make("Outside", { expiryDateKey: "2031-06-01" })
    await make("No expiry")

    const found = (await listVaultExpiries("2031-05-10", "2031-05-20")).filter((item) =>
      item.title.includes(RUN),
    )
    expect(found.map((item) => item.documentId)).toEqual([soon.id, later.id])
    expect(found[0]).toMatchObject({
      docType: "passport",
      expiryDateKey: "2031-05-10",
      reminderDays: [30, 7],
      url: `/notes?view=money&m_tab=documents&m_doc=${soon.id}`,
    })
    expect(
      (await listVaultExpiries("2031-05-11", "2031-05-19")).filter((item) =>
        item.title.includes(RUN),
      ),
    ).toEqual([])
  })

  test("reminders are due on their lead days and on the expiry day", async () => {
    const document = await make("Reminder", { expiryDateKey: "2032-03-31", reminderDays: [30, 7] })
    const dueOn = async (todayKey: string) =>
      (await listVaultRemindersDue(todayKey)).find((item) => item.documentId === document.id)
    expect(await dueOn("2032-03-01")).toMatchObject({ daysLeft: 30 })
    expect(await dueOn("2032-03-24")).toMatchObject({ daysLeft: 7 })
    expect(await dueOn("2032-03-31")).toMatchObject({ daysLeft: 0 })
    expect(await dueOn("2032-03-02")).toBeUndefined()
    expect(await dueOn("2032-04-01")).toBeUndefined()
  })
})
