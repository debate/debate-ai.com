/**
 * @fileoverview Imports cards from stored team-synced caselist documents into
 * the card library (`debate_cards`) and search indexes.
 *
 * Team/opponent sync already stores speech docs in `caselist_documents` + R2;
 * bulk archive sync is what normally fills `debate_cards`. This bridge parses
 * those stored docs with the same `htmlToCards` → `caselistDocumentToCardRows`
 * → `writeDebateCardBatch` path the archive panel uses.
 *
 * @module lib/caselist/import-debate-cards
 */

import { htmlToCards, type Card, type OutlineNode } from "@debate-ai/card-parser"
import { describeCaselistEntry } from "@debate-ai/research-evidence/src/caselist/caselist-archive"
import { caselistDocumentToCardRows } from "@debate-ai/research-evidence/src/caselist/caselist-cards"
import { parseCaselistSlug } from "@debate-ai/research-evidence/src/caselist/caselist-config"
import { inArray } from "drizzle-orm"
import { recordCardImportBatch, writeDebateCardBatch } from "@/lib/admin/debate-card-import"
import type { getDBFromContext, getCorpusDBFromContext } from "@/lib/database/context"
import { caselistDocuments, type CaselistDocumentRow } from "@/lib/database/schema"
import { hydrateCaselistDocHtml, type CardTextBucket } from "@/lib/search/card-text-store"
import { newImportId } from "@debate-ai/webview/lib/admin/import-log"

type Database = Awaited<ReturnType<typeof getDBFromContext>>

/** Documents one import request processes (Worker CPU/time budget). */
export const IMPORT_DOCUMENT_BATCH = 4

function isCardNode(node: OutlineNode): node is Card {
  return "summary" in node
}

export interface DebateCardImportDocResult {
  documentId: number
  path: string
  cards: number
  skipped: number
  status: "imported" | "empty" | "no-html" | "unknown-caselist"
}

export interface DebateCardImportResult {
  importId: string
  documents: DebateCardImportDocResult[]
  imported: number
  skipped: number
}

/**
 * Parses stored caselist documents and upserts their cards into card search.
 *
 * @param documentIds - `caselist_documents.id` values (from full-debate sides).
 * @param actor - Admin email or token actor for the import log.
 */
export async function importCardsFromCaselistDocuments(
  db: Database,
  textBucket: CardTextBucket | null,
  documentIds: readonly number[],
  actor: string,
): Promise<DebateCardImportResult> {
  const ids = [...new Set(documentIds.filter((id) => Number.isInteger(id)))].slice(0, IMPORT_DOCUMENT_BATCH)
  const importId = newImportId()
  if (ids.length === 0) {
    return { importId, documents: [], imported: 0, skipped: 0 }
  }

  const rows = (await db.select().from(caselistDocuments).where(inArray(caselistDocuments.id, ids))) as CaselistDocumentRow[]
  const byId = new Map(rows.map((row) => [row.id, row]))
  const hydrated = await hydrateCaselistDocHtml(
    ids.map((id) => {
      const row = byId.get(id)
      return { id, html: row?.html ?? "" }
    }),
    textBucket,
  )
  const htmlById = new Map(hydrated.map((row) => [row.id, row.html]))

  const documents: DebateCardImportDocResult[] = []
  let imported = 0
  let skipped = 0

  for (const id of ids) {
    const row = byId.get(id)
    if (!row) {
      documents.push({ documentId: id, path: "", cards: 0, skipped: 0, status: "empty" })
      continue
    }
    const caselist = parseCaselistSlug(row.caselistSlug)
    if (!caselist) {
      documents.push({ documentId: id, path: row.archivePath, cards: 0, skipped: 0, status: "unknown-caselist" })
      continue
    }
    const html = htmlById.get(id) ?? ""
    if (!html.trim()) {
      documents.push({ documentId: id, path: row.archivePath, cards: 0, skipped: 0, status: "no-html" })
      continue
    }

    const info = describeCaselistEntry(row.archivePath, row.caselistSlug)
    const parsed = htmlToCards(html, row.fileName || info.fileName)
    const outline = parsed.outline
    const cards = outline.filter(isCardNode)
    const document = {
      ...info,
      path: row.archivePath,
      fileName: row.fileName || info.fileName,
      school: row.school || info.school,
      team: row.team ?? info.team,
      side: (row.side as "Aff" | "Neg" | null) ?? info.side,
      html,
      cards,
      metadata: parsed.metadata,
      outline,
    }
    const rowsForIngest = caselistDocumentToCardRows(document, caselist)
    if (rowsForIngest.length === 0) {
      documents.push({ documentId: id, path: row.archivePath, cards: 0, skipped: 0, status: "empty" })
      continue
    }

    const sourceFile = `caselist-team:${row.archivePath}`.slice(0, 200)
    const write = await writeDebateCardBatch(db, rowsForIngest, sourceFile, textBucket)
    await recordCardImportBatch(db, {
      fileName: sourceFile,
      imported: write.imported,
      skipped: write.skipped,
      importId,
      actor,
    })
    imported += write.imported
    skipped += write.skipped
    documents.push({
      documentId: id,
      path: row.archivePath,
      cards: write.imported,
      skipped: write.skipped,
      status: "imported",
    })
  }

  return { importId, documents, imported, skipped }
}
