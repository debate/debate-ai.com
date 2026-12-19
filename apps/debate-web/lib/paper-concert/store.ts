/**
 * @fileoverview D1 store for Paper concert Google Doc sources: stored URLs,
 * last scraped hash, and the last check / publish timestamps.
 *
 * @module lib/paper-concert/store
 */

import { eq } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { paperConcertDocs, type PaperConcertDocRow } from "@/lib/database/schema";
import { PAPER_CONCERT_PAPERS } from "./papers";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

const GUARD_KEY = "paper-concert-docs-table";

const DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "paper_concert_docs" (
  "id" text PRIMARY KEY NOT NULL,
  "title" text DEFAULT '' NOT NULL,
  "url" text NOT NULL,
  "paper_slug" text NOT NULL,
  "last_text_hash" text,
  "last_word_count" integer DEFAULT 0 NOT NULL,
  "last_checked_at" integer,
  "last_published_at" integer,
  "last_status" text DEFAULT 'idle' NOT NULL,
  "last_error" text,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
];

export function ensurePaperConcertTable(db: Database): Promise<void> {
  return ensureSchemaOnce(GUARD_KEY, async () => {
    await createMissingSchemaObjects(db, DDL);
  });
}

export function resetEnsuredPaperConcertTable(): void {
  forgetSchemaGuard(GUARD_KEY);
}

/** Insert the two built-in Google Doc URLs when the table is empty or a row is missing. */
export async function seedPaperConcertDocs(db: Database): Promise<void> {
  await ensurePaperConcertTable(db);
  for (const paper of PAPER_CONCERT_PAPERS) {
    const existing = await db.select().from(paperConcertDocs).where(eq(paperConcertDocs.id, paper.id)).limit(1);
    if (existing[0]) continue;
    await db.insert(paperConcertDocs).values({
      id: paper.id,
      title: paper.title,
      url: paper.url,
      paperSlug: paper.paperSlug,
      lastStatus: "idle",
      lastWordCount: 0,
      updatedAt: new Date(),
    });
  }
}

export async function listPaperConcertDocs(db: Database): Promise<PaperConcertDocRow[]> {
  await seedPaperConcertDocs(db);
  return db.select().from(paperConcertDocs);
}

export async function getPaperConcertDoc(db: Database, id: string): Promise<PaperConcertDocRow | null> {
  await seedPaperConcertDocs(db);
  const rows = await db.select().from(paperConcertDocs).where(eq(paperConcertDocs.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function updatePaperConcertUrl(db: Database, id: string, url: string): Promise<PaperConcertDocRow> {
  await seedPaperConcertDocs(db);
  const trimmed = url.trim();
  if (!/^https:\/\/docs\.google\.com\/document\/d\/[a-zA-Z0-9_-]+/.test(trimmed)) {
    throw new Error("invalid_google_doc_url");
  }
  await db
    .update(paperConcertDocs)
    .set({ url: trimmed, updatedAt: new Date() })
    .where(eq(paperConcertDocs.id, id));
  const row = await getPaperConcertDoc(db, id);
  if (!row) throw new Error("not_found");
  return row;
}

export async function recordPaperConcertCheck(
  db: Database,
  id: string,
  patch: {
    lastTextHash?: string | null;
    lastWordCount?: number;
    lastStatus: string;
    lastError?: string | null;
    published?: boolean;
  },
): Promise<void> {
  await seedPaperConcertDocs(db);
  const now = new Date();
  await db
    .update(paperConcertDocs)
    .set({
      ...(patch.lastTextHash !== undefined ? { lastTextHash: patch.lastTextHash } : {}),
      ...(patch.lastWordCount !== undefined ? { lastWordCount: patch.lastWordCount } : {}),
      lastCheckedAt: now,
      ...(patch.published ? { lastPublishedAt: now } : {}),
      lastStatus: patch.lastStatus,
      lastError: patch.lastError ?? null,
      updatedAt: now,
    })
    .where(eq(paperConcertDocs.id, id));
}
