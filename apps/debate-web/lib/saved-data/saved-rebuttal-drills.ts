/**
 * @fileoverview Settings → "More saved work" → **Rebuttal drills**: the
 * Rebuttal Playlists drills (`rebuttal_drills`, Practice Debates → Drills) a
 * user started or joined, counted, listed one by one and exported under their
 * account.
 *
 * `rebuttal_drills` isn't one of the `SAVED_SQL_TOOLS` record stores: a drill
 * belongs to two people (`creator_id` and `partner_id`), its rows have a text
 * `id` and no `client_id` / `data` JSON, and the table is created on first use
 * of the board (`ensureRebuttalDrillTables`), not at bootstrap. So it gets its
 * own reads here, and every read answers "nothing saved" when the table
 * doesn't exist yet rather than failing the whole Settings section.
 *
 * A drill counts for a user on either seat. What leaves the account is only
 * that user's seat — their side, their rebuttal and their coach uses — plus
 * the drill's shared facts (round, status, the judge's decision). The other
 * debater's id and rebuttal are never exported.
 *
 * Read-only from Settings: a waiting drill is cancelled on the board, and a
 * finished one stays on the debater's record. **Restore from export…** doesn't
 * write drills back; the export file keeps them.
 *
 * Kept free of imports from the other `saved-data` modules so they can import
 * it without a cycle.
 */

import { and, asc, count, desc, eq, or } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { rebuttalDrills, type RebuttalDrillRow } from "@/lib/database/schema";
import { CHALLENGE_FORMATS } from "@debate-ai/practice-rounds/src/debate-challenges/types";
import { buildRebuttalDrillOpenHref, REBUTTAL_DRILLS_PAGE_HREF } from "@debate-ai/practice-rounds/src/rebuttal-playlists/links";
import type { SavedItem, SavedItemExport, SavedItemsPage } from "./saved-data-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** A Manage-list page of drills: the other lists' shape, with the drill's own text id. */
export type RebuttalDrillsPage = Omit<SavedItemsPage, "items"> & { items: Array<Omit<SavedItem, "id"> & { id: string }> };

/** The key rebuttal drills use in "More saved work", its Manage route and the export's `moreSavedWork`. */
export const REBUTTAL_DRILLS_KEY = "rebuttalDrills";

/** How Settings lists rebuttal drills: label and the board that holds them (`REBUTTAL_DRILLS_LINK`). */
export const REBUTTAL_DRILLS_TOOL = {
  key: REBUTTAL_DRILLS_KEY,
  label: "Rebuttal drills",
  href: REBUTTAL_DRILLS_PAGE_HREF,
} as const;

/** Longest list title for a drill; longer text is clipped with "…" (matches `SQL_TOOL_TITLE_MAX`). */
export const REBUTTAL_DRILL_TITLE_MAX = 80;

/** Most drills one Manage search reads; titles are built from several columns, so the filter runs in memory. */
export const REBUTTAL_DRILL_SEARCH_SCAN_MAX = 2000;

/** Whether `error` says `rebuttal_drills` hasn't been created yet (the board was never opened on this database). */
export function isMissingRebuttalDrillsTable(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && /no such table:?\s*"?rebuttal_drills/i.test(message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** Runs a read, answering `empty` when the table doesn't exist yet; any other error is rethrown. */
async function orEmpty<T>(read: () => Promise<T>, empty: T): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (isMissingRebuttalDrillsTable(error)) return empty;
    throw error;
  }
}

/** Drills `userId` is on, on either seat. */
const ownDrill = (userId: string) => or(eq(rebuttalDrills.creatorId, userId), eq(rebuttalDrills.partnerId, userId));

const oneLine = (value: string | null | undefined): string => (value ?? "").replace(/\s+/g, " ").trim();

const clip = (value: string): string =>
  value.length > REBUTTAL_DRILL_TITLE_MAX ? `${value.slice(0, REBUTTAL_DRILL_TITLE_MAX - 1).trimEnd()}…` : value;

type DrillSeatFields = Pick<RebuttalDrillRow, "creatorId" | "creatorSide">;

/** The side `userId` redoes in a drill: the starter's side, or the other one for the partner. */
export function rebuttalDrillSide(drill: DrillSeatFields, userId: string): "aff" | "neg" {
  const starter = drill.creatorSide === "neg" ? "neg" : "aff";
  if (drill.creatorId === userId) return starter;
  return starter === "aff" ? "neg" : "aff";
}

/** The format's display name, or the stored id for a format the board no longer offers. */
function formatLabel(format: string): string {
  return CHALLENGE_FORMATS.find((f) => f.id === format)?.label ?? (oneLine(format) || "Drill");
}

/** Where a drill stands for `side`: Won / Lost once judged, otherwise its board status. */
function statusLabel(drill: Pick<RebuttalDrillRow, "status" | "winnerSide">, side: "aff" | "neg"): string {
  switch (drill.status) {
    case "waiting":
      return "Waiting for a partner";
    case "writing":
      return "Writing";
    case "judging":
      return "Judging";
    case "cancelled":
      return "Cancelled";
    case "complete":
      if (drill.winnerSide === side) return "Won";
      if (drill.winnerSide === "aff" || drill.winnerSide === "neg") return "Lost";
      return "Complete";
    default:
      return oneLine(drill.status) || "Drill";
  }
}

/**
 * Title for one drill as `userId` sees it: format, the round's title, their
 * side and where it stands — "Public Forum: Harvard Finals · Aff · Won vs AI".
 * Clipped to {@link REBUTTAL_DRILL_TITLE_MAX}.
 */
export function rebuttalDrillTitle(
  drill: Pick<RebuttalDrillRow, "format" | "topic" | "creatorId" | "creatorSide" | "status" | "winnerSide" | "partnerKind">,
  userId: string,
): string {
  const side = rebuttalDrillSide(drill, userId);
  const topic = oneLine(drill.topic);
  const head = topic ? `${formatLabel(drill.format)}: ${topic}` : formatLabel(drill.format);
  const vsAi = drill.partnerKind === "ai" ? " vs AI" : "";
  return clip(`${head} · ${side === "aff" ? "Aff" : "Neg"} · ${statusLabel(drill, side)}${vsAi}`);
}

const iso = (value: Date | null | undefined): string | null => (value instanceof Date ? value.toISOString() : null);

/**
 * A drill as it appears in `userId`'s export: the round and its outcome, and
 * only their own seat (`yourSide`, `yourText`, `yourCoachUses`). The other
 * debater's id and rebuttal are left out; `partnerKind` says whether there was
 * one and whether it was the AI.
 */
export function rebuttalDrillExportRow(drill: RebuttalDrillRow, userId: string): Record<string, unknown> {
  const startedByYou = drill.creatorId === userId;
  return {
    id: drill.id,
    playlistId: drill.playlistId,
    videoId: drill.videoId,
    format: drill.format,
    topic: drill.topic,
    startedByYou,
    yourSide: rebuttalDrillSide(drill, userId),
    partnerKind: drill.partnerKind,
    status: drill.status,
    yourText: startedByYou ? drill.creatorText : drill.partnerText,
    yourCoachUses: startedByYou ? drill.creatorCoachUses : drill.partnerCoachUses,
    winnerSide: drill.winnerSide,
    decision: drill.decision,
    createdAt: iso(drill.createdAt),
    updatedAt: iso(drill.updatedAt),
    completedAt: iso(drill.completedAt),
  };
}

/** How many rebuttal drills `userId` started or joined; 0 when the table doesn't exist yet. */
export async function countOwnRebuttalDrills(db: AccountDB, userId: string): Promise<number> {
  return orEmpty(async () => {
    const [row] = await db.select({ value: count() }).from(rebuttalDrills).where(ownDrill(userId));
    return Number(row?.value ?? 0);
  }, 0);
}

/**
 * One most-recently-updated-first page of the caller's drills for the Manage
 * list, in the shape of the other More saved work lists (`{ items, hasMore,
 * deletable: false }`). Each item's `id` is the drill's own (text) id and its
 * link opens the drills board on that drill (`?rebuttalDrill=<id>`, which
 * outlines and scrolls to it). A non-blank `query` keeps drills whose title
 * contains it, scanning the newest {@link REBUTTAL_DRILL_SEARCH_SCAN_MAX}.
 * Drills the caller isn't on are never read.
 */
export async function listOwnRebuttalDrillsPage(
  db: AccountDB,
  userId: string,
  limit: number,
  offset = 0,
  query = "",
): Promise<RebuttalDrillsPage> {
  const q = query.trim().toLowerCase();
  const rows = await orEmpty(async () => {
    const base = db.select().from(rebuttalDrills).where(ownDrill(userId)).orderBy(desc(rebuttalDrills.updatedAt), desc(rebuttalDrills.id));
    return (q ? await base.limit(REBUTTAL_DRILL_SEARCH_SCAN_MAX) : await base.limit(limit + 1).offset(offset)) as RebuttalDrillRow[];
  }, [] as RebuttalDrillRow[]);
  const items = rows
    .map((row) => ({
      id: row.id,
      title: rebuttalDrillTitle(row, userId),
      updatedAt: (row.updatedAt instanceof Date ? row.updatedAt : new Date(0)).toISOString(),
      href: buildRebuttalDrillOpenHref(row.id),
    }))
    .filter((item) => !q || item.title.toLowerCase().includes(q));
  const window = q ? items.slice(offset, offset + limit + 1) : items;
  return { items: window.slice(0, limit), hasMore: window.length > limit, deletable: false };
}

/** The caller's drills, oldest first, up to `maxRows`; `truncated` says whether more were left out. */
export async function exportOwnRebuttalDrillRows(
  db: AccountDB,
  userId: string,
  maxRows: number,
): Promise<{ rows: Record<string, unknown>[]; truncated: boolean }> {
  const rows = await orEmpty(
    async () =>
      (await db
        .select()
        .from(rebuttalDrills)
        .where(ownDrill(userId))
        .orderBy(asc(rebuttalDrills.createdAt), asc(rebuttalDrills.id))
        .limit(maxRows + 1)) as RebuttalDrillRow[],
    [] as RebuttalDrillRow[],
  );
  return { rows: rows.slice(0, maxRows).map((row) => rebuttalDrillExportRow(row, userId)), truncated: rows.length > maxRows };
}

/**
 * Every one of the caller's drills as a download for the **Export** link on
 * the Rebuttal drills row, in the shape of Export all's `moreSavedWork`
 * (`{ exportedAt, moreSavedWork: { rebuttalDrills: [...] }, moreSavedWorkTruncated }`).
 */
export async function exportOwnRebuttalDrills(db: AccountDB, userId: string, now: Date, maxRows: number): Promise<SavedItemExport> {
  const { rows, truncated } = await exportOwnRebuttalDrillRows(db, userId, maxRows);
  const file = {
    exportedAt: now.toISOString(),
    moreSavedWork: { [REBUTTAL_DRILLS_KEY]: rows },
    moreSavedWorkTruncated: truncated ? [REBUTTAL_DRILLS_KEY] : [],
  };
  return { filename: `moreSavedWork-rebuttaldrills-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}

/** One of the caller's drills as a download, same shape; `null` when it doesn't exist or they aren't on it. */
export async function exportOwnRebuttalDrill(db: AccountDB, userId: string, id: string, now = new Date()): Promise<SavedItemExport | null> {
  const [row] = await orEmpty(
    async () =>
      (await db.select().from(rebuttalDrills).where(and(ownDrill(userId), eq(rebuttalDrills.id, id))).limit(1)) as RebuttalDrillRow[],
    [] as RebuttalDrillRow[],
  );
  if (!row) return null;
  const file = { exportedAt: now.toISOString(), moreSavedWork: { [REBUTTAL_DRILLS_KEY]: [rebuttalDrillExportRow(row, userId)] }, moreSavedWorkTruncated: [] };
  const slug = id.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
  return { filename: `moreSavedWork-rebuttaldrills-${slug}.json`, body: JSON.stringify(file, null, 2) };
}
