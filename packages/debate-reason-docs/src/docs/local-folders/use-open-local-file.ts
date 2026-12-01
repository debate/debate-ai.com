"use client"

import { useCallback } from "react"
import { toast } from "sonner"
import { bridgeErrorMessage, openLocalFileExternally, readLocalFile } from "../../lib/local-folders/bridge"
import {
  fileFromBytes,
  isImportable,
  readImportRecords,
  reusableDocId,
  withImportRecord,
  writeImportRecords,
} from "../../lib/local-folders/open-file"
import type { LocalRow } from "../../lib/local-folders/tree"
import type { ImportOutcome } from "../ReasonDocsProvider"
import type { ReasonDocument } from "../types"

type FileRow = Extract<LocalRow, { kind: "file" }>

interface Options {
  documents: readonly ReasonDocument[]
  /** The provider's import into the "Imported" folder. */
  importToImportedFolder: (files: readonly File[]) => Promise<ImportOutcome>
  /** Opens one of the reader's own documents in the editor. */
  openDocument: (id: number) => void
  /** Opens a document just imported, whose row is not in state yet. */
  openImported: (created: ReasonDocument[]) => void
}

/** What a click on a local file does — see `lib/local-folders/open-file`. */
export function useOpenLocalFile({ documents, importToImportedFolder, openDocument, openImported }: Options) {
  const openExternally = useCallback((row: FileRow) => {
    openLocalFileExternally(row.id, row.path).catch((reason: unknown) =>
      toast.error(`Could not open ${row.name}: ${bridgeErrorMessage(reason)}`),
    )
  }, [])

  const open = useCallback(
    async (row: FileRow) => {
      if (!isImportable(row.name)) {
        openExternally(row)
        return
      }
      const storage = typeof window === "undefined" ? undefined : window.localStorage
      const records = readImportRecords(storage)
      const existing = reusableDocId(records, row.id, row.path, row.entry, new Set(documents.map((doc) => doc.id)))
      if (existing != null) {
        openDocument(existing)
        return
      }
      try {
        const bytes = await readLocalFile(row.id, row.path)
        const { created, failures } = await importToImportedFolder([fileFromBytes(row.name, bytes, row.entry.modifiedMs)])
        const first = created[0]
        if (!first) {
          toast.error(failures[0] ?? `Could not open ${row.name}.`)
          return
        }
        writeImportRecords(storage, withImportRecord(records, row.id, row.path, row.entry, first.id))
        openImported(created)
      } catch (reason) {
        toast.error(`Could not open ${row.name}: ${bridgeErrorMessage(reason)}`)
      }
    },
    [documents, importToImportedFolder, openDocument, openExternally, openImported],
  )

  return { open, openExternally }
}
