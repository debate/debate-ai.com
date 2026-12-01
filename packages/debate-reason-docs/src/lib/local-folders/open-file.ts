/**
 * @fileoverview What clicking a file in a local folder does.
 *
 * A file the editor can import (`.docx`, `.cmir`, `.html`, `.md`, `.txt` — the
 * same list as the Upload button) is read from disk and imported through the
 * ordinary upload path, so it opens in Debate Editor with its cards intact like
 * any dropped file. The editor works on its own stored copy, never on the file
 * on disk, so editing never changes the original. To keep a second click from
 * piling up a second copy, the document an unchanged file was imported as is
 * remembered (per device) and reopened instead. Any other file opens in the
 * operating system's default app.
 *
 * @module lib/local-folders/open-file
 */

import { fileExtension, IMPORTABLE_EXTENSIONS } from "../debate-editor/import-files"
import type { LocalEntry } from "./bridge"
import { dirKey } from "./tree"

const STORAGE_KEY = "debate-ai:local-folder-imports"

/** The document a local file was imported as, and the file's state at the time. */
export interface ImportRecord {
  docId: number
  size: number
  modifiedMs: number | null
}

export type ImportRecords = Record<string, ImportRecord>

/** Whether Debate Editor can import this file by name. */
export function isImportable(name: string): boolean {
  return (IMPORTABLE_EXTENSIONS as readonly string[]).includes(fileExtension(name))
}

export function readImportRecords(storage: Pick<Storage, "getItem"> | undefined): ImportRecords {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "{}")
    if (!parsed || typeof parsed !== "object") return {}
    const records: ImportRecords = {}
    for (const [key, value] of Object.entries(parsed)) {
      const record = value as Partial<ImportRecord> | null
      if (record && typeof record.docId === "number" && typeof record.size === "number") {
        records[key] = {
          docId: record.docId,
          size: record.size,
          modifiedMs: typeof record.modifiedMs === "number" ? record.modifiedMs : null,
        }
      }
    }
    return records
  } catch {
    return {}
  }
}

export function writeImportRecords(storage: Pick<Storage, "setItem"> | undefined, records: ImportRecords): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(records))
  } catch {
    // Private mode or a full quota: the file is just imported again next time.
  }
}

/**
 * The document to reopen instead of importing again: the one this file was
 * imported as, if the file is unchanged since and the document still exists.
 */
export function reusableDocId(
  records: ImportRecords,
  id: string,
  path: string,
  entry: Pick<LocalEntry, "size" | "modifiedMs">,
  documentIds: ReadonlySet<number>,
): number | null {
  const record = records[dirKey(id, path)]
  if (!record || record.size !== entry.size || record.modifiedMs !== entry.modifiedMs) return null
  return documentIds.has(record.docId) ? record.docId : null
}

export function withImportRecord(
  records: ImportRecords,
  id: string,
  path: string,
  entry: Pick<LocalEntry, "size" | "modifiedMs">,
  docId: number,
): ImportRecords {
  return { ...records, [dirKey(id, path)]: { docId, size: entry.size, modifiedMs: entry.modifiedMs } }
}

/** The bytes read from disk as the `File` the upload path takes. */
export function fileFromBytes(name: string, bytes: ArrayBuffer, modifiedMs: number | null): File {
  return new File([bytes], name, modifiedMs ? { lastModified: modifiedMs } : undefined)
}
