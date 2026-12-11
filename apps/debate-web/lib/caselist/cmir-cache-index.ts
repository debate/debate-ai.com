/**
 * @fileoverview Admin "Cache caselist as CardMirror + index cites".
 *
 * Walks stored openCaselist speech documents (`.docx` rows in
 * `caselist_documents`), writes Debate Editor `.cmir` bytes into the
 * `CARD_TEXT` R2 bucket under `caselist-cmir/<id>.cmir`, then indexes card
 * metadata into `debate_cards` / card cites search with the same card-parser
 * path as Full Debates → Import cards (`htmlToCards` →
 * `caselistDocumentToCardRows` → `writeDebateCardBatch`).
 *
 * Conversion is heavier than HTML-only scrape, so each admin request handles
 * one document (the panel loops until Stop or done). Progress lives in
 * `caselist_cmir_state` / `caselist_cmir_docs`, created on demand.
 *
 * Docs: `/docs/features/research#card-library-import`. Known gaps: this walk
 * does not download missing opensource files (ranked scrape / team sync must
 * have filled `caselist-files/…` first); it is admin-driven, not a cron; card
 * search still indexes via HTML + card-parser, not by reading `.cmir`.
 *
 * @module lib/caselist/cmir-cache-index
 */

import { describeDocxImportError, docxBytesToHtml } from "@debate-ai/card-parser"
import { docxToCmir } from "@debate-ai/editor/engine"
import { eq, sql } from "drizzle-orm"
import type { getDBFromContext, getCorpusDBFromContext } from "@/lib/database/context"
import { caselistDocuments, type CaselistDocumentRow } from "@/lib/database/schema"
import {
  caselistCmirKey,
  caselistDocKey,
  getCardTextBucket,
  hasCaselistCmir,
  hydrateCaselistDocHtml,
  putCaselistCmir,
  type CardTextBucket,
} from "@/lib/search/card-text-store"
import { caselistFileKey, ensureCaselistTeamTables, type CaselistFileBucket } from "./team-caselist-sync"
import { importCardsFromCaselistDocuments } from "./import-debate-cards"

type Database = Awaited<ReturnType<typeof getDBFromContext>>

/** Documents one admin batch request processes (Worker CPU budget). */
export const CMIR_INDEX_BATCH = 1

/** Written into each file's `createdBy` field. */
const APP_VERSION = "debate-ai.com caselist CardMirror cache"

export const CMIR_INDEX_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "caselist_cmir_state" (
  "key" text PRIMARY KEY NOT NULL,
  "value" text NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS "caselist_cmir_docs" (
  "document_id" integer PRIMARY KEY NOT NULL,
  "status" text NOT NULL,
  "cmir_key" text,
  "cards" integer DEFAULT 0 NOT NULL,
  "error" text,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
]

let tablesReady: Promise<void> | null = null

/** Creates the job's bookkeeping tables once per isolate. */
export function ensureCmirIndexTables(db: Database): Promise<void> {
  tablesReady ??= (async () => {
    await ensureCaselistTeamTables(db)
    for (const statement of CMIR_INDEX_DDL) await db.run(sql.raw(statement))
  })().catch((error) => {
    tablesReady = null
    throw error
  })
  return tablesReady
}

/** Test-only: forget that the tables were created. */
export function resetCmirIndexTables(): void {
  tablesReady = null
}

async function readState(db: Database, key: string): Promise<string | null> {
  const rows = (await db.all(sql`SELECT "value" FROM "caselist_cmir_state" WHERE "key" = ${key}`)) as {
    value: string
  }[]
  return rows[0]?.value ?? null
}

async function writeState(db: Database, key: string, value: string): Promise<void> {
  await db.run(
    sql`INSERT INTO "caselist_cmir_state" ("key", "value") VALUES (${key}, ${value})
        ON CONFLICT ("key") DO UPDATE SET "value" = excluded."value"`,
  )
}

async function upsertDocRow(
  db: Database,
  row: { documentId: number; status: string; cmirKey?: string | null; cards?: number; error?: string | null },
): Promise<void> {
  await db.run(
    sql`INSERT INTO "caselist_cmir_docs" ("document_id", "status", "cmir_key", "cards", "error", "updated_at")
        VALUES (${row.documentId}, ${row.status}, ${row.cmirKey ?? null}, ${row.cards ?? 0}, ${row.error ?? null}, unixepoch())
        ON CONFLICT ("document_id") DO UPDATE SET
          "status" = excluded."status",
          "cmir_key" = excluded."cmir_key",
          "cards" = excluded."cards",
          "error" = excluded."error",
          "updated_at" = excluded."updated_at"`,
  )
}

function isDocxFileName(fileName: string): boolean {
  return /\.docx$/i.test(fileName)
}

export interface CmirIndexStatus {
  bucket: boolean
  paused: boolean
  cursor: number
  docxDocuments: number
  remaining: number
  cached: number
  indexed: number
  errors: number
  lastError: string | null
  lastDocumentId: number | null
  lastPath: string | null
}

export interface CmirIndexBatchResult {
  action: "processed" | "done" | "paused"
  documentId: number | null
  path: string | null
  fileName: string | null
  cmirCached: boolean
  cmirKey: string | null
  cardsImported: number
  status: string
  error: string | null
  remaining: number
  cursor: number
}

async function countDocx(db: Database): Promise<number> {
  const rows = (await db.all(
    sql`SELECT COUNT(*) AS n FROM "caselist_documents" WHERE lower("file_name") LIKE '%.docx'`,
  )) as { n: number }[]
  return Number(rows[0]?.n ?? 0)
}

async function countRemaining(db: Database, cursor: number): Promise<number> {
  const rows = (await db.all(
    sql`SELECT COUNT(*) AS n FROM "caselist_documents"
        WHERE lower("file_name") LIKE '%.docx' AND "id" > ${cursor}`,
  )) as { n: number }[]
  return Number(rows[0]?.n ?? 0)
}

async function countByStatus(db: Database, status: string): Promise<number> {
  const rows = (await db.all(
    sql`SELECT COUNT(*) AS n FROM "caselist_cmir_docs" WHERE "status" = ${status}`,
  )) as { n: number }[]
  return Number(rows[0]?.n ?? 0)
}

/** Admin panel / GET status for the CardMirror cache + cites index walk. */
export async function getCmirIndexStatus(db: Database): Promise<CmirIndexStatus> {
  await ensureCmirIndexTables(db)
  const cursor = Number((await readState(db, "cursor")) ?? 0) || 0
  const paused = (await readState(db, "paused")) === "1"
  const lastError = (await readState(db, "lastError")) || null
  const lastDocumentIdRaw = await readState(db, "lastDocumentId")
  const lastPath = (await readState(db, "lastPath")) || null
  const indexed = await countByStatus(db, "indexed")
  const cachedOnly = await countByStatus(db, "cached")
  const errors = await countByStatus(db, "error")
  return {
    bucket: Boolean(getCardTextBucket()),
    paused,
    cursor,
    docxDocuments: await countDocx(db),
    remaining: await countRemaining(db, cursor),
    cached: indexed + cachedOnly,
    indexed,
    errors,
    lastError,
    lastDocumentId: lastDocumentIdRaw ? Number(lastDocumentIdRaw) || null : null,
    lastPath,
  }
}

export async function setCmirIndexPaused(db: Database, paused: boolean): Promise<void> {
  await ensureCmirIndexTables(db)
  await writeState(db, "paused", paused ? "1" : "0")
}

/** Moves the cursor back to the start; optionally clears per-doc results. */
export async function resetCmirIndex(db: Database, options: { clearResults?: boolean } = {}): Promise<CmirIndexStatus> {
  await ensureCmirIndexTables(db)
  await writeState(db, "cursor", "0")
  await writeState(db, "paused", "0")
  await writeState(db, "lastError", "")
  await writeState(db, "lastDocumentId", "")
  await writeState(db, "lastPath", "")
  if (options.clearResults) {
    await db.run(sql`DELETE FROM "caselist_cmir_docs"`)
  }
  return getCmirIndexStatus(db)
}

async function nextDocxDocument(db: Database, cursor: number): Promise<CaselistDocumentRow | null> {
  const rows = (await db.all(
    sql`SELECT * FROM "caselist_documents"
        WHERE lower("file_name") LIKE '%.docx' AND "id" > ${cursor}
        ORDER BY "id" ASC LIMIT 1`,
  )) as Record<string, unknown>[]
  const raw = rows[0]
  if (!raw) return null
  return {
    id: Number(raw.id),
    pathHash: String(raw.path_hash ?? ""),
    caselistSlug: String(raw.caselist_slug ?? ""),
    caselistLabel: String(raw.caselist_label ?? ""),
    school: String(raw.school ?? ""),
    team: (raw.team as string | null) ?? null,
    side: (raw.side as string | null) ?? null,
    fileName: String(raw.file_name ?? ""),
    archivePath: String(raw.archive_path ?? ""),
    html: String(raw.html ?? ""),
    cardCount: Number(raw.card_count ?? 0),
    ingestedAt: raw.ingested_at as CaselistDocumentRow["ingestedAt"],
    archiveDate: (raw.archive_date as string | null) ?? null,
  }
}

async function ensureHtmlForImport(
  db: Database,
  bucket: CardTextBucket,
  row: CaselistDocumentRow,
  docxBytes: ArrayBuffer,
): Promise<string> {
  const [hydrated] = await hydrateCaselistDocHtml([{ id: row.id, html: row.html ?? "" }], bucket)
  if (hydrated?.html?.trim()) return hydrated.html
  const html = await docxBytesToHtml(docxBytes)
  if (html) {
    await bucket.put(caselistDocKey(row.id), html, { httpMetadata: { contentType: "text/html; charset=utf-8" } })
    await db
      .update(caselistDocuments)
      .set({ html: "", cardCount: (html.match(/<h4[\s>]/gi) ?? []).length })
      .where(eq(caselistDocuments.id, row.id))
  }
  return html
}

/**
 * One Worker-sized step: cache the next `.docx` as `.cmir` in R2 and index its
 * cards into cites search.
 */
export async function runCmirIndexBatch(
  db: Database,
  bucket: CardTextBucket,
  actor: string,
  options: { force?: boolean } = {},
): Promise<CmirIndexBatchResult> {
  await ensureCmirIndexTables(db)
  const paused = (await readState(db, "paused")) === "1"
  const cursor = Number((await readState(db, "cursor")) ?? 0) || 0
  if (paused) {
    return {
      action: "paused",
      documentId: null,
      path: null,
      fileName: null,
      cmirCached: false,
      cmirKey: null,
      cardsImported: 0,
      status: "paused",
      error: null,
      remaining: await countRemaining(db, cursor),
      cursor,
    }
  }

  const row = await nextDocxDocument(db, cursor)
  if (!row) {
    return {
      action: "done",
      documentId: null,
      path: null,
      fileName: null,
      cmirCached: false,
      cmirKey: null,
      cardsImported: 0,
      status: "done",
      error: null,
      remaining: 0,
      cursor,
    }
  }

  const advance = async (status: string, extra: Partial<CmirIndexBatchResult> = {}) => {
    await writeState(db, "cursor", String(row.id))
    await writeState(db, "lastDocumentId", String(row.id))
    await writeState(db, "lastPath", row.archivePath)
    if (extra.error) await writeState(db, "lastError", extra.error)
    else if (status === "indexed" || status === "cached") await writeState(db, "lastError", "")
    return {
      action: "processed" as const,
      documentId: row.id,
      path: row.archivePath,
      fileName: row.fileName,
      cmirCached: Boolean(extra.cmirCached),
      cmirKey: extra.cmirKey ?? null,
      cardsImported: extra.cardsImported ?? 0,
      status,
      error: extra.error ?? null,
      remaining: await countRemaining(db, row.id),
      cursor: row.id,
    }
  }

  if (!isDocxFileName(row.fileName)) {
    await upsertDocRow(db, { documentId: row.id, status: "skipped-not-docx" })
    return advance("skipped-not-docx")
  }

  const fileBucket = bucket as CaselistFileBucket
  const original = await fileBucket.get(caselistFileKey(row.archivePath))
  if (!original) {
    await upsertDocRow(db, {
      documentId: row.id,
      status: "no-file",
      error: "Original .docx missing from R2 (caselist-files/…). Re-run ranked scrape or team file sync.",
    })
    return advance("no-file", {
      error: "Original .docx missing from R2 (caselist-files/…).",
    })
  }

  const cmirKey = caselistCmirKey(row.id)
  let cmirCached = await hasCaselistCmir(bucket, row.id)
  let conversionError: string | null = null

  try {
    const bytes = await original.arrayBuffer()
    if (!cmirCached || options.force) {
      const result = await docxToCmir(bytes, { appVersion: APP_VERSION })
      await putCaselistCmir(bucket, [{ id: row.id, bytes: result.bytes }])
      cmirCached = true
    }
    await ensureHtmlForImport(db, bucket, row, bytes)
  } catch (error) {
    conversionError = describeDocxImportError(error).reason
    await upsertDocRow(db, {
      documentId: row.id,
      status: "error",
      cmirKey: cmirCached ? cmirKey : null,
      error: conversionError,
    })
    return advance("error", { cmirCached, cmirKey: cmirCached ? cmirKey : null, error: conversionError })
  }

  try {
    const imported = await importCardsFromCaselistDocuments(db, bucket, [row.id], actor)
    const cardsImported = imported.imported
    const docStatus = imported.documents[0]?.status
    const status =
      cardsImported > 0 || docStatus === "imported" || docStatus === "empty" ? "indexed" : docStatus === "no-html" ? "cached" : "indexed"
    await upsertDocRow(db, {
      documentId: row.id,
      status,
      cmirKey,
      cards: cardsImported,
      error: docStatus === "no-html" ? "No HTML available for card-parser indexing" : null,
    })
    return advance(status, { cmirCached: true, cmirKey, cardsImported })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await upsertDocRow(db, {
      documentId: row.id,
      status: cmirCached ? "cached" : "error",
      cmirKey: cmirCached ? cmirKey : null,
      error: message,
    })
    return advance(cmirCached ? "cached" : "error", {
      cmirCached,
      cmirKey: cmirCached ? cmirKey : null,
      error: message,
    })
  }
}
