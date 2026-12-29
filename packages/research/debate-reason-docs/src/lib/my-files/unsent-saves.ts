"use client"

/**
 * File text the account doesn't have yet, kept on this device so it outlives
 * the tab.
 *
 * The save queue (`lib/reason-docs/save-queue.ts`) holds edits in memory. When
 * a save fails, or the page goes away before one could be sent, the text is
 * also written here, with the versions it was based on. The next visit shows
 * that text and sends it; a confirmed save removes it.
 *
 * It has its own IndexedDB database, because the My Files copy
 * (`local-cache.ts`) is replaced by the account's rows on every load and wiped
 * when someone else signs in. Each entry names its account, and is only sent
 * for that account.
 *
 * IndexedDB writes are asynchronous, and a tab that is closing often dies before
 * a large one finishes. A text kept on the way out is therefore also written to
 * `localStorage`, which is synchronous, when it fits there.
 *
 * Nothing here throws: without IndexedDB, an unsent edit lives only in its tab.
 *
 * @module lib/my-files/unsent-saves
 */

import type { ReasonDocument } from "../../docs/types"
import { isIndexOnlyDocument, stripIndexOnly } from "./file-index"

/** One file's text that hasn't reached the account. */
export interface UnsentSave {
  /** The document's id. */
  id: number
  /** The account it belongs to. */
  owner: string
  /** The file's name when it was kept, for messages if the file is gone. */
  title: string
  format?: string
  /** The stored form of the text (HTML or `.cmir`). */
  content: string
  /** What the text was based on (`content-version.ts`). */
  baseVersions: string[]
}

export interface UnsentSavesBackend {
  getAll(): Promise<UnsentSave[]>
  put(save: UnsentSave): Promise<void>
  remove(id: number): Promise<void>
}

const DB_NAME = "debate-ai-my-files-unsent"
const STORE = "saves"

let opened: Promise<IDBDatabase> | null = null
let override: UnsentSavesBackend | null = null

/** Swap the storage backend (tests). `null` restores IndexedDB. */
export function configureUnsentSaves(backend: UnsentSavesBackend | null): void {
  override = backend
}

function idb(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: "id" })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => {
      // Let the next call try again rather than failing for the whole visit.
      opened = null
      reject(request.error)
    }
  })
  return opened
}

function transact<T>(mode: IDBTransactionMode, body: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return idb().then(
    (database) =>
      new Promise<T>((resolve, reject) => {
        const tx = database.transaction(STORE, mode)
        const request = body(tx.objectStore(STORE))
        tx.oncomplete = () => resolve(request.result)
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      }),
  )
}

const idbBackend: UnsentSavesBackend = {
  getAll: () => transact("readonly", (store) => store.getAll() as IDBRequest<UnsentSave[]>),
  async put(save) {
    await transact("readwrite", (store) => store.put(save))
  },
  async remove(id) {
    await transact("readwrite", (store) => store.delete(id))
  },
}

function backend(): UnsentSavesBackend | null {
  if (override) return override
  return typeof indexedDB === "undefined" ? null : idbBackend
}

/** `localStorage` key prefix, by document id, of texts kept by a closing page. */
const CLOSING_SAVE_PREFIX = "debate-ai:my-files:unsent:"

/** Writes the synchronous copy, or drops it with `null`. */
function writeClosingSave(id: number, save: UnsentSave | null): void {
  try {
    // First, so a text that doesn't fit never leaves an older one behind.
    localStorage.removeItem(`${CLOSING_SAVE_PREFIX}${id}`)
    if (save) localStorage.setItem(`${CLOSING_SAVE_PREFIX}${id}`, JSON.stringify(save))
  } catch {
    // Too large for the quota, or storage blocked: IndexedDB may still make it.
  }
}

function readClosingSaves(): UnsentSave[] {
  const saves: UnsentSave[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(CLOSING_SAVE_PREFIX)) continue
      try {
        saves.push(JSON.parse(localStorage.getItem(key) ?? "null") as UnsentSave)
      } catch {
        // Not one of ours.
      }
    }
  } catch {
    // Storage blocked.
  }
  return saves.filter(isUnsentSave)
}

function isUnsentSave(value: unknown): value is UnsentSave {
  const save = value as Partial<UnsentSave> | null
  return (
    typeof save?.id === "number" &&
    typeof save.owner === "string" &&
    typeof save.content === "string" &&
    Array.isArray(save.baseVersions)
  )
}

/** `owner`'s unsent texts, by document id. `null` (the session is still loading)
 *  reads every account's: check each one's `owner` before sending it. */
export async function getUnsentSaves(owner: string | null): Promise<Map<number, UnsentSave>> {
  const closing = readClosingSaves()
  let saves: UnsentSave[] = []
  try {
    saves = ((await backend()?.getAll()) ?? []).filter(isUnsentSave)
  } catch {
    // Only what a closing page kept, then.
  }
  // A closing page's copy comes last: any later write drops it, so it is never
  // the older of the two.
  const mine = [...saves, ...closing].filter((save) => owner === null || save.owner === owner)
  return new Map(mine.map((save) => [save.id, save]))
}

/** Keep `save`, replacing what was kept for the same file. `closing` says the
 *  page may be about to go away. */
export async function putUnsentSave(save: UnsentSave, closing = false): Promise<void> {
  writeClosingSave(save.id, closing ? save : null)
  try {
    await backend()?.put(save)
  } catch {
    // Quota exceeded or IndexedDB gone: the tab still holds the edit.
  }
}

/** Forget a file's unsent text: the account has it, or the file was deleted. */
export async function removeUnsentSave(id: number): Promise<void> {
  writeClosingSave(id, null)
  try {
    await backend()?.remove(id)
  } catch {
    // Sent again on the next visit, which the server takes as no change.
  }
}

/** `rows` with each file's unsent text in place of the account's older one. */
export function withUnsentSaves<T extends ReasonDocument>(
  rows: readonly T[],
  unsent: ReadonlyMap<number, UnsentSave>,
): ReasonDocument[] {
  return rows.map((row) => {
    const save = row.isFolder ? undefined : unsent.get(row.id)
    if (!save || (row.content === save.content && !isIndexOnlyDocument(row))) return row
    return { ...stripIndexOnly(row), content: save.content, ...(save.format ? { format: save.format } : {}) }
  })
}
