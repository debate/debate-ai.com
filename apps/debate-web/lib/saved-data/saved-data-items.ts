import { and, asc, desc, eq, getTableColumns, gt, inArray, or, sql, type SQL } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import type { getDBFromContext } from "@/lib/database/context";
import { findToolRecordCollection } from "@debate-ai/research-evidence/src/account-sync/toolRecordCollections";
import { SAVED_SQL_TOOLS } from "./saved-data";
import { exportOwnRebuttalDrillRows, exportOwnRebuttalDrills, REBUTTAL_DRILLS_KEY } from "./saved-rebuttal-drills";
import { exportOwnOnlineDebateRows, ONLINE_DEBATES_KEY } from "./saved-online-debates";
import { exportOwnPracticeListing, exportOwnPracticeListingRows, isPracticeListingKey } from "./saved-practice-listings";
import { exportOwnPracticeChallengeRows, exportOwnPracticeChallenges, PRACTICE_CHALLENGES_KEY } from "./saved-practice-challenges";
import { exportOwnJudgeHireRows, exportOwnJudgeHires, JUDGE_HIRE_REQUESTS_KEY } from "./saved-judge-hires";
import { exportOwnRebuttalRedoRows, exportOwnRebuttalRedos, REBUTTAL_REDOS_KEY } from "./saved-rebuttal-redos";
import { exportOwnGroupLessonRows, exportOwnGroupLessons, GROUP_LESSONS_KEY } from "./saved-group-lessons";
import { exportOwnPredictionRows, PREDICTIONS_KEY } from "./saved-predictions";
import { exportOwnNotificationRows, NOTIFICATIONS_KEY } from "./saved-notifications";
import { CONTACTS_KEY, exportOwnContactRows } from "./saved-contacts";
import { exportOwnFileMarketRows, FILE_MARKET_KEY } from "./saved-file-market";
import { exportOwnTopicNoteRows, exportOwnTopicNotes, TOPIC_NOTES_KEY } from "./saved-topic-notes";
import { exportOwnTopicBoardList, exportOwnTopicBoardRows, isTopicBoardKey, TOPIC_SIGNUPS_KEY, TOPIC_SQUADS_KEY } from "./saved-topic-signups";
import { exportOwnSettings } from "./saved-data-settings";
import { readOwnDocumentPublications } from "./saved-document-publications";
import { documents, practiceVsAiDebates, savedCoachMaterialVersions, savedDrillSets, savedFlows, savedJudgeDecisions, savedRounds, savedSpeechSendLog, savedToolRecords, savedWordCountRounds } from "../database/schema";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** Kinds whose individual rows can be listed, opened and exported from Settings. */
export const ITEM_KINDS = ["docs", "flows", "rounds", "practiceRounds", "wordCountRounds", "drills", "judgeDecisions", "speeches"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const isItemKind = (value: string): value is ItemKind => (ITEM_KINDS as readonly string[]).includes(value);

/**
 * Kinds Settings may also delete one row at a time. Drill sets are left out:
 * `useDrillSets` pushes every local set the account lacks back up on the next
 * page load (`planDrillSetMerge`), so a delete from Settings would quietly
 * come back from any device that still holds the set. They are removed with
 * **Clear** in the Drill Sets tool, which clears the local copy and the row.
 * Word-count rounds are left out for the same reason: `useWordCountRounds`
 * re-pushes every local round the account lacks, so they are deleted in the
 * Word Count tool, which removes the local copy and the row together.
 * Judge decisions are left out too: `useJudgeDecisions` re-pushes every local
 * entry the account lacks, so they are cleared on the AI Judge Decision page.
 * Sent speeches are cleared on the Speech Documents page. `useSpeechSendLogSync`
 * drops one the account no longer has, but not on a browser that hasn't merged
 * since it began remembering what the account held.
 */
export const DELETABLE_ITEM_KINDS = ["docs", "flows", "rounds", "practiceRounds"] as const satisfies readonly ItemKind[];
export type DeletableItemKind = (typeof DELETABLE_ITEM_KINDS)[number];

export const isDeletableItemKind = (kind: ItemKind): kind is DeletableItemKind => (DELETABLE_ITEM_KINDS as readonly string[]).includes(kind);

/** Rows per page of the Manage list; further pages are fetched with `offset`. */
export const MAX_ITEMS = 100;

/** Default rows per page in the Manage list. */
export const PAGE_SIZE = 25;

/** Rows per kind in the bulk export archive; the archive is a backup, so it reaches much further than the list. */
export const EXPORT_MAX_ITEMS = 1000;

export interface SavedItem {
  /** Row key to pass back to export/delete: `clientId` for flows/rounds, the row `id` for every other kind. */
  id: number;
  title: string;
  updatedAt: string;
  /** Where the item opens, when the app has a stable URL for it. */
  href: string | null;
}

/** Longest title search the Manage list accepts; longer input is rejected by the route. */
export const MAX_QUERY_LENGTH = 100;

/**
 * Most distinct words of a title search that narrow the list. Each word is one
 * `LIKE` per searched column, and D1 binds at most 100 parameters per
 * statement, so a long query's later words are ignored rather than failing
 * the read.
 */
export const MAX_TITLE_QUERY_WORDS = 8;

/**
 * The words of a title search, lowercased and de-duplicated in order, at most
 * {@link MAX_TITLE_QUERY_WORDS}. Blank input gives `[]` (no filter). The
 * palette's own match over the newest items (`matchRecentWork` in
 * `@debate-ai/webview`) splits the same way, so the account-wide search finds
 * what it would: every word, in any order.
 */
export function titleQueryWords(query: string): string[] {
  const words = [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];
  return words.slice(0, MAX_TITLE_QUERY_WORDS);
}

/** True when `title` contains every word of `query` (case-insensitive, any order); a blank query matches everything. */
export function titleMatchesQuery(title: string, query: string): boolean {
  const haystack = title.toLowerCase();
  return titleQueryWords(query).every((word) => haystack.includes(word));
}

/**
 * Case-insensitive title filter for the Manage list's search box and the
 * palette's account-wide search: every word of `query` must appear, in any
 * order, in at least one of `columns` (a practice debate is found by its topic
 * or its opponent's name, so "lincoln tariffs" finds Lincoln's debate on
 * tariffs). `%`, `_` and `\` in the query are matched literally. Blank queries
 * filter nothing.
 */
export function titleContains(columns: AnySQLiteColumn | readonly AnySQLiteColumn[], query: string): SQL | undefined {
  const words = titleQueryWords(query);
  if (words.length === 0) return undefined;
  const cols = Array.isArray(columns) ? columns : [columns as AnySQLiteColumn];
  const wordClause = (word: string) => {
    const pattern = `%${word.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    return or(...cols.map((column) => sql`${column} LIKE ${pattern} ESCAPE '\\'`));
  };
  return and(...words.map(wordClause));
}

/** Kinds whose list title is built from stored JSON (and, for drill sets, the round id) rather than read from a title column. */
export type DerivedTitleKind = "wordCountRounds" | "drills" | "judgeDecisions" | "speeches";

/**
 * Text a derived title can hold that isn't copied from the row: each kind's
 * fixed words and separators, lowercased. A search word found in it may match
 * the title without appearing in the stored row, so it is never used to narrow
 * the SQL read (see {@link derivedTitleRowWords}).
 */
const DERIVED_TITLE_FIXED_TEXT: Record<DerivedTitleKind, string> = {
  wordCountRounds: "word-count round · speech speeches …",
  drills: "round · drill set drills",
  judgeDecisions: "judge decision first side second side wins ·",
  speeches: "sent speech …",
};

/** Kinds whose derived title holds a count ("3 speeches", "2 drills"), so an all-digit word may match the count rather than the row. */
const DERIVED_TITLE_HAS_COUNT: ReadonlySet<DerivedTitleKind> = new Set(["wordCountRounds", "drills"]);

/**
 * Printable ASCII other than `"` and `\`: written the same inside
 * `JSON.stringify` output as in the title, and case-folded by SQLite's `LIKE`
 * the way `toLowerCase` folds it. Shared with the Tool data search's
 * older-record read (`toolRecordRowWords`).
 */
export const STORED_AS_TYPED = /^[\x20-\x21\x23-\x5b\x5d-\x7e]+$/;

/**
 * The words of a derived-title search that must also appear in the stored row
 * when the title has them, so SQL can skip rows that lack any of them before
 * titles are built in memory. A word is left out (and checked only against the
 * built title) when it isn't written verbatim in the stored JSON — a quote,
 * backslash or non-ASCII letter — or when the title's own fixed text could
 * supply it: a substring of the kind's fixed words ("round", "wins", "drills",
 * "s") or, for kinds with a count, an all-digit word. Every row whose title
 * matches the query therefore passes this narrower read.
 */
export function derivedTitleRowWords(kind: DerivedTitleKind, query: string): string[] {
  const fixed = DERIVED_TITLE_FIXED_TEXT[kind];
  return titleQueryWords(query).filter((word) => STORED_AS_TYPED.test(word) && !fixed.includes(word) && !(DERIVED_TITLE_HAS_COUNT.has(kind) && /^\d+$/.test(word)));
}

/**
 * SQL narrowing for a derived-title search: every word from
 * {@link derivedTitleRowWords} must appear in one of `columns` (the stored JSON,
 * plus the round id for drill sets). `undefined` when no word qualifies, so the
 * caller reads all of its rows as before.
 */
export function derivedTitleRowFilter(kind: DerivedTitleKind, columns: AnySQLiteColumn | readonly AnySQLiteColumn[], query: string): SQL | undefined {
  return titleContains(columns, derivedTitleRowWords(kind, query).join(" "));
}

const iso = (value: Date | null | undefined) => (value ? value.toISOString() : new Date(0).toISOString());

/** The Word Count tool. */
export const WORD_COUNT_HREF = "/word-count";

/** Longest round id kept in a word-count title; longer ids are clipped with "…" (ids are typed freely, up to 200 characters). */
export const WORD_COUNT_TITLE_ROUND_ID_MAX = 60;

/**
 * Deep link to one word-count round by its `roundId` (`client_id`):
 * `/word-count?round=<id>`. Mirrors `buildWordCountRoundOpenHref` in
 * `@debate-ai/practice-rounds` (`state/savedWordCountRounds.ts`); the page
 * outlines and scrolls to that round. Falls back to the page when the id is blank.
 */
export function wordCountRoundHref(clientId: string | null | undefined): string {
  return clientId ? `${WORD_COUNT_HREF}?round=${encodeURIComponent(clientId)}` : WORD_COUNT_HREF;
}

/**
 * List title for a stored word-count round (`WordCountRoundRecord` in
 * `@debate-ai/round`): "Round 12 · 3 speeches" — the same "Round N" the
 * Word Count tool shows, so several rounds don't look alike in the Manage
 * list and a search for the round id finds it. The id comes from the stored
 * JSON's `roundId` (trimmed, clipped to {@link WORD_COUNT_TITLE_ROUND_ID_MAX}).
 * Without one the title starts "Word-count round"; malformed data still gets
 * a title.
 */
export function wordCountRoundTitle(rawData: string): string {
  let count: number | null = null;
  let roundId = "";
  try {
    const parsed = JSON.parse(rawData) as { roundId?: unknown; submittedSpeeches?: unknown } | null;
    if (parsed && Array.isArray(parsed.submittedSpeeches)) count = parsed.submittedSpeeches.length;
    if (parsed && typeof parsed.roundId === "string") roundId = parsed.roundId.replace(/\s+/g, " ").trim();
  } catch {
    count = null;
  }
  if (roundId.length > WORD_COUNT_TITLE_ROUND_ID_MAX) roundId = `${roundId.slice(0, WORD_COUNT_TITLE_ROUND_ID_MAX - 1).trimEnd()}…`;
  const label = roundId ? `Round ${roundId}` : "Word-count round";
  return count === null ? label : `${label} · ${count} ${count === 1 ? "speech" : "speeches"}`;
}

/** The Drill Sets page (redirects to the Practice Drills tab of `/practice/debates`). */
export const DRILL_SETS_HREF = "/practice/drills";

/**
 * Deep link to one drill set by its `roundId` (`client_id`):
 * `/practice/debates?section=drills&drillSet=<id>`. Points at the tab
 * directly because the `/practice/drills` redirect drops other query params.
 * Mirrors `buildDrillSetOpenHref` in `@debate-ai/practice-rounds`
 * (`state/savedDrillSets.ts`); the tab outlines and scrolls to that set.
 * Falls back to {@link DRILL_SETS_HREF} when the id is blank.
 */
export function drillSetHref(clientId: string | null | undefined): string {
  return clientId ? `/practice/debates?section=drills&drillSet=${encodeURIComponent(clientId)}` : DRILL_SETS_HREF;
}

/**
 * List title for a stored drill set: the round (flow) it was generated from
 * plus how many drills it holds — the same "Round N" the Drill Sets panel
 * shows. Reads only `drills.length` from the stored JSON; malformed data
 * still gets a title.
 */
export function drillSetTitle(roundId: string, rawData: string): string {
  let count: number | null = null;
  try {
    const parsed = JSON.parse(rawData) as { drills?: unknown } | null;
    if (parsed && Array.isArray(parsed.drills)) count = parsed.drills.length;
  } catch {
    count = null;
  }
  const round = roundId ? `Round ${roundId}` : "Drill set";
  return count === null ? round : `${round} · ${count} drill${count === 1 ? "" : "s"}`;
}

/** The AI Judge Decision page. */
export const JUDGE_DECISIONS_HREF = "/practice/judge-decision";

/**
 * Deep link to one judge decision by its own id (`client_id`):
 * `/practice/judge-decision?decision=<id>`. Mirrors `buildJudgeDecisionOpenHref`
 * in `@debate-ai/practice-rounds` (`state/judgeDecisions.ts`); the page outlines
 * and scrolls to that decision. Falls back to the page when the id is blank.
 */
export function judgeDecisionHref(clientId: string | null | undefined): string {
  return clientId ? `${JUDGE_DECISIONS_HREF}?decision=${encodeURIComponent(clientId)}` : JUDGE_DECISIONS_HREF;
}

/**
 * List title for a stored judge decision (`JudgeDecisionRecord` in
 * `@debate-ai/practice-rounds`): "Aff wins · Tabula Rasa". Falls back to
 * "First side" / "Second side" when a side has no name, and to "Judge decision"
 * when the JSON is malformed.
 */
export function judgeDecisionTitle(rawData: string): string {
  try {
    const parsed = JSON.parse(rawData) as { paradigmName?: unknown; sideNames?: Record<string, unknown>; result?: { winner?: unknown } } | null;
    const winner = parsed?.result?.winner;
    if (winner !== "primary" && winner !== "secondary") return "Judge decision";
    const named = parsed?.sideNames?.[winner];
    const side = typeof named === "string" && named.trim() ? named.trim() : winner === "primary" ? "First side" : "Second side";
    const paradigm = typeof parsed?.paradigmName === "string" ? parsed.paradigmName.trim() : "";
    return paradigm ? `${side} wins · ${paradigm}` : `${side} wins`;
  } catch {
    return "Judge decision";
  }
}

/** The Speech Documents page, where the send history is shown. */
export const SPEECHES_HREF = "/speech-documents";

/**
 * Deep link to one sent speech by its own id (`client_id`):
 * `/speech-documents?entry=<id>`. Mirrors `buildSpeechSendOpenHref` in
 * `@debate-ai/webview` (`lib/speech-send-log-client.ts`); the page outlines and
 * scrolls to that entry. Falls back to the page when the id is blank.
 */
export function speechSendHref(clientId: string | null | undefined): string {
  return clientId ? `${SPEECHES_HREF}?entry=${encodeURIComponent(clientId)}` : SPEECHES_HREF;
}

/** Longest list title for a sent speech; the stored preview is already ~160 characters. */
const SPEECH_TITLE_MAX = 80;

/**
 * List title for a stored speech-send-log entry (`SpeechSendLogEntry` in
 * `@debate-ai/editor/engine`): its one-line preview, clipped. Falls back to
 * "Sent speech" when the preview is blank or the JSON is malformed.
 */
export function speechSendTitle(rawData: string): string {
  try {
    const parsed = JSON.parse(rawData) as { preview?: unknown; text?: unknown } | null;
    const source = typeof parsed?.preview === "string" && parsed.preview.trim() ? parsed.preview : typeof parsed?.text === "string" ? parsed.text : "";
    const line = source.replace(/\s+/g, " ").trim();
    if (!line) return "Sent speech";
    return line.length > SPEECH_TITLE_MAX ? `${line.slice(0, SPEECH_TITLE_MAX - 1).trimEnd()}…` : line;
  } catch {
    return "Sent speech";
  }
}

/**
 * Newest-first page of rows whose title is derived from stored JSON. Without a
 * query the page comes from SQL; with one, the rows SQL kept (see
 * {@link derivedTitleRowFilter}) are titled and filtered in memory (titles
 * aren't columns, and the list never sends `data`).
 */
function pageDerivedTitles<T extends { id: number; data: string; updatedAt: Date | null }>(rows: T[], title: (row: T) => string, href: (row: T) => string, query: string, limit: number, offset: number, paged: boolean): SavedItem[] {
  const items = rows.map((r) => ({ id: r.id, title: title(r), updatedAt: iso(r.updatedAt), href: href(r) })).filter((item) => titleMatchesQuery(item.title, query));
  return paged ? items : items.slice(offset, offset + limit);
}

/**
 * Newest-first list of one kind of the caller's saved work (titles only, never content), at most `limit` rows after skipping `offset`.
 * A non-blank `query` keeps only rows whose stored title contains every word of it, in any order (practice debates: each word in the topic or the opponent name).
 */
export async function listOwnSavedItems(db: AccountDB, userId: string, kind: ItemKind, limit = MAX_ITEMS, offset = 0, query = ""): Promise<SavedItem[]> {
  switch (kind) {
    case "docs": {
      const rows: Array<{ id: number; title: string; updatedAt: Date | null }> = await db
        .select({ id: documents.id, title: documents.title, updatedAt: documents.updatedAt })
        .from(documents)
        .where(and(eq(documents.userId, userId), eq(documents.isFolder, false), titleContains(documents.title, query)))
        .orderBy(desc(documents.updatedAt), desc(documents.id))
        .limit(limit)
        .offset(offset);
      return rows.map((r) => ({ id: r.id, title: r.title || "Untitled", updatedAt: iso(r.updatedAt), href: `/reason-editor?doc=${r.id}` }));
    }
    case "flows": {
      const rows: Array<{ id: number; label: string; updatedAt: Date | null }> = await db
        .select({ id: savedFlows.clientId, label: savedFlows.label, updatedAt: savedFlows.updatedAt })
        .from(savedFlows)
        .where(and(eq(savedFlows.userId, userId), titleContains(savedFlows.label, query)))
        .orderBy(desc(savedFlows.updatedAt), desc(savedFlows.id))
        .limit(limit)
        .offset(offset);
      return rows.map((r) => ({ id: r.id, title: r.label || "Untitled flow", updatedAt: iso(r.updatedAt), href: `/debate?flowId=${r.id}` /* mirrors buildFlowOpenHref in @debate-ai/round */ }));
    }
    case "rounds": {
      const rows: Array<{ id: number; label: string; data: string; updatedAt: Date | null }> = await db
        .select({ id: savedRounds.clientId, label: savedRounds.label, data: savedRounds.data, updatedAt: savedRounds.updatedAt })
        .from(savedRounds)
        .where(and(eq(savedRounds.userId, userId), titleContains(savedRounds.label, query)))
        .orderBy(desc(savedRounds.updatedAt), desc(savedRounds.id))
        .limit(limit)
        .offset(offset);
      return rows.map((r) => ({ id: r.id, title: r.label || "Untitled round", updatedAt: iso(r.updatedAt), href: `/debate?roundId=${r.id}` /* mirrors buildRoundOpenHref in @debate-ai/round */ }));
    }
    case "practiceRounds": {
      const rows: Array<{ id: number; topic: string; botName: string; updatedAt: Date | null }> = await db
        .select({ id: practiceVsAiDebates.id, topic: practiceVsAiDebates.topic, botName: practiceVsAiDebates.botName, updatedAt: practiceVsAiDebates.updatedAt })
        .from(practiceVsAiDebates)
        .where(and(eq(practiceVsAiDebates.userId, userId), titleContains([practiceVsAiDebates.topic, practiceVsAiDebates.botName], query)))
        .orderBy(desc(practiceVsAiDebates.updatedAt), desc(practiceVsAiDebates.id))
        .limit(limit)
        .offset(offset);
      return rows.map((r) => ({
        id: r.id,
        title: r.topic || (r.botName ? `Debate vs ${r.botName}` : "Practice debate"),
        updatedAt: iso(r.updatedAt),
        href: `/practice/versus-ai?debate=${r.id}` /* mirrors buildDebateHistoryHref in @debate-ai/practice-vs-ai */,
      }));
    }
    case "wordCountRounds": {
      // Titles come from the stored JSON, so a search matches the derived title in memory
      // after SQL drops rows missing a word the title can only get from the row
      // (the list never sends `data` to the client).
      const paged = !query.trim();
      const base = db
        .select({ id: savedWordCountRounds.id, clientId: savedWordCountRounds.clientId, data: savedWordCountRounds.data, updatedAt: savedWordCountRounds.updatedAt })
        .from(savedWordCountRounds)
        .where(and(eq(savedWordCountRounds.userId, userId), derivedTitleRowFilter("wordCountRounds", savedWordCountRounds.data, query)))
        .orderBy(desc(savedWordCountRounds.updatedAt), desc(savedWordCountRounds.id));
      const rows: Array<{ id: number; clientId: string; data: string; updatedAt: Date | null }> = paged ? await base.limit(limit).offset(offset) : await base;
      return pageDerivedTitles(rows, (r) => wordCountRoundTitle(r.data), (r) => wordCountRoundHref(r.clientId), query, limit, offset, paged);
    }
    case "drills": {
      // Reads `data` only to count drills for the title; the content is never sent to the list.
      // The title is derived, so a search filters it in memory like judge decisions and speeches.
      const paged = !query.trim();
      const base = db
        .select({ id: savedDrillSets.id, roundId: savedDrillSets.clientId, data: savedDrillSets.data, updatedAt: savedDrillSets.updatedAt })
        .from(savedDrillSets)
        .where(and(eq(savedDrillSets.userId, userId), derivedTitleRowFilter("drills", [savedDrillSets.data, savedDrillSets.clientId], query)))
        .orderBy(desc(savedDrillSets.updatedAt), desc(savedDrillSets.id));
      const rows: Array<{ id: number; roundId: string; data: string; updatedAt: Date | null }> = paged ? await base.limit(limit).offset(offset) : await base;
      return pageDerivedTitles(rows, (r) => drillSetTitle(r.roundId, r.data), (r) => drillSetHref(r.roundId), query, limit, offset, paged);
    }
    case "judgeDecisions": {
      const paged = !query.trim();
      const base = db
        .select({ id: savedJudgeDecisions.id, clientId: savedJudgeDecisions.clientId, data: savedJudgeDecisions.data, updatedAt: savedJudgeDecisions.updatedAt })
        .from(savedJudgeDecisions)
        .where(and(eq(savedJudgeDecisions.userId, userId), derivedTitleRowFilter("judgeDecisions", savedJudgeDecisions.data, query)))
        .orderBy(desc(savedJudgeDecisions.updatedAt), desc(savedJudgeDecisions.id));
      const rows: Array<{ id: number; clientId: string | null; data: string; updatedAt: Date | null }> = paged ? await base.limit(limit).offset(offset) : await base;
      return pageDerivedTitles(rows, (r) => judgeDecisionTitle(r.data), (r) => judgeDecisionHref(r.clientId), query, limit, offset, paged);
    }
    case "speeches": {
      const paged = !query.trim();
      const base = db
        .select({ id: savedSpeechSendLog.id, clientId: savedSpeechSendLog.clientId, data: savedSpeechSendLog.data, updatedAt: savedSpeechSendLog.updatedAt })
        .from(savedSpeechSendLog)
        .where(and(eq(savedSpeechSendLog.userId, userId), derivedTitleRowFilter("speeches", savedSpeechSendLog.data, query)))
        .orderBy(desc(savedSpeechSendLog.updatedAt), desc(savedSpeechSendLog.id));
      const rows: Array<{ id: number; clientId: string | null; data: string; updatedAt: Date | null }> = paged ? await base.limit(limit).offset(offset) : await base;
      return pageDerivedTitles(rows, (r) => speechSendTitle(r.data), (r) => speechSendHref(r.clientId), query, limit, offset, paged);
    }
  }
}

export interface SavedItemsPage {
  items: SavedItem[];
  /** True when rows exist past this page, so the client should offer "Load more". */
  hasMore: boolean;
  /** False for kinds Settings must not delete (see {@link DELETABLE_ITEM_KINDS}); the client hides Delete. */
  deletable: boolean;
}

/** One page of `listOwnSavedItems` (optionally filtered by `query`); reads a spare row to learn whether another page follows. */
export async function listOwnSavedItemsPage(db: AccountDB, userId: string, kind: ItemKind, limit = MAX_ITEMS, offset = 0, query = ""): Promise<SavedItemsPage> {
  const rows = await listOwnSavedItems(db, userId, kind, limit + 1, offset, query);
  return { items: rows.slice(0, limit), hasMore: rows.length > limit, deletable: isDeletableItemKind(kind) };
}

/** Deletes one of the caller's own rows; returns false when it doesn't exist or isn't theirs. */
export async function deleteOwnSavedItem(db: AccountDB, userId: string, kind: DeletableItemKind, id: number): Promise<boolean> {
  switch (kind) {
    case "docs":
      return (await db.delete(documents).where(and(eq(documents.id, id), eq(documents.userId, userId), eq(documents.isFolder, false))).returning({ id: documents.id })).length > 0;
    case "flows":
      return (await db.delete(savedFlows).where(and(eq(savedFlows.clientId, id), eq(savedFlows.userId, userId))).returning({ id: savedFlows.id })).length > 0;
    case "rounds":
      return (await db.delete(savedRounds).where(and(eq(savedRounds.clientId, id), eq(savedRounds.userId, userId))).returning({ id: savedRounds.id })).length > 0;
    case "practiceRounds":
      return (await db.delete(practiceVsAiDebates).where(and(eq(practiceVsAiDebates.id, id), eq(practiceVsAiDebates.userId, userId))).returning({ id: practiceVsAiDebates.id })).length > 0;
  }
}

export interface SavedItemExport {
  /** Suggested download name, already safe for a `Content-Disposition` header. */
  filename: string;
  /** JSON document: `{ kind, id, title, createdAt, updatedAt, ... }` plus the stored content. */
  body: string;
}

const slug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "item";

/** Stored `data` columns are JSON text; hand back the parsed value, or the raw string if it isn't JSON. */
const parseData = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
};

/** Rows fetched per query when paging through everything a user has saved. */
export const EXPORT_PAGE_SIZE = 100;

interface ExportWindow {
  /** Restrict to one row key; omit to page through every row of the kind. */
  id?: number;
  limit: number;
  offset?: number;
}

/** Full content of the caller's own rows of one kind as parsed export documents, newest first. */
async function selectExportDocs(db: AccountDB, userId: string, kind: ItemKind, { id, limit, offset = 0 }: ExportWindow): Promise<Array<{ id: number; title: string; doc: Record<string, unknown> }>> {
  const base = (rowId: number, title: string, createdAt: Date | null, updatedAt: Date | null, extra: Record<string, unknown>) => ({
    id: rowId,
    title,
    doc: { kind, id: rowId, title, createdAt: iso(createdAt), updatedAt: iso(updatedAt), ...extra },
  });
  switch (kind) {
    case "docs": {
      // Named columns rather than `select()`, so a D1 still missing a newer
      // column (author, the size stats) can't fail the export.
      const rows = await db
        .select({
          id: documents.id,
          title: documents.title,
          createdAt: documents.createdAt,
          updatedAt: documents.updatedAt,
          format: documents.format,
          content: documents.content,
        })
        .from(documents)
        .where(and(eq(documents.userId, userId), eq(documents.isFolder, false), id === undefined ? undefined : eq(documents.id, id)))
        .orderBy(desc(documents.updatedAt), desc(documents.id))
        .limit(limit)
        .offset(offset);
      // A file's publication details ride along as `publication` when it has any.
      const publications = await readOwnDocumentPublications(db, userId, rows.map((r: { id: number }) => r.id));
      return rows.map((r: Pick<typeof documents.$inferSelect, "id" | "title" | "createdAt" | "updatedAt" | "format" | "content">) => {
        const publication = publications.get(r.id);
        return base(r.id, r.title || "Untitled", r.createdAt, r.updatedAt, { format: r.format, content: r.content, ...(publication ? { publication } : {}) });
      });
    }
    case "flows": {
      const rows = await db
        .select()
        .from(savedFlows)
        .where(and(eq(savedFlows.userId, userId), id === undefined ? undefined : eq(savedFlows.clientId, id)))
        .orderBy(desc(savedFlows.updatedAt), desc(savedFlows.id))
        .limit(limit)
        .offset(offset);
      return rows.map((r: typeof savedFlows.$inferSelect) => base(r.clientId, r.label || "Untitled flow", r.createdAt, r.updatedAt, { data: parseData(r.data) }));
    }
    case "rounds": {
      const rows = await db
        .select()
        .from(savedRounds)
        .where(and(eq(savedRounds.userId, userId), id === undefined ? undefined : eq(savedRounds.clientId, id)))
        .orderBy(desc(savedRounds.updatedAt), desc(savedRounds.id))
        .limit(limit)
        .offset(offset);
      return rows.map((r: typeof savedRounds.$inferSelect) => base(r.clientId, r.label || "Untitled round", r.createdAt, r.updatedAt, { data: parseData(r.data) }));
    }
    case "practiceRounds": {
      const rows = await db
        .select()
        .from(practiceVsAiDebates)
        .where(and(eq(practiceVsAiDebates.userId, userId), id === undefined ? undefined : eq(practiceVsAiDebates.id, id)))
        .orderBy(desc(practiceVsAiDebates.updatedAt), desc(practiceVsAiDebates.id))
        .limit(limit)
        .offset(offset);
      return rows.map((r: typeof practiceVsAiDebates.$inferSelect) =>
        base(r.id, r.topic || "Practice debate", r.createdAt, r.updatedAt, { botName: r.botName, result: r.result, outcome: r.outcome, data: parseData(r.data) }),
      );
    }
    case "wordCountRounds": {
      const rows = await db
        .select()
        .from(savedWordCountRounds)
        .where(and(eq(savedWordCountRounds.userId, userId), id === undefined ? undefined : eq(savedWordCountRounds.id, id)))
        .orderBy(desc(savedWordCountRounds.updatedAt), desc(savedWordCountRounds.id))
        .limit(limit)
        .offset(offset);
      return rows.map((r: typeof savedWordCountRounds.$inferSelect) =>
        base(r.id, wordCountRoundTitle(r.data), r.createdAt, r.updatedAt, { roundId: r.clientId, data: parseData(r.data) }),
      );
    }
    case "drills": {
      const rows = await db
        .select()
        .from(savedDrillSets)
        .where(and(eq(savedDrillSets.userId, userId), id === undefined ? undefined : eq(savedDrillSets.id, id)))
        .orderBy(desc(savedDrillSets.updatedAt), desc(savedDrillSets.id))
        .limit(limit)
        .offset(offset);
      return rows.map((r: typeof savedDrillSets.$inferSelect) =>
        base(r.id, drillSetTitle(r.clientId, r.data), r.createdAt, r.updatedAt, { roundId: r.clientId, data: parseData(r.data) }),
      );
    }
    case "judgeDecisions": {
      const rows = await db
        .select()
        .from(savedJudgeDecisions)
        .where(and(eq(savedJudgeDecisions.userId, userId), id === undefined ? undefined : eq(savedJudgeDecisions.id, id)))
        .orderBy(desc(savedJudgeDecisions.updatedAt), desc(savedJudgeDecisions.id))
        .limit(limit)
        .offset(offset);
      return rows.map((r: typeof savedJudgeDecisions.$inferSelect) =>
        base(r.id, judgeDecisionTitle(r.data), r.createdAt, r.updatedAt, { roundId: r.roundId, data: parseData(r.data) }),
      );
    }
    case "speeches": {
      const rows = await db
        .select()
        .from(savedSpeechSendLog)
        .where(and(eq(savedSpeechSendLog.userId, userId), id === undefined ? undefined : eq(savedSpeechSendLog.id, id)))
        .orderBy(desc(savedSpeechSendLog.updatedAt), desc(savedSpeechSendLog.id))
        .limit(limit)
        .offset(offset);
      return rows.map((r: typeof savedSpeechSendLog.$inferSelect) => base(r.id, speechSendTitle(r.data), r.createdAt, r.updatedAt, { data: parseData(r.data) }));
    }
  }
}

/** Full content of one of the caller's own rows as a downloadable JSON file; null if it doesn't exist or isn't theirs. */
export async function exportOwnSavedItem(db: AccountDB, userId: string, kind: ItemKind, id: number): Promise<SavedItemExport | null> {
  const [found] = await selectExportDocs(db, userId, kind, { id, limit: 1 });
  return found ? { filename: `${kind}-${id}-${slug(found.title)}.json`, body: JSON.stringify(found.doc, null, 2) } : null;
}

export interface SavedDataArchive {
  filename: string;
  /**
   * JSON document: `{ exportedAt, docs: [...], flows: [...], rounds: [...], practiceRounds: [...], wordCountRounds: [...], drills: [...], judgeDecisions: [...], speeches: [...], toolRecords: { <collection>: [...] }, ... }`.
   * `toolRecords` holds each synced tool's records exactly as the tool stored them.
   * `moreSavedWork` holds the rows of each `SAVED_SQL_TOOLS` table (`{ roundPairings: [...], quickCards: [...], ... }`,
   * see {@link exportOwnSqlTools}), and `moreSavedWorkTruncated` names the tables that hit the per-kind ceiling.
   * Each coach material row also carries its earlier versions (`versions`, see {@link attachCoachMaterialVersions}).
   * **Restore from export…** reads back the `moreSavedWork` tables in `RESTORABLE_SQL_TOOLS`
   * (every table, coach materials with their versions); a key it doesn't know is reported as skipped.
   * `settings` holds the caller's saved account settings (`exportOwnSettings`); Restore fills in only the ones the account lacks.
   * `predictions` holds the caller's Prediction Markets wallet and bets (`{ wallet, bets }`, `saved-predictions.ts`); Restore leaves them in the file.
   * `notifications` holds the caller's account notifications, oldest first (`saved-notifications.ts`); Restore leaves them in the file.
   * `contacts` holds the caller's contacts, pending requests, blocked accounts and contact groups (`{ contacts, requests, blocked, groups }`, `saved-contacts.ts`); Restore leaves them in the file.
   * `fileMarket` holds the caller's file market wallet, ledger, listings, purchases, the research publishers they run and their publisher subscriptions (`{ wallet, transactions, listings, purchases, publishers, subscriptions }`, `saved-file-market.ts`); Restore leaves them in the file.
   */
  body: string;
}

/** Most tool-data records (all collections together) one bulk export carries. */
export const EXPORT_MAX_TOOL_RECORDS = 5000;

/** Tool-data rows read per query; the records are small, so pages are larger than the work kinds'. */
export const TOOL_RECORD_EXPORT_PAGE_SIZE = 500;

/**
 * The caller's synced tool data (`saved_tool_records`) grouped by collection,
 * each record parsed back into the object its tool stored, oldest first — the
 * order `GET /api/tool-records/[collection]` returns. Rows under a key no
 * longer in `TOOL_RECORD_COLLECTIONS` are left out, as they are from the
 * Settings counts: nothing can read them back. Reads by row id in pages
 * (keyset, so a page costs one query however deep it is) and stops after
 * `max` records, saying whether more were left. `collection` narrows it to
 * one key or a list of keys.
 */
export async function exportOwnToolRecords(
  db: AccountDB,
  userId: string,
  max = EXPORT_MAX_TOOL_RECORDS,
  collection?: string | readonly string[],
): Promise<{ toolRecords: Record<string, unknown[]>; truncated: boolean }> {
  const toolRecords: Record<string, unknown[]> = {};
  let exported = 0;
  let afterId = 0;
  for (;;) {
    const rows: Array<{ id: number; collection: string; data: string }> = await db
      .select({ id: savedToolRecords.id, collection: savedToolRecords.collection, data: savedToolRecords.data })
      .from(savedToolRecords)
      .where(
        and(
          eq(savedToolRecords.userId, userId),
          gt(savedToolRecords.id, afterId),
          collection === undefined
            ? undefined
            : typeof collection === "string"
              ? eq(savedToolRecords.collection, collection)
              : inArray(savedToolRecords.collection, [...collection]),
        ),
      )
      .orderBy(asc(savedToolRecords.id))
      .limit(TOOL_RECORD_EXPORT_PAGE_SIZE);
    for (const row of rows) {
      afterId = row.id;
      if (!findToolRecordCollection(row.collection)) continue;
      if (exported >= max) return { toolRecords, truncated: true };
      (toolRecords[row.collection] ??= []).push(parseData(row.data));
      exported += 1;
    }
    if (rows.length < TOOL_RECORD_EXPORT_PAGE_SIZE) return { toolRecords, truncated: false };
  }
}

/**
 * One tool's synced data as a downloadable file, for the **Download** link in
 * a tool page's header (`ToolDataDownloadLink`). The file has the same shape
 * as **Export all** (`{ exportedAt, toolRecords: { <collection>: [...] },
 * toolRecordsTruncated }`) with only that collection, so **Restore** reads it
 * back unchanged. Returns `null` for a key not in `TOOL_RECORD_COLLECTIONS`,
 * the same rule that keeps retired keys out of the counts. A tool with no
 * records still gets a file, with an empty list.
 */
export async function exportOwnToolCollection(
  db: AccountDB,
  userId: string,
  collection: string,
  now = new Date(),
  max = EXPORT_MAX_TOOL_RECORDS,
): Promise<SavedDataArchive | null> {
  return exportOwnToolCollections(db, userId, [collection], now, max);
}

/**
 * Several synced collections in one file — what a tool that owns more than
 * one (Prep, Coaching, the shared cards hub…) offers from its header. Same
 * shape as {@link exportOwnToolCollection}, with one list per key (empty when
 * the key has no records), in the order given. Duplicate keys count once.
 * Returns `null` when the list is empty or any key isn't a synced tool
 * collection. The file is named after `name` (slugged) when given, else the
 * single key or the keys joined.
 */
export async function exportOwnToolCollections(
  db: AccountDB,
  userId: string,
  collections: readonly string[],
  now = new Date(),
  max = EXPORT_MAX_TOOL_RECORDS,
  name?: string,
): Promise<SavedDataArchive | null> {
  const keys = [...new Set(collections)];
  if (keys.length === 0 || keys.some((key) => !findToolRecordCollection(key))) return null;
  const { toolRecords, truncated } = await exportOwnToolRecords(db, userId, max, keys.length === 1 ? keys[0] : keys);
  const file = {
    exportedAt: now.toISOString(),
    toolRecords: Object.fromEntries(keys.map((key) => [key, toolRecords[key] ?? []])),
    toolRecordsTruncated: truncated,
  };
  const label = name?.trim() ? name : keys.join("-");
  return { filename: `toolRecords-${slug(label)}-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}

/**
 * One row of a {@link SAVED_SQL_TOOLS} table as it appears in the export: every
 * column except `user_id`, with `data` parsed back into the object the tool
 * stored and timestamps as ISO strings. Extra columns some tables keep beside
 * `data` (`matchupId`, `roundId`, `topic`, `dayKey`, `shared`) come through
 * under their own names.
 */
export type SqlToolExportRow = Record<string, unknown>;

export function sqlToolExportRow(row: Record<string, unknown>): SqlToolExportRow {
  const out: SqlToolExportRow = {};
  for (const [key, value] of Object.entries(row)) {
    if (key === "userId") continue;
    if (key === "data" && typeof value === "string") out.data = parseData(value);
    else out[key] = value instanceof Date ? value.toISOString() : value;
  }
  return out;
}

/**
 * Gives each exported coach material (a `coachMaterials` row of
 * {@link exportOwnSqlTools}) its earlier versions: `versions` holds the
 * records the Coaching page synced to `saved_coach_material_versions` for that
 * material (`material_id` = the row's `clientId`), parsed, oldest first. A
 * material with none gets an empty list. Versions are read by row id in
 * pages, owner-scoped; another user's versions, and versions of a material
 * that isn't in `rows`, are never exported. **Restore from export…** writes
 * them back with their material.
 */
export async function attachCoachMaterialVersions(db: AccountDB, userId: string, rows: SqlToolExportRow[]): Promise<SqlToolExportRow[]> {
  if (rows.length === 0) return rows;
  const wanted = new Set(rows.map((row) => String(row.clientId)));
  const only = wanted.size === 1 ? [...wanted][0] : undefined;
  const byMaterial = new Map<string, unknown[]>();
  let afterId = 0;
  for (;;) {
    const page: Array<{ id: number; materialId: string; data: string }> = await db
      .select({ id: savedCoachMaterialVersions.id, materialId: savedCoachMaterialVersions.materialId, data: savedCoachMaterialVersions.data })
      .from(savedCoachMaterialVersions)
      .where(
        and(
          eq(savedCoachMaterialVersions.userId, userId),
          gt(savedCoachMaterialVersions.id, afterId),
          only === undefined ? undefined : eq(savedCoachMaterialVersions.materialId, only),
        ),
      )
      .orderBy(asc(savedCoachMaterialVersions.id))
      .limit(TOOL_RECORD_EXPORT_PAGE_SIZE);
    for (const version of page) {
      afterId = version.id;
      if (wanted.has(version.materialId)) {
        const list = byMaterial.get(version.materialId) ?? [];
        list.push(parseData(version.data));
        byMaterial.set(version.materialId, list);
      }
    }
    if (page.length < TOOL_RECORD_EXPORT_PAGE_SIZE) break;
  }
  return rows.map((row) => ({ ...row, versions: byMaterial.get(String(row.clientId)) ?? [] }));
}

/**
 * The caller's rows from every {@link SAVED_SQL_TOOLS} table (the "More saved
 * work" counted in Settings: briefings, strategies, outcome charts, opponent
 * personas, coach materials, topic sprints, quick cards, flashcard decks,
 * flashcards, best-card comments), keyed by the table's `key`, oldest first.
 * Every key is present, with an empty list when the user has none. Each table
 * is read by row id in pages of {@link EXPORT_PAGE_SIZE} (keyset, owner-scoped)
 * and stops after `maxPerTable` rows; `truncated` names the tables that had
 * more. Another user's rows are never read. Pass `key` to read only that one
 * table (the other keys are then left out).
 */
export async function exportOwnSqlTools(
  db: AccountDB,
  userId: string,
  maxPerTable = EXPORT_MAX_ITEMS,
  key?: string,
): Promise<{ moreSavedWork: Record<string, SqlToolExportRow[]>; truncated: string[] }> {
  const moreSavedWork: Record<string, SqlToolExportRow[]> = {};
  const truncated: string[] = [];
  for (const tool of SAVED_SQL_TOOLS) {
    if (key !== undefined && tool.key !== key) continue;
    const idColumn = (getTableColumns(tool.table) as Record<string, AnySQLiteColumn>).id;
    const rows: SqlToolExportRow[] = [];
    let afterId = 0;
    let more = false;
    for (;;) {
      const limit = Math.min(EXPORT_PAGE_SIZE, maxPerTable - rows.length + 1);
      const page = (await db
        .select()
        .from(tool.table)
        .where(and(eq(tool.userId, userId), gt(idColumn, afterId)))
        .orderBy(asc(idColumn))
        .limit(limit)) as Array<Record<string, unknown>>;
      for (const row of page) {
        if (rows.length >= maxPerTable) {
          more = true;
          break;
        }
        afterId = Number(row.id);
        rows.push(sqlToolExportRow(row));
      }
      if (more || page.length < limit) break;
    }
    moreSavedWork[tool.key] = tool.key === "coachMaterials" ? await attachCoachMaterialVersions(db, userId, rows) : rows;
    if (more) truncated.push(tool.key);
  }
  return { moreSavedWork, truncated };
}

/**
 * One {@link SAVED_SQL_TOOLS} table's rows as a downloadable file, for the
 * **Export** link on a Settings → "More saved work" row. The file has the
 * shape of **Export all**'s `moreSavedWork` part
 * (`{ exportedAt, moreSavedWork: { <key>: [...] }, moreSavedWorkTruncated }`)
 * with only that table, owner-scoped and oldest first. Returns `null` for a
 * key that is not in `SAVED_SQL_TOOLS`, `topicNotes` (topic-board notes,
 * `exportOwnTopicNotes`), `rebuttalDrills` (`exportOwnRebuttalDrills`),
 * `practiceProfile` or `judgePoolListing` (`exportOwnPracticeListing`),
 * `topicSignups` or `topicSquads` (`exportOwnTopicBoardList`) and
 * `practiceChallenges` (`exportOwnPracticeChallenges`), `judgeHireRequests`
 * (`exportOwnJudgeHires`), `rebuttalRedos` (`exportOwnRebuttalRedos`) and
 * `groupLessons` (`exportOwnGroupLessons`); Restore doesn't read those ten
 * back yet. A table with no rows still gets a
 * file, with an empty list. Coach materials carry their earlier versions
 * ({@link attachCoachMaterialVersions}). **Restore from export…** reads it
 * back for the tables in `RESTORABLE_SQL_TOOLS` (all of them today).
 */
export async function exportOwnSqlTool(
  db: AccountDB,
  userId: string,
  key: string,
  now = new Date(),
  maxRows = EXPORT_MAX_ITEMS,
): Promise<SavedDataArchive | null> {
  if (key === TOPIC_NOTES_KEY) return exportOwnTopicNotes(db, userId, now, maxRows);
  if (key === REBUTTAL_DRILLS_KEY) return exportOwnRebuttalDrills(db, userId, now, maxRows);
  if (isPracticeListingKey(key)) return exportOwnPracticeListing(db, userId, key, now);
  if (isTopicBoardKey(key)) return exportOwnTopicBoardList(db, userId, key, now, maxRows);
  if (key === PRACTICE_CHALLENGES_KEY) return exportOwnPracticeChallenges(db, userId, now, maxRows);
  if (key === JUDGE_HIRE_REQUESTS_KEY) return exportOwnJudgeHires(db, userId, now, maxRows);
  if (key === REBUTTAL_REDOS_KEY) return exportOwnRebuttalRedos(db, userId, now, maxRows);
  if (key === GROUP_LESSONS_KEY) return exportOwnGroupLessons(db, userId, now, maxRows);
  if (!SAVED_SQL_TOOLS.some((tool) => tool.key === key)) return null;
  const { moreSavedWork, truncated } = await exportOwnSqlTools(db, userId, maxRows, key);
  const file = { exportedAt: now.toISOString(), moreSavedWork: { [key]: moreSavedWork[key] ?? [] }, moreSavedWorkTruncated: truncated };
  return { filename: `moreSavedWork-${slug(key)}-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}

/** Every export document of one kind (a page at a time, up to `maxPerKind`), and whether more rows were left out. */
async function collectKindDocs(db: AccountDB, userId: string, kind: ItemKind, maxPerKind: number): Promise<{ docs: unknown[]; truncated: boolean }> {
  const docs: unknown[] = [];
  for (let offset = 0; offset < maxPerKind; offset += EXPORT_PAGE_SIZE) {
    const limit = Math.min(EXPORT_PAGE_SIZE, maxPerKind - offset);
    const page = await selectExportDocs(db, userId, kind, { limit, offset });
    docs.push(...page.map((p) => p.doc));
    if (page.length < limit) break;
  }
  const truncated = docs.length >= maxPerKind && (await selectExportDocs(db, userId, kind, { limit: 1, offset: maxPerKind })).length > 0;
  return { docs, truncated };
}

/**
 * Every row of one work kind the caller saved (word-count rounds, sent
 * speeches…), with full content, as one downloadable file in Export all's
 * shape with only that kind's list: `{ exportedAt, <kind>: [...], truncated,
 * limitPerKind }`. Restore reads it back like Export all. A kind with no rows
 * still gets a file, with an empty list. A tool page's header links here
 * (`?export=kind&kind=<kind>`, `TOOL_KIND_EXPORT_KEYS` in `debate-webview`).
 */
export async function exportOwnSavedKind(db: AccountDB, userId: string, kind: ItemKind, now = new Date(), maxPerKind = EXPORT_MAX_ITEMS): Promise<SavedDataArchive> {
  const { docs, truncated } = await collectKindDocs(db, userId, kind, maxPerKind);
  const file = { exportedAt: now.toISOString(), [kind]: docs, truncated: truncated ? [kind] : [], limitPerKind: maxPerKind };
  return { filename: `${kind}-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}

/** What one tool keeps in the account: its synced collections, its work kinds and its "More saved work" tables. */
export interface ToolBundleKeys {
  collections?: readonly string[];
  kinds?: readonly string[];
  tables?: readonly string[];
}

/**
 * Everything one tool keeps in the account as one file, for the header
 * **Download** of a tool whose data is split between synced collections and
 * SQL rows (the Reason Editor's documents and flashcards, Practice vs AI's
 * debates, Prep's briefings…; `TOOL_SQL_BUNDLE_KEYS` in `debate-webview`).
 * The file uses Export all's shape with only the parts asked for:
 * `toolRecords` / `toolRecordsTruncated` for collections, one list per work
 * kind plus `truncated` / `limitPerKind`, and `moreSavedWork` /
 * `moreSavedWorkTruncated` for tables, so **Restore** reads it back unchanged.
 * Each list matches the same list in Export all. With collections only it is
 * {@link exportOwnToolCollections}' file. Returns `null` when nothing is asked
 * for or any key is unknown (not in `TOOL_RECORD_COLLECTIONS`, `ITEM_KINDS` or
 * `SAVED_SQL_TOOLS`). Duplicate keys count once.
 */
export async function exportOwnToolBundle(
  db: AccountDB,
  userId: string,
  keys: ToolBundleKeys,
  now = new Date(),
  name?: string,
  maxPerKind = EXPORT_MAX_ITEMS,
  maxToolRecords = EXPORT_MAX_TOOL_RECORDS,
): Promise<SavedDataArchive | null> {
  const collections = [...new Set(keys.collections ?? [])];
  const kinds = [...new Set(keys.kinds ?? [])];
  const tables = [...new Set(keys.tables ?? [])];
  if (kinds.length === 0 && tables.length === 0) return exportOwnToolCollections(db, userId, collections, now, maxToolRecords, name);
  if (collections.some((key) => !findToolRecordCollection(key))) return null;
  if (kinds.some((kind) => !isItemKind(kind))) return null;
  if (tables.some((key) => !SAVED_SQL_TOOLS.some((tool) => tool.key === key))) return null;
  const file: Record<string, unknown> = { exportedAt: now.toISOString() };
  if (collections.length > 0) {
    const { toolRecords, truncated } = await exportOwnToolRecords(db, userId, maxToolRecords, collections.length === 1 ? collections[0] : collections);
    file.toolRecords = Object.fromEntries(collections.map((key) => [key, toolRecords[key] ?? []]));
    file.toolRecordsTruncated = truncated;
  }
  if (kinds.length > 0) {
    const truncated: string[] = [];
    for (const kind of kinds as ItemKind[]) {
      const collected = await collectKindDocs(db, userId, kind, maxPerKind);
      file[kind] = collected.docs;
      if (collected.truncated) truncated.push(kind);
    }
    file.truncated = truncated;
    file.limitPerKind = maxPerKind;
  }
  if (tables.length > 0) {
    const moreSavedWork: Record<string, SqlToolExportRow[]> = {};
    const truncated: string[] = [];
    for (const key of tables) {
      const one = await exportOwnSqlTools(db, userId, maxPerKind, key);
      moreSavedWork[key] = one.moreSavedWork[key] ?? [];
      truncated.push(...one.truncated);
    }
    file.moreSavedWork = moreSavedWork;
    file.moreSavedWorkTruncated = truncated;
  }
  const label = name?.trim() ? name : [...collections, ...kinds, ...tables].join("-");
  return { filename: `debate-ai-${slug(label)}-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}

/** The Practice Debates export mode (`?export=practiceDebates`, `TOOL_EXPORT_MODES` in `debate-webview`). */
export const PRACTICE_DEBATES_EXPORT = "practiceDebates";

/** Every list the Practice Debates download holds: Export all keys (`drills`, `onlineDebates`) and `moreSavedWork` keys. */
export const PRACTICE_DEBATES_PARTS = [
  "drills",
  ONLINE_DEBATES_KEY,
  TOPIC_NOTES_KEY,
  TOPIC_SIGNUPS_KEY,
  TOPIC_SQUADS_KEY,
  REBUTTAL_DRILLS_KEY,
  "practiceProfile",
  "judgePoolListing",
  PRACTICE_CHALLENGES_KEY,
  JUDGE_HIRE_REQUESTS_KEY,
  REBUTTAL_REDOS_KEY,
] as const;

/**
 * Everything Practice Debates (`/practice/debates`) keeps in the account, as
 * one file for its header **Download**: drill sets (the `drills` work kind),
 * the caller's seat in each online debate (`onlineDebates`), topic-board notes,
 * topic sign-ups, the research squads they are in or started, rebuttal drills,
 * the Practice Partners profile and challenges, the Judge Pool listing and
 * hire requests, and Rebuttal Redos.
 * It uses Export all's shape with only those parts (`{ exportedAt, drills,
 * onlineDebates, truncated, limitPerKind, moreSavedWork: { topicNotes,
 * topicSignups, topicSquads, rebuttalDrills, practiceProfile, judgePoolListing, practiceChallenges, judgeHireRequests, rebuttalRedos },
 * moreSavedWorkTruncated }`),
 * each list identical to Export all's, so **Restore** reads it back unchanged:
 * drill sets are restored, the rest stay in the file (Restore skips them, as
 * it does in Export all). Someone with nothing saved still gets a file.
 */
export async function exportOwnPracticeDebates(db: AccountDB, userId: string, now = new Date(), maxPerKind = EXPORT_MAX_ITEMS): Promise<SavedDataArchive> {
  const drills = await collectKindDocs(db, userId, "drills", maxPerKind);
  const online = await exportOwnOnlineDebateRows(db, userId, maxPerKind);
  const notes = await exportOwnTopicNoteRows(db, userId, maxPerKind);
  const board = await exportOwnTopicBoardRows(db, userId, maxPerKind);
  const rebuttals = await exportOwnRebuttalDrillRows(db, userId, maxPerKind);
  const listings = await exportOwnPracticeListingRows(db, userId);
  const challenges = await exportOwnPracticeChallengeRows(db, userId, maxPerKind);
  const hires = await exportOwnJudgeHireRows(db, userId, maxPerKind);
  const redos = await exportOwnRebuttalRedoRows(db, userId, maxPerKind);
  const file = {
    exportedAt: now.toISOString(),
    drills: drills.docs,
    [ONLINE_DEBATES_KEY]: online.rows,
    truncated: [...(drills.truncated ? ["drills"] : []), ...(online.truncated ? [ONLINE_DEBATES_KEY] : [])],
    limitPerKind: maxPerKind,
    moreSavedWork: { [TOPIC_NOTES_KEY]: notes.rows, ...board.rows, [REBUTTAL_DRILLS_KEY]: rebuttals.rows, ...listings, [PRACTICE_CHALLENGES_KEY]: challenges.rows, [JUDGE_HIRE_REQUESTS_KEY]: hires.rows, [REBUTTAL_REDOS_KEY]: redos.rows },
    moreSavedWorkTruncated: [
      ...(notes.truncated ? [TOPIC_NOTES_KEY] : []),
      ...board.truncated,
      ...(rebuttals.truncated ? [REBUTTAL_DRILLS_KEY] : []),
      ...(challenges.truncated ? [PRACTICE_CHALLENGES_KEY] : []),
      ...(hires.truncated ? [JUDGE_HIRE_REQUESTS_KEY] : []),
      ...(redos.truncated ? [REBUTTAL_REDOS_KEY] : []),
    ],
  };
  return { filename: `debate-ai-practice-debates-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}

/** Every row of every kind of the caller's work, with full content, plus their synced tool data, "More saved work" tables and account settings, as one downloadable JSON archive (read a page at a time, up to `maxPerKind` rows per kind and per table). */
export async function exportAllOwnSavedData(db: AccountDB, userId: string, now = new Date(), maxPerKind = EXPORT_MAX_ITEMS): Promise<SavedDataArchive> {
  const archive: Record<string, unknown> = { exportedAt: now.toISOString() };
  const truncated: ItemKind[] = [];
  for (const kind of ITEM_KINDS) {
    const collected = await collectKindDocs(db, userId, kind, maxPerKind);
    if (collected.truncated) truncated.push(kind);
    archive[kind] = collected.docs;
  }
  // Online debates (`debate_challenges`) ride along as their own work kind, only the caller's seat
  // (`saved-online-debates.ts`); Restore doesn't write them back.
  const online = await exportOwnOnlineDebateRows(db, userId, maxPerKind);
  archive[ONLINE_DEBATES_KEY] = online.rows;
  // Prediction Markets (the play-money wallet and every bet, `saved-predictions.ts`) ride along under
  // `predictions: { wallet, bets }`; Restore never writes them back.
  const predictions = await exportOwnPredictionRows(db, userId, maxPerKind);
  archive[PREDICTIONS_KEY] = predictions.predictions;
  // Account notifications (`notifications` table, `saved-notifications.ts`) ride along as a list; Restore leaves them in the file.
  const notices = await exportOwnNotificationRows(db, userId, maxPerKind);
  archive[NOTIFICATIONS_KEY] = notices.rows;
  // Contacts, requests, blocks and contact groups (`saved-contacts.ts`) ride along under
  // `contacts: { contacts, requests, blocked, groups }`; Restore leaves them in the file.
  const people = await exportOwnContactRows(db, userId, maxPerKind);
  archive[CONTACTS_KEY] = people.contacts;
  // The file market wallet, ledger, listings and purchases (`saved-file-market.ts`) ride along under
  // `fileMarket: { wallet, transactions, listings, purchases, publishers, subscriptions, referral }`; Restore leaves them in the file.
  const market = await exportOwnFileMarketRows(db, userId, maxPerKind, now);
  archive[FILE_MARKET_KEY] = market.fileMarket;
  archive.truncated = [
    ...truncated,
    ...(online.truncated ? [ONLINE_DEBATES_KEY] : []),
    ...(predictions.truncated ? [PREDICTIONS_KEY] : []),
    ...(notices.truncated ? [NOTIFICATIONS_KEY] : []),
    ...(people.truncated ? [CONTACTS_KEY] : []),
    ...(market.truncated ? [FILE_MARKET_KEY] : []),
  ];
  archive.limitPerKind = maxPerKind;
  const tools = await exportOwnToolRecords(db, userId);
  archive.toolRecords = tools.toolRecords;
  archive.toolRecordsTruncated = tools.truncated;
  const sqlTools = await exportOwnSqlTools(db, userId, maxPerKind);
  // Topic-board notes and rebuttal drills ride along under `moreSavedWork.topicNotes` /
  // `moreSavedWork.rebuttalDrills` (`saved-topic-notes.ts`, `saved-rebuttal-drills.ts`), and the
  // Practice Partners profile and Judge Pool listing (one row each at most) under
  // `moreSavedWork.practiceProfile` / `.judgePoolListing` (`saved-practice-listings.ts`), and topic sign-ups and
  // research squads under `moreSavedWork.topicSignups` / `.topicSquads` (`saved-topic-signups.ts`); Restore skips them for now.
  // Practice Partners challenges the caller is in, as the board shows them, ride along under
  // `moreSavedWork.practiceChallenges` (`saved-practice-challenges.ts`), and Judge Pool hire requests the caller sent or
  // received under `moreSavedWork.judgeHireRequests` (`saved-judge-hires.ts`), and Rebuttal Redos the caller judges or
  // was sent under `moreSavedWork.rebuttalRedos` (`saved-rebuttal-redos.ts`), and Group Lessons sessions the caller hosts
  // or joined, with only their own messages, under `moreSavedWork.groupLessons` (`saved-group-lessons.ts`); Restore skips them too.
  const notes = await exportOwnTopicNoteRows(db, userId, maxPerKind);
  const board = await exportOwnTopicBoardRows(db, userId, maxPerKind);
  const drills = await exportOwnRebuttalDrillRows(db, userId, maxPerKind);
  const listings = await exportOwnPracticeListingRows(db, userId);
  const challenges = await exportOwnPracticeChallengeRows(db, userId, maxPerKind);
  const hires = await exportOwnJudgeHireRows(db, userId, maxPerKind);
  const redos = await exportOwnRebuttalRedoRows(db, userId, maxPerKind);
  const lessons = await exportOwnGroupLessonRows(db, userId, maxPerKind);
  archive.moreSavedWork = { ...sqlTools.moreSavedWork, [TOPIC_NOTES_KEY]: notes.rows, ...board.rows, [REBUTTAL_DRILLS_KEY]: drills.rows, ...listings, [PRACTICE_CHALLENGES_KEY]: challenges.rows, [JUDGE_HIRE_REQUESTS_KEY]: hires.rows, [REBUTTAL_REDOS_KEY]: redos.rows, [GROUP_LESSONS_KEY]: lessons.rows };
  archive.moreSavedWorkTruncated = [
    ...sqlTools.truncated,
    ...(notes.truncated ? [TOPIC_NOTES_KEY] : []),
    ...board.truncated,
    ...(drills.truncated ? [REBUTTAL_DRILLS_KEY] : []),
    ...(challenges.truncated ? [PRACTICE_CHALLENGES_KEY] : []),
    ...(hires.truncated ? [JUDGE_HIRE_REQUESTS_KEY] : []),
    ...(redos.truncated ? [REBUTTAL_REDOS_KEY] : []),
    ...(lessons.truncated ? [GROUP_LESSONS_KEY] : []),
  ];
  archive.settings = await exportOwnSettings(db, userId);
  return { filename: `debate-ai-saved-data-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(archive, null, 2) };
}
