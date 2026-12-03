/**
 * @fileoverview D1 store for docs/journal page edits readers suggest from the
 * docs toolbar (`POST /api/docs-edit-suggestions`), read and resolved on the
 * admin page's Docs edits tab (`/api/admin/docs-edit-suggestions`).
 *
 * The table is also created here once per isolate (like feedback / reference
 * suggestions), so the first request after a deploy is safe without migrations.
 *
 * @module lib/docs-edit-suggestions/store
 */
import { and, desc, eq, gt, or, sql, type SQL } from "drizzle-orm";
import {
  DOCS_EDIT_RATE_LIMIT,
  MAX_PENDING_PER_PAGE,
  type AdminDocsEditSuggestion,
  type DocsEditSuggestionInput,
  type DocsEditStatus,
} from "@debate-ai/help-docs/lib/docs-edit-suggestions";
import type { getDBFromContext } from "@/lib/database/context";
import { docsEditSuggestions, user } from "@/lib/database/schema";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

/** Newest suggestions the admin tab loads. */
export const MAX_ADMIN_DOCS_EDIT_ROWS = 500;

const HOUR_SECONDS = 60 * 60;
const DAY_SECONDS = 24 * HOUR_SECONDS;

const DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "docs_edit_suggestions" (
  "id" text PRIMARY KEY NOT NULL,
  "page" text NOT NULL,
  "title" text DEFAULT '' NOT NULL,
  "original" text NOT NULL,
  "proposed" text NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "user_id" text,
  "ip_hash" text,
  "user_agent" text,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "resolved_by" text,
  "resolved_at" integer
)`,
  `CREATE INDEX IF NOT EXISTS "idx_docs_edit_suggestions_page" ON "docs_edit_suggestions" ("page", "status")`,
  `CREATE INDEX IF NOT EXISTS "idx_docs_edit_suggestions_status" ON "docs_edit_suggestions" ("status", "created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_docs_edit_suggestions_ip" ON "docs_edit_suggestions" ("ip_hash", "created_at")`,
];

let ensured: Promise<void> | null = null;

/** Creates the table once per isolate; a failure is forgotten and retried. */
export function ensureDocsEditSuggestionsTable(db: Database): Promise<void> {
  ensured ??= (async () => {
    for (const statement of DDL) await db.run(sql.raw(statement));
  })();
  ensured.catch(() => {
    ensured = null;
  });
  return ensured;
}

/** Test-only: forget that the table was already created. */
export function resetEnsuredDocsEditSuggestionsTable(): void {
  ensured = null;
}

/** Salted SHA-256 of a client address, so raw IPs are never stored. */
export async function hashClientAddress(ip: string | null): Promise<string | null> {
  if (!ip) return null;
  const bytes = new TextEncoder().encode(`debate-ai-docs-edit-suggestions:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export interface DocsEditSender {
  ipHash: string | null;
  userId: string | null;
  userAgent: string | null;
}

/**
 * Seconds until this sender may file another suggestion, or 0 when they may
 * now. Rows from the same address or the same account count.
 */
export async function docsEditWaitSeconds(
  db: Database,
  sender: DocsEditSender,
  now: number = Math.floor(Date.now() / 1000),
): Promise<number> {
  const senderMatch: SQL | undefined = or(
    sender.ipHash ? eq(docsEditSuggestions.ipHash, sender.ipHash) : undefined,
    sender.userId ? eq(docsEditSuggestions.userId, sender.userId) : undefined,
    !sender.ipHash && !sender.userId
      ? sql`${docsEditSuggestions.ipHash} IS NULL AND ${docsEditSuggestions.userId} IS NULL`
      : undefined,
  );
  const rows: { createdAt: Date }[] = await db
    .select({ createdAt: docsEditSuggestions.createdAt })
    .from(docsEditSuggestions)
    .where(and(senderMatch, gt(docsEditSuggestions.createdAt, new Date((now - DAY_SECONDS) * 1000))))
    .orderBy(desc(docsEditSuggestions.createdAt))
    .limit(DOCS_EDIT_RATE_LIMIT.perDay);
  const times = rows.map((row) => Math.floor(row.createdAt.getTime() / 1000));

  const waits: number[] = [];
  if (times.length >= DOCS_EDIT_RATE_LIMIT.perDay) {
    waits.push(times[DOCS_EDIT_RATE_LIMIT.perDay - 1]! + DAY_SECONDS - now);
  }
  const inHour = times.filter((t) => t > now - HOUR_SECONDS);
  if (inHour.length >= DOCS_EDIT_RATE_LIMIT.perHour) {
    waits.push(inHour[DOCS_EDIT_RATE_LIMIT.perHour - 1]! + HOUR_SECONDS - now);
  }
  return waits.length === 0 ? 0 : Math.max(1, ...waits);
}

/** What is already stored for one page. */
export async function docsEditSuggestionState(
  db: Database,
  page: string,
  proposed: string,
): Promise<{ pending: number; duplicate: boolean }> {
  const [counts] = await db
    .select({ pending: sql<number>`count(*)` })
    .from(docsEditSuggestions)
    .where(and(eq(docsEditSuggestions.page, page), eq(docsEditSuggestions.status, "pending")));
  const [same] = await db
    .select({ id: docsEditSuggestions.id })
    .from(docsEditSuggestions)
    .where(and(eq(docsEditSuggestions.page, page), eq(docsEditSuggestions.proposed, proposed)))
    .limit(1);
  return { pending: Number(counts?.pending ?? 0), duplicate: !!same };
}

/** True when a page is at its cap of unreviewed suggestions. */
export function isPageFull(pending: number): boolean {
  return pending >= MAX_PENDING_PER_PAGE;
}

/** Stores one suggestion and returns its id. */
export async function insertDocsEditSuggestion(
  db: Database,
  suggestion: DocsEditSuggestionInput,
  sender: DocsEditSender,
  now: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(docsEditSuggestions).values({
    id,
    page: suggestion.page,
    title: suggestion.title,
    original: suggestion.original,
    proposed: suggestion.proposed,
    note: suggestion.note,
    status: "pending",
    userId: sender.userId,
    ipHash: sender.ipHash,
    userAgent: sender.userAgent?.slice(0, 300) ?? null,
    createdAt: new Date(now * 1000),
  });
  return id;
}

/** Newest first, with the sender's account name when signed in. */
export async function listDocsEditSuggestions(
  db: Database,
  status?: DocsEditStatus,
): Promise<AdminDocsEditSuggestion[]> {
  const rows: Array<
    Omit<AdminDocsEditSuggestion, "createdAt" | "resolvedAt" | "status"> & {
      status: string;
      createdAt: Date;
      resolvedAt: Date | null;
    }
  > = await db
    .select({
      id: docsEditSuggestions.id,
      page: docsEditSuggestions.page,
      title: docsEditSuggestions.title,
      original: docsEditSuggestions.original,
      proposed: docsEditSuggestions.proposed,
      note: docsEditSuggestions.note,
      status: docsEditSuggestions.status,
      userId: docsEditSuggestions.userId,
      userName: user.name,
      createdAt: docsEditSuggestions.createdAt,
      resolvedAt: docsEditSuggestions.resolvedAt,
      resolvedBy: docsEditSuggestions.resolvedBy,
    })
    .from(docsEditSuggestions)
    .leftJoin(user, eq(user.id, docsEditSuggestions.userId))
    .where(status ? eq(docsEditSuggestions.status, status) : undefined)
    .orderBy(desc(docsEditSuggestions.createdAt), desc(docsEditSuggestions.id))
    .limit(MAX_ADMIN_DOCS_EDIT_ROWS);
  return rows.map((row) => ({
    ...row,
    status: row.status as DocsEditStatus,
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
  }));
}

/** Counts per status, for the admin tab's filter chips. */
export async function countDocsEditSuggestionsByStatus(
  db: Database,
): Promise<Record<DocsEditStatus, number>> {
  const rows = await db
    .select({ status: docsEditSuggestions.status, n: sql<number>`count(*)` })
    .from(docsEditSuggestions)
    .groupBy(docsEditSuggestions.status);
  const counts: Record<DocsEditStatus, number> = { pending: 0, approved: 0, dismissed: 0 };
  for (const row of rows) if (row.status in counts) counts[row.status as DocsEditStatus] = Number(row.n);
  return counts;
}

/** Moves a suggestion to a status; `pending` clears who resolved it. */
export async function setDocsEditSuggestionStatus(
  db: Database,
  id: string,
  status: DocsEditStatus,
  resolvedBy: string | null,
  now: number = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  const rows = await db
    .update(docsEditSuggestions)
    .set({
      status,
      resolvedBy: status === "pending" ? null : resolvedBy,
      resolvedAt: status === "pending" ? null : new Date(now * 1000),
    })
    .where(eq(docsEditSuggestions.id, id))
    .returning({ id: docsEditSuggestions.id });
  return rows.length > 0;
}

/** Deletes one suggestion. Returns whether a row matched. */
export async function deleteDocsEditSuggestion(db: Database, id: string): Promise<boolean> {
  const rows = await db
    .delete(docsEditSuggestions)
    .where(eq(docsEditSuggestions.id, id))
    .returning({ id: docsEditSuggestions.id });
  return rows.length > 0;
}
