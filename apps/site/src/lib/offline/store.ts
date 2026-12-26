/**
 * What the device stores: one snapshot and the queue of unsent writes, in
 * IndexedDB. Used by the page and by the service worker.
 *
 * Every purge gives the store a new epoch. Work that started before it (a
 * snapshot still downloading, a queue still being sent) carries the old epoch
 * and is refused, so signed-out data cannot come back through a slow request.
 */
import type { NewOutboxItem, OfflineSnapshot, OutboxItem } from "./types"

export const OFFLINE_DB_NAME = "anh-notes-offline"
const DB_VERSION = 1
const SNAPSHOT_KEY = "current"

export interface OfflineStore {
  epoch(): Promise<string>
  readSnapshot(): Promise<OfflineSnapshot | null>
  /** False when a purge happened since `epoch` was read. */
  writeSnapshot(snapshot: OfflineSnapshot, epoch: string): Promise<boolean>
  dropSnapshot(): Promise<void>
  /** In the order the writes were made. */
  listOutbox(): Promise<OutboxItem[]>
  addOutbox(item: NewOutboxItem, epoch: string): Promise<OutboxItem | null>
  /** Does nothing when the item is gone. */
  updateOutbox(item: OutboxItem): Promise<void>
  removeOutbox(id: string): Promise<void>
  /** Deletes the snapshot and the queue; remembers only how many writes were dropped. */
  purge(): Promise<number>
  /** The number of writes dropped by the last purge, once. */
  takeDropped(): Promise<number>
}

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    tx.onerror = () => reject(tx.error)
  })
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OFFLINE_DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      for (const name of [...db.objectStoreNames]) db.deleteObjectStore(name)
      db.createObjectStore("meta")
      db.createObjectStore("snapshot")
      db.createObjectStore("outbox", { keyPath: "seq", autoIncrement: true })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error("The offline store is in use by an older page."))
  })
}

export function createIndexedDbStore(): OfflineStore {
  let opened: Promise<IDBDatabase> | null = null

  function database(): Promise<IDBDatabase> {
    if (!opened) {
      const attempt = openDatabase().then((db) => {
        const forget = () => {
          if (opened === attempt) opened = null
        }
        db.onversionchange = () => {
          db.close()
          forget()
        }
        db.onclose = forget
        return db
      })
      opened = attempt
      attempt.catch(() => {
        if (opened === attempt) opened = null
      })
    }
    return opened
  }

  async function currentEpoch(tx: IDBTransaction): Promise<string> {
    return ((await promisify(tx.objectStore("meta").get("epoch"))) as string | undefined) ?? "0"
  }

  async function findSeq(outbox: IDBObjectStore, id: string): Promise<number | null> {
    const items = (await promisify(outbox.getAll())) as OutboxItem[]
    return items.find((item) => item.id === id)?.seq ?? null
  }

  return {
    async epoch() {
      return currentEpoch((await database()).transaction("meta"))
    },
    async readSnapshot() {
      const tx = (await database()).transaction("snapshot")
      return (
        ((await promisify(tx.objectStore("snapshot").get(SNAPSHOT_KEY))) as
          | OfflineSnapshot
          | undefined) ?? null
      )
    },
    async writeSnapshot(snapshot, epoch) {
      const tx = (await database()).transaction(["meta", "snapshot"], "readwrite")
      const done = finished(tx)
      const allowed = (await currentEpoch(tx)) === epoch
      if (allowed) tx.objectStore("snapshot").put(snapshot, SNAPSHOT_KEY)
      await done
      return allowed
    },
    async dropSnapshot() {
      const tx = (await database()).transaction("snapshot", "readwrite")
      tx.objectStore("snapshot").clear()
      await finished(tx)
    },
    async listOutbox() {
      const tx = (await database()).transaction("outbox")
      return (await promisify(tx.objectStore("outbox").getAll())) as OutboxItem[]
    },
    async addOutbox(item, epoch) {
      const tx = (await database()).transaction(["meta", "outbox"], "readwrite")
      const done = finished(tx)
      let stored: OutboxItem | null = null
      if ((await currentEpoch(tx)) === epoch) {
        const seq = (await promisify(tx.objectStore("outbox").add(item))) as number
        stored = { ...item, seq }
      }
      await done
      return stored
    },
    async updateOutbox(item) {
      const tx = (await database()).transaction("outbox", "readwrite")
      const done = finished(tx)
      const outbox = tx.objectStore("outbox")
      if ((await findSeq(outbox, item.id)) !== null) outbox.put(item)
      await done
    },
    async removeOutbox(id) {
      const tx = (await database()).transaction("outbox", "readwrite")
      const done = finished(tx)
      const outbox = tx.objectStore("outbox")
      const seq = await findSeq(outbox, id)
      if (seq !== null) outbox.delete(seq)
      await done
    },
    async purge() {
      const tx = (await database()).transaction(["meta", "snapshot", "outbox"], "readwrite")
      const done = finished(tx)
      const meta = tx.objectStore("meta")
      const outbox = tx.objectStore("outbox")
      const dropped = await promisify(outbox.count())
      const earlier = ((await promisify(meta.get("dropped"))) as number | undefined) ?? 0
      meta.put(crypto.randomUUID(), "epoch")
      meta.put(earlier + dropped, "dropped")
      tx.objectStore("snapshot").clear()
      outbox.clear()
      await done
      return dropped
    },
    async takeDropped() {
      const tx = (await database()).transaction("meta", "readwrite")
      const done = finished(tx)
      const meta = tx.objectStore("meta")
      const dropped = ((await promisify(meta.get("dropped"))) as number | undefined) ?? 0
      meta.delete("dropped")
      await done
      return dropped
    },
  }
}
