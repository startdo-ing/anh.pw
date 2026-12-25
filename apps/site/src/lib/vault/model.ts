/**
 * The document vault in the database and on disk. Server only.
 *
 * A document is a row; each of its files is a row plus one encrypted blob
 * under `VAULT_DIR`. Order of operations keeps the two in step:
 * - add: write the blob, then insert the row (a failed insert removes the blob);
 * - delete: delete the rows, then remove the blobs (a blob that survives a
 *   crash is unreadable without its row's id and is never served).
 */
import { randomBytes, randomUUID } from "node:crypto"
import { db } from "@anh-pw/db"
import { people, vaultDocuments, vaultFiles } from "@anh-pw/db/schema"
import { and, asc, count, eq, gte, inArray, isNotNull, lte, sum } from "drizzle-orm"
import { daysBetweenKeys } from "../money/spend"
import {
  decryptVaultBytes,
  encryptVaultBytes,
  requireVaultSecret,
  type VaultKeyState,
  vaultKeyState,
} from "./crypto"
import {
  isVaultDocType,
  isVaultUuid,
  sanitizeReminderDays,
  type VaultDocType,
  type VaultDocumentDto,
  type VaultDocumentInput,
  type VaultFileDto,
} from "./documents"
import {
  checkVaultUpload,
  isVaultMime,
  VAULT_MAX_FILES_PER_DOCUMENT,
  type VaultMime,
  type VaultUploadRejection,
} from "./files"
import {
  deleteVaultBlob,
  readVaultBlob,
  vaultBlobExists,
  vaultDir,
  vaultDiskUsage,
  writeVaultBlob,
} from "./storage"

type DocumentRow = typeof vaultDocuments.$inferSelect
type FileRow = typeof vaultFiles.$inferSelect

export interface VaultExpiry {
  documentId: string
  title: string
  docType: VaultDocType
  holderName: string
  expiryDateKey: string
  reminderDays: number[]
  /** Same-origin address that opens the document in the Money view. */
  url: string
}

export interface VaultReminder extends VaultExpiry {
  /** Days until expiry on the day asked about; negative once expired. */
  daysLeft: number
}

export interface VaultStatus {
  keyState: VaultKeyState
  /** Absolute path of the private directory. */
  directory: string
  documentCount: number
  fileCount: number
  /** Total size of the original files, before encryption. */
  totalBytes: number
  /** Encrypted files found on disk; differs from `fileCount` only if the two drifted apart. */
  filesOnDisk: number
}

export type VaultFileAddResult =
  | { ok: true; file: VaultFileDto }
  | { ok: false; code: VaultUploadRejection | "not_found" | "too_many" }

export interface VaultFileContent {
  id: string
  name: string
  mime: VaultMime
  bytes: Buffer
}

export type VaultFileReadResult =
  | { ok: true; file: VaultFileContent }
  | { ok: false; code: "not_found" | "missing" }

function toFileDto(row: FileRow): VaultFileDto {
  return {
    id: row.id,
    name: row.originalName,
    mime: row.mime,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt.toISOString(),
  }
}

export function vaultDocumentUrl(id: string): string {
  return `/notes?view=money&m_tab=documents&m_doc=${id}`
}

async function hydrate(rows: readonly DocumentRow[]): Promise<VaultDocumentDto[]> {
  if (rows.length === 0) return []
  const ids = rows.map((row) => row.id)
  const personIds = [
    ...new Set(rows.map((row) => row.personId).filter((id): id is string => Boolean(id))),
  ]
  const [fileRows, personRows] = await Promise.all([
    db
      .select()
      .from(vaultFiles)
      .where(inArray(vaultFiles.documentId, ids))
      .orderBy(asc(vaultFiles.createdAt), asc(vaultFiles.id)),
    personIds.length > 0
      ? db
          .select({ id: people.id, name: people.name })
          .from(people)
          .where(inArray(people.id, personIds))
      : Promise.resolve([]),
  ])
  const filesByDocument = new Map<string, VaultFileDto[]>()
  for (const file of fileRows) {
    const list = filesByDocument.get(file.documentId) ?? []
    list.push(toFileDto(file))
    filesByDocument.set(file.documentId, list)
  }
  const personNames = new Map(personRows.map((person) => [person.id, person.name]))
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    docType: isVaultDocType(row.docType) ? row.docType : "other",
    holderName: row.holderName,
    personId: row.personId,
    personName: row.personId ? (personNames.get(row.personId) ?? null) : null,
    issueDateKey: row.issueDateStr,
    expiryDateKey: row.expiryDateStr,
    reminderDays: sanitizeReminderDays(row.reminderDays),
    notes: row.notes,
    files: filesByDocument.get(row.id) ?? [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }))
}

export async function listVaultDocuments(): Promise<VaultDocumentDto[]> {
  const rows = await db
    .select()
    .from(vaultDocuments)
    .orderBy(asc(vaultDocuments.title), asc(vaultDocuments.id))
  return hydrate(rows)
}

export async function getVaultDocument(id: string): Promise<VaultDocumentDto | null> {
  if (!isVaultUuid(id)) return null
  const [row] = await db.select().from(vaultDocuments).where(eq(vaultDocuments.id, id)).limit(1)
  if (!row) return null
  const [document] = await hydrate([row])
  return document ?? null
}

async function personExists(id: string): Promise<boolean> {
  const [row] = await db.select({ id: people.id }).from(people).where(eq(people.id, id)).limit(1)
  return Boolean(row)
}

function toColumns(input: VaultDocumentInput) {
  return {
    title: input.title,
    docType: input.docType,
    holderName: input.holderName,
    personId: input.personId,
    issueDateStr: input.issueDateKey,
    expiryDateStr: input.expiryDateKey,
    reminderDays: input.reminderDays,
    notes: input.notes,
  }
}

/** Returns `null` when `personId` does not name a person. */
export async function createVaultDocument(
  input: VaultDocumentInput,
): Promise<VaultDocumentDto | null> {
  if (input.personId && !(await personExists(input.personId))) return null
  const [row] = await db.insert(vaultDocuments).values(toColumns(input)).returning()
  const [document] = await hydrate([row])
  return document
}

export type VaultUpdateResult =
  | { ok: true; document: VaultDocumentDto }
  | { ok: false; code: "not_found" | "person" }

export async function updateVaultDocument(
  id: string,
  input: VaultDocumentInput,
): Promise<VaultUpdateResult> {
  if (!isVaultUuid(id)) return { ok: false, code: "not_found" }
  if (input.personId && !(await personExists(input.personId))) return { ok: false, code: "person" }
  const [row] = await db
    .update(vaultDocuments)
    .set({ ...toColumns(input), updatedAt: new Date() })
    .where(eq(vaultDocuments.id, id))
    .returning()
  if (!row) return { ok: false, code: "not_found" }
  const [document] = await hydrate([row])
  return { ok: true, document }
}

async function removeBlobs(storageKeys: readonly string[]): Promise<number> {
  let removed = 0
  for (const key of storageKeys) {
    try {
      await deleteVaultBlob(key)
      removed += 1
    } catch (error) {
      console.error("[Vault] could not remove a stored file:", (error as Error).message)
    }
  }
  return removed
}

/** Deletes a document, its file rows and every one of its files on disk. */
export async function deleteVaultDocument(
  id: string,
): Promise<{ deleted: boolean; filesRemoved: number }> {
  if (!isVaultUuid(id)) return { deleted: false, filesRemoved: 0 }
  const storageKeys = await db.transaction(async (tx) => {
    const files = await tx
      .select({ storageKey: vaultFiles.storageKey })
      .from(vaultFiles)
      .where(eq(vaultFiles.documentId, id))
    const removed = await tx
      .delete(vaultDocuments)
      .where(eq(vaultDocuments.id, id))
      .returning({ id: vaultDocuments.id })
    return removed.length > 0 ? files.map((file) => file.storageKey) : null
  })
  if (storageKeys === null) return { deleted: false, filesRemoved: 0 }
  return { deleted: true, filesRemoved: await removeBlobs(storageKeys) }
}

/**
 * Checks, encrypts and stores one file of a document. Throws `VaultKeyError`
 * when `VAULT_KEY` is missing or too short: nothing is stored unencrypted.
 */
export async function addVaultFile(
  documentId: string,
  upload: { bytes: Uint8Array; name: string },
): Promise<VaultFileAddResult> {
  const secret = requireVaultSecret()
  if (!isVaultUuid(documentId)) return { ok: false, code: "not_found" }
  const checked = checkVaultUpload(upload.bytes, upload.name)
  if (!checked.ok) return checked

  const [document] = await db
    .select({ id: vaultDocuments.id })
    .from(vaultDocuments)
    .where(eq(vaultDocuments.id, documentId))
    .limit(1)
  if (!document) return { ok: false, code: "not_found" }
  const [{ total }] = await db
    .select({ total: count() })
    .from(vaultFiles)
    .where(eq(vaultFiles.documentId, documentId))
  if (total >= VAULT_MAX_FILES_PER_DOCUMENT) return { ok: false, code: "too_many" }

  const id = randomUUID()
  const storageKey = randomBytes(16).toString("hex")
  await writeVaultBlob(storageKey, encryptVaultBytes(upload.bytes, secret, id))
  try {
    const [row] = await db
      .insert(vaultFiles)
      .values({
        id,
        documentId,
        originalName: checked.name,
        mime: checked.mime,
        sizeBytes: upload.bytes.length,
        storageKey,
      })
      .returning()
    await db
      .update(vaultDocuments)
      .set({ updatedAt: new Date() })
      .where(eq(vaultDocuments.id, documentId))
    return { ok: true, file: toFileDto(row) }
  } catch (error) {
    await removeBlobs([storageKey])
    throw error
  }
}

/**
 * Reads and decrypts one file. Throws `VaultKeyError` without a usable key and
 * `VaultIntegrityError` when the stored bytes fail verification.
 */
export async function readVaultFile(fileId: string): Promise<VaultFileReadResult> {
  const secret = requireVaultSecret()
  if (!isVaultUuid(fileId)) return { ok: false, code: "not_found" }
  const [row] = await db.select().from(vaultFiles).where(eq(vaultFiles.id, fileId)).limit(1)
  if (!row || !isVaultMime(row.mime)) return { ok: false, code: "not_found" }
  const blob = await readVaultBlob(row.storageKey)
  if (!blob) return { ok: false, code: "missing" }
  const bytes = decryptVaultBytes(blob, secret, row.id)
  return { ok: true, file: { id: row.id, name: row.originalName, mime: row.mime, bytes } }
}

/** Removes one file: its row, then its blob. */
export async function deleteVaultFile(fileId: string): Promise<boolean> {
  if (!isVaultUuid(fileId)) return false
  const [row] = await db
    .delete(vaultFiles)
    .where(eq(vaultFiles.id, fileId))
    .returning({ storageKey: vaultFiles.storageKey, documentId: vaultFiles.documentId })
  if (!row) return false
  await removeBlobs([row.storageKey])
  await db
    .update(vaultDocuments)
    .set({ updatedAt: new Date() })
    .where(eq(vaultDocuments.id, row.documentId))
  return true
}

/** True when the file's blob is on disk (it is not decrypted). */
export async function vaultFileOnDisk(fileId: string): Promise<boolean> {
  if (!isVaultUuid(fileId)) return false
  const [row] = await db
    .select({ storageKey: vaultFiles.storageKey })
    .from(vaultFiles)
    .where(eq(vaultFiles.id, fileId))
    .limit(1)
  return row ? vaultBlobExists(row.storageKey) : false
}

function toExpiry(row: DocumentRow & { expiryDateStr: string }): VaultExpiry {
  return {
    documentId: row.id,
    title: row.title,
    docType: isVaultDocType(row.docType) ? row.docType : "other",
    holderName: row.holderName,
    expiryDateKey: row.expiryDateStr,
    reminderDays: sanitizeReminderDays(row.reminderDays),
    url: vaultDocumentUrl(row.id),
  }
}

/**
 * Documents whose expiry date falls inside [fromKey, toKey] (both inclusive,
 * `YYYY-MM-DD` in the notes timezone), soonest first. For the brief and nudges.
 */
export async function listVaultExpiries(fromKey: string, toKey: string): Promise<VaultExpiry[]> {
  const rows = await db
    .select()
    .from(vaultDocuments)
    .where(
      and(
        isNotNull(vaultDocuments.expiryDateStr),
        gte(vaultDocuments.expiryDateStr, fromKey),
        lte(vaultDocuments.expiryDateStr, toKey),
      ),
    )
    .orderBy(asc(vaultDocuments.expiryDateStr), asc(vaultDocuments.title))
  return rows
    .filter((row): row is DocumentRow & { expiryDateStr: string } => row.expiryDateStr !== null)
    .map(toExpiry)
}

/**
 * Documents with a reminder that falls exactly on `todayKey`: one of their
 * lead times is today's distance to expiry, or they expire today.
 */
export async function listVaultRemindersDue(todayKey: string): Promise<VaultReminder[]> {
  const rows = await db
    .select()
    .from(vaultDocuments)
    .where(
      and(isNotNull(vaultDocuments.expiryDateStr), gte(vaultDocuments.expiryDateStr, todayKey)),
    )
    .orderBy(asc(vaultDocuments.expiryDateStr), asc(vaultDocuments.title))
  const due: VaultReminder[] = []
  for (const row of rows) {
    if (row.expiryDateStr === null) continue
    const expiry = toExpiry({ ...row, expiryDateStr: row.expiryDateStr })
    const daysLeft = daysBetweenKeys(todayKey, expiry.expiryDateKey)
    if (daysLeft === 0 || expiry.reminderDays.includes(daysLeft)) due.push({ ...expiry, daysLeft })
  }
  return due
}

/** What the settings page shows: whether the key is usable, where files live, how much is stored. */
export async function getVaultStatus(): Promise<VaultStatus> {
  const [[documents], [files], disk] = await Promise.all([
    db.select({ total: count() }).from(vaultDocuments),
    db.select({ total: count(), bytes: sum(vaultFiles.sizeBytes) }).from(vaultFiles),
    vaultDiskUsage(),
  ])
  return {
    keyState: vaultKeyState(),
    directory: vaultDir(),
    documentCount: documents.total,
    fileCount: files.total,
    totalBytes: Number(files.bytes ?? 0),
    filesOnDisk: disk.files,
  }
}
