/**
 * @fileoverview Restore from a "Saved to your account" export file.
 *
 * Reads either file Settings → General hands out — one item's **Export**
 * (`exportOwnSavedItem`) or **Export all as JSON** (`exportAllOwnSavedData`) —
 * and writes its documents, flows, rounds, practice debates vs AI, word-count
 * rounds, drill sets, judge decisions and sent speeches back as rows owned by
 * the caller. It only ever adds rows: an item that is still in the account is
 * skipped, never overwritten, so restoring the same file twice is harmless.
 *
 * - Flows and rounds come back under their original local id (`clientId`),
 *   so `/debate?flowId=` / `?roundId=` links and a round's `flowIds` keep
 *   pointing at them. They pass the same validators and size caps as
 *   `PUT /api/flows/[clientId]` and `PUT /api/rounds/[clientId]`.
 * - Documents get a fresh row id (ids are global), at the top level of
 *   My Files, unless a document with the exported id is still the caller's.
 *   An exported `publication` (its **Edit details**) comes back with it
 *   (`restoreDocumentPublication`); a publisher the caller doesn't run is
 *   left out, with a line in `skipped` saying so.
 * - Word-count rounds and drill sets come back under their own `roundId`,
 *   through the same validators and size caps as
 *   `PUT /api/word-count-rounds/[roundId]` and `PUT /api/drill-sets/[roundId]`.
 *   Insert-only is safe against their tools' device merge
 *   (`planWordCountRoundMerge` / `planDrillSetMerge`): a round only the
 *   account holds is adopted on the next page load, and one a device still
 *   holds is skipped here as already in the account.
 * - Practice debates vs AI get a fresh row id (ids are global), after their
 *   `data` passes `isValidDebateVsBotRecord`. One is skipped as already in the
 *   account when the exported id is still the caller's, or when the caller has
 *   a debate with the same topic, opponent and start second — which is what a
 *   second restore of the same file finds. Owner and email are the caller's,
 *   `result` is re-derived from the outcome exactly as `setOutcome` does, and
 *   no score, badge or streak is awarded: the round already counted once.
 * - Judge decisions and sent speeches come back under their own generated
 *   `id` (`clientId`), after `isValidJudgeDecisionRecord` /
 *   `isValidSpeechSendLogEntry` and the same size caps as
 *   `PUT /api/judge-decisions/[decisionId]` and
 *   `PUT /api/speech-send-log/[entryId]`. One whose id the caller already has
 *   is skipped. Their tools adopt entries only the account holds on the next
 *   page load, as word-count rounds do.
 * - Tool data (the `toolRecords` object of **Export all as JSON**: synced
 *   records per `saved_tool_records` collection) comes back under each
 *   record's own id (`TOOL_RECORD_COLLECTIONS[].idField`), through the same
 *   `isSyncableToolRecord` check and `MAX_TOOL_RECORD_BYTES` cap as
 *   `PUT /api/tool-records/[collection]`, after the collection's `redact`
 *   (what the client strips before every push). A collection no longer in the
 *   allowlist is skipped whole. One `SELECT` finds the ids the caller already
 *   has and the inserts go out through `db.batch()`, so a restore of thousands
 *   of records spends a handful of D1 queries, not one per record. The tool
 *   record sync adopts records only the account holds on its next merge
 *   (page load, refocus after the TTL, or **Sync now**). Skips are reported
 *   one line per collection and reason, not per record.
 * - "More saved work" (the `moreSavedWork` object of **Export all as JSON**
 *   or of one row's **Export**) comes back for the tables in
 *   {@link RESTORABLE_SQL_TOOLS} — briefings, quick cards, flashcard decks,
 *   flashcards, strategies, outcome charts, topic sprints, best-card
 *   comments, opponent personas, coach materials and tournament results — under each record's own
 *   id, through the same validators and size caps as their `PUT` routes
 *   (`/api/round-pairings`, `/api/quick-cards`, `/api/learn-decks`,
 *   `/api/learn-cards`, `/api/strategy-recommendations`,
 *   `/api/counsel-panel-assessments`, `/api/sprint-sessions`,
 *   `/api/daily-best-card-comments`, `/api/custom-opponent-personas`,
 *   `/api/coach-materials`, `/api/tournament-results`), in batches like tool data. Their stores adopt
 *   records only the account holds on their next load. A persona always comes
 *   back private (`shared: false`), so a restore never republishes one to the
 *   team list. A coach material's earlier versions (its export row's
 *   `versions`) come back with it, through `PUT /api/coach-material-versions`'
 *   checks, and also fill gaps under a material still in the account.
 * - Account settings (the `settings` object of **Export all as JSON**) fill
 *   in only the settings the account has no value for, through
 *   `PUT /api/settings`' validators (`restoreOwnSettings` in
 *   `saved-data-settings.ts`); an editor or flow editor settings map gains
 *   only the keys it lacks.
 *
 * @module lib/saved-data/saved-data-restore
 */

import { and, eq, or } from "drizzle-orm";
import {
  deriveFlowLabel,
  deriveRoundLabel,
  isValidFlow,
  isValidRound,
  isValidRoundPairingRecord,
  isValidStrategyRecommendationRecord,
  MAX_SAVED_FLOW_BYTES,
  MAX_SAVED_ROUND_BYTES,
  MAX_SAVED_ROUND_PAIRING_BYTES,
  MAX_SAVED_STRATEGY_RECOMMENDATION_BYTES,
} from "@debate-ai/round";
import {
  isValidCounselPanelAssessmentRecord,
  isValidDrillSetRecord,
  isValidJudgeDecisionRecord,
  isValidWordCountRoundRecord,
  MAX_SAVED_COUNSEL_PANEL_ASSESSMENT_BYTES,
  MAX_SAVED_DRILL_SET_BYTES,
  MAX_SAVED_JUDGE_DECISION_BYTES,
  MAX_SAVED_WORD_COUNT_ROUND_BYTES,
} from "@debate-ai/practice-rounds";
import {
  isValidLearnCardRecord,
  isValidLearnDeckRecord,
  isValidQuickCardRecord,
  isValidSpeechSendLogEntry,
  MAX_SAVED_LEARN_CARD_BYTES,
  MAX_SAVED_LEARN_DECK_BYTES,
  MAX_SAVED_QUICK_CARD_BYTES,
  MAX_SAVED_SPEECH_SEND_LOG_BYTES,
} from "@debate-ai/editor/engine";
import { isValidDebateVsBotRecord, MAX_SAVED_PRACTICE_DEBATE_BYTES, resolveResultStatus } from "@debate-ai/practice-vs-ai/backend";
import { isValidDailyBestCardComment, MAX_SAVED_DAILY_BEST_CARD_COMMENT_BYTES } from "@debate-ai/community";
import { isValidTournamentResultRecord, MAX_SAVED_TOURNAMENT_RESULT_BYTES } from "@debate-ai/rankings/src/state/savedTournamentResults";
import { normalizeFormat } from "@debate-ai/reason-docs/lib/debate-editor/format";
import { findToolRecordCollection, isSyncableToolRecord, MAX_TOOL_RECORD_BYTES, toolRecordId } from "@debate-ai/research-evidence/src/account-sync/toolRecordCollections";
import { isValidSprintSession, MAX_SAVED_SPRINT_SESSION_BYTES } from "@debate-ai/team-collaboration";
import {
  isValidCoachMaterialRecord,
  isValidCoachMaterialVersionRecord,
  isValidSavedCustomOpponentPersona,
  MAX_SAVED_COACH_MATERIAL_BYTES,
  MAX_SAVED_COACH_MATERIAL_VERSION_BYTES,
  MAX_SAVED_CUSTOM_OPPONENT_PERSONA_BYTES,
  MAX_VERSIONS_PER_MATERIAL,
  type CoachMaterialVersion,
} from "@debate-ai/speech-writer";
import type { getDBFromContext } from "@/lib/database/context";
import { chunkStatements } from "@/lib/database/query-budget";
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { ensureDocumentColumns, fileStatColumns } from "@/lib/file-stats/columns";
import {
  documents,
  savedCoachMaterials,
  savedCoachMaterialVersions,
  savedCounselPanelAssessments,
  savedCustomOpponentPersonas,
  savedDailyBestCardComments,
  practiceVsAiDebates,
  savedDrillSets,
  savedFlows,
  savedJudgeDecisions,
  savedLearnCards,
  savedLearnDecks,
  savedQuickCards,
  savedRoundPairings,
  savedRounds,
  savedSpeechSendLog,
  savedSprintSessions,
  savedStrategyRecommendations,
  savedToolRecords,
  savedTournamentResults,
  savedWordCountRounds,
} from "../database/schema";
import { SAVED_SQL_TOOLS } from "./saved-data";
import { REBUTTAL_DRILLS_KEY, REBUTTAL_DRILLS_TOOL } from "./saved-rebuttal-drills";
import { TOPIC_NOTES_KEY, TOPIC_NOTES_TOOL } from "./saved-topic-notes";
import { isPracticeListingKey, PRACTICE_LISTING_LABELS } from "./saved-practice-listings";
import { PRACTICE_CHALLENGES_KEY, PRACTICE_CHALLENGES_LABEL } from "./saved-practice-challenges";
import { JUDGE_HIRE_REQUESTS_KEY, JUDGE_HIRE_REQUESTS_LABEL } from "./saved-judge-hires";
import { REBUTTAL_REDOS_KEY, REBUTTAL_REDOS_LABEL } from "./saved-rebuttal-redos";
import { GROUP_LESSONS_KEY, GROUP_LESSONS_LABEL, GROUP_LESSONS_RESTORE_REASON } from "./saved-group-lessons";
import { isTopicBoardKey, TOPIC_BOARD_LABELS } from "./saved-topic-signups";
import { hasPredictionData, PREDICTIONS_KEY } from "./saved-predictions";
import { NOTIFICATIONS_KEY } from "./saved-notifications";
import { CONTACTS_KEY, hasContactData } from "./saved-contacts";
import { FILE_MARKET_KEY, hasFileMarketData } from "./saved-file-market";
import { restoreDocumentPublication } from "./saved-document-publications";
import { ITEM_KINDS, type ItemKind } from "./saved-data-items";
import { toolRecordStoredTitleColumns } from "./saved-tool-record-items";
import { restoreOwnSettings } from "./saved-data-settings";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** Largest export file the restore route reads, in characters of JSON. */
export const MAX_RESTORE_FILE_CHARS = 20_000_000;

/** Most items one restore writes; a bulk export holds at most 1000 per kind. */
export const MAX_RESTORE_ITEMS = 4000;

/** Largest document `content` a restore writes, in characters. */
export const MAX_RESTORE_DOC_CHARS = 5_000_000;

/** Most tool-data records one restore writes; matches what one bulk export carries. */
export const MAX_RESTORE_TOOL_RECORDS = 5000;

/** Most "More saved work" rows one restore file may carry, across every table. */
export const MAX_RESTORE_SQL_TOOL_ROWS = 10_000;

/** One table's rows read out of an export file's `moreSavedWork`, before validation. */
export interface SqlToolGroup {
  /** The `SAVED_SQL_TOOLS` key (`quickCards`, `learnDecks`, …), unchecked. */
  key: string;
  rows: unknown[];
}

/** One collection's records read out of an export file's `toolRecords`, before validation. */
export interface ToolRecordGroup {
  collection: string;
  records: unknown[];
}

/** One item read out of an export file, before validation. */
export interface RestoreEntry {
  kind: ItemKind;
  /** The exported document: `{ kind, id, title, createdAt, updatedAt, ... }`. */
  doc: Record<string, unknown>;
}

export type ParsedRestoreFile =
  | {
      ok: true;
      entries: RestoreEntry[];
      toolRecords: ToolRecordGroup[];
      moreSavedWork: SqlToolGroup[];
      /** The archive's `settings` object, unchecked; `null` when the file has none. */
      settings: Record<string, unknown> | null;
    }
  | { ok: false; error: string };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const isKind = (value: unknown): value is ItemKind => typeof value === "string" && (ITEM_KINDS as readonly string[]).includes(value);

/**
 * Splits a parsed export file into items. Accepts a single-item export
 * (`{ kind, id, ... }`) or a bulk archive (`{ exportedAt, docs: [...], ... }`);
 * anything else is an error the user can act on.
 */
export function parseRestoreFile(value: unknown): ParsedRestoreFile {
  if (!isRecord(value)) return { ok: false, error: "This isn't a Debate AI export file." };
  if (isKind(value.kind)) return { ok: true, entries: [{ kind: value.kind, doc: value }], toolRecords: [], moreSavedWork: [], settings: null };
  if (typeof value.exportedAt !== "string") return { ok: false, error: "This isn't a Debate AI export file." };
  const entries: RestoreEntry[] = [];
  for (const kind of ITEM_KINDS) {
    const list = value[kind];
    if (list === undefined) continue;
    if (!Array.isArray(list)) return { ok: false, error: `The export's "${kind}" list is malformed.` };
    for (const doc of list) if (isRecord(doc)) entries.push({ kind, doc });
  }
  const toolRecords: ToolRecordGroup[] = [];
  if (value.toolRecords !== undefined) {
    if (!isRecord(value.toolRecords)) return { ok: false, error: 'The export\'s "toolRecords" list is malformed.' };
    for (const [collection, records] of Object.entries(value.toolRecords)) {
      if (!Array.isArray(records)) return { ok: false, error: `The export's "toolRecords.${collection}" list is malformed.` };
      if (records.length > 0) toolRecords.push({ collection, records });
    }
  }
  const moreSavedWork: SqlToolGroup[] = [];
  if (value.moreSavedWork !== undefined) {
    if (!isRecord(value.moreSavedWork)) return { ok: false, error: 'The export\'s "moreSavedWork" list is malformed.' };
    for (const [key, rows] of Object.entries(value.moreSavedWork)) {
      if (!Array.isArray(rows)) return { ok: false, error: `The export's "moreSavedWork.${key}" list is malformed.` };
      if (rows.length > 0) moreSavedWork.push({ key, rows });
    }
  }
  let settings: Record<string, unknown> | null = null;
  if (value.settings !== undefined && value.settings !== null) {
    if (!isRecord(value.settings)) return { ok: false, error: 'The export\'s "settings" object is malformed.' };
    if (Object.keys(value.settings).length > 0) settings = value.settings;
  }
  const toolRecordCount = toolRecords.reduce((sum, group) => sum + group.records.length, 0);
  const sqlToolRowCount = moreSavedWork.reduce((sum, group) => sum + group.rows.length, 0);
  if (entries.length === 0 && toolRecordCount === 0 && sqlToolRowCount === 0 && settings === null) {
    // Online debates (`onlineDebates`, `saved-online-debates.ts`) are exported but never written back.
    const onlineDebates = value.onlineDebates;
    if (Array.isArray(onlineDebates) && onlineDebates.length > 0) {
      return { ok: false, error: "Online debates can't be restored; they stay in the file." };
    }
    // Prediction Markets bets and wallet (`predictions`, `saved-predictions.ts`) are exported but never written back.
    if (hasPredictionData(value[PREDICTIONS_KEY])) {
      return { ok: false, error: "Prediction bets and points can't be restored; they stay in the file." };
    }
    // Account notifications (`notifications`, `saved-notifications.ts`) are exported but never written back.
    const notices = value[NOTIFICATIONS_KEY];
    if (Array.isArray(notices) && notices.length > 0) {
      return { ok: false, error: "Notifications can't be restored; they stay in the file." };
    }
    // Contacts, requests, blocks and groups (`contacts`, `saved-contacts.ts`) are exported but never written back.
    if (hasContactData(value[CONTACTS_KEY])) {
      return { ok: false, error: "Contacts can't be restored; send the requests again from Contacts. They stay in the file." };
    }
    // The file market wallet, ledger, listings, purchases, publishers, subscriptions and referral program (`fileMarket`, `saved-file-market.ts`) are exported but never written back.
    if (hasFileMarketData(value[FILE_MARKET_KEY])) {
      return { ok: false, error: "File market balances, purchases, publishers, subscriptions and referrals can't be restored; they stay in the file." };
    }
    return { ok: false, error: "This export file has nothing to restore." };
  }
  if (entries.length > MAX_RESTORE_ITEMS) return { ok: false, error: `This export has more than ${MAX_RESTORE_ITEMS} items; restore it in smaller files.` };
  if (toolRecordCount > MAX_RESTORE_TOOL_RECORDS) return { ok: false, error: `This export has more than ${MAX_RESTORE_TOOL_RECORDS} tool data records; restore it in smaller files.` };
  if (sqlToolRowCount > MAX_RESTORE_SQL_TOOL_ROWS) return { ok: false, error: `This export has more than ${MAX_RESTORE_SQL_TOOL_ROWS} saved work rows; restore it in smaller files.` };
  return { ok: true, entries, toolRecords, moreSavedWork, settings };
}

export interface RestoreSkip {
  /**
   * The work kind, `"toolRecords"` for a line summarizing one tool's skipped
   * records, or `"moreSavedWork"` for one summarizing a "More saved work"
   * table's skipped rows, or `"settings"` for one account setting left alone.
   */
  kind: ItemKind | "toolRecords" | "moreSavedWork" | "settings";
  title: string;
  reason: string;
}

export interface RestoreReport {
  /** Rows written, per kind. */
  restored: Record<ItemKind, number>;
  /** Tool-data records written, across every collection. */
  restoredToolRecords: number;
  /**
   * "More saved work" rows written, per `SAVED_SQL_TOOLS` key, plus
   * `coachMaterialVersions` for coach materials' earlier versions; only keys
   * with at least one row.
   */
  restoredMoreSavedWork: Record<string, number>;
  /** Labels of the account settings filled in ("Color theme", "Editor settings"…), in Settings order. */
  restoredSettings: string[];
  /** Items left alone, with why — already in the account, invalid, too large, unsupported. */
  skipped: RestoreSkip[];
}

const titleOf = (doc: Record<string, unknown>, fallback: string) => (typeof doc.title === "string" && doc.title.trim() ? doc.title.trim() : fallback);

/** The export's `createdAt`, or `now` when it is missing or not a date. */
const createdAtOf = (doc: Record<string, unknown>, now: Date) => {
  const at = typeof doc.createdAt === "string" ? new Date(doc.createdAt) : null;
  return at && !Number.isNaN(at.getTime()) && at.getTime() > 0 ? at : now;
};

type Outcome = { restored: true } | { restored: false; reason: string };

async function restoreFlow(db: AccountDB, userId: string, doc: Record<string, unknown>, now: Date): Promise<Outcome> {
  const flow = doc.data;
  if (!isValidFlow(flow)) return { restored: false, reason: "Not a valid flow." };
  const data = JSON.stringify(flow);
  if (data.length > MAX_SAVED_FLOW_BYTES) return { restored: false, reason: "Too large to save to your account." };
  const [existing] = await db.select({ id: savedFlows.id }).from(savedFlows).where(and(eq(savedFlows.userId, userId), eq(savedFlows.clientId, flow.id))).limit(1);
  if (existing) return { restored: false, reason: "Already in your account." };
  await db.insert(savedFlows).values({ userId, clientId: flow.id, label: deriveFlowLabel(flow), data, createdAt: createdAtOf(doc, now), updatedAt: now });
  return { restored: true };
}

async function restoreRound(db: AccountDB, userId: string, doc: Record<string, unknown>, now: Date): Promise<Outcome> {
  const round = doc.data;
  if (!isValidRound(round)) return { restored: false, reason: "Not a valid round." };
  const data = JSON.stringify(round);
  if (data.length > MAX_SAVED_ROUND_BYTES) return { restored: false, reason: "Too large to save to your account." };
  const [existing] = await db.select({ id: savedRounds.id }).from(savedRounds).where(and(eq(savedRounds.userId, userId), eq(savedRounds.clientId, round.id))).limit(1);
  if (existing) return { restored: false, reason: "Already in your account." };
  await db.insert(savedRounds).values({ userId, clientId: round.id, label: deriveRoundLabel(round), data, createdAt: createdAtOf(doc, now), updatedAt: now });
  return { restored: true };
}

async function restoreWordCountRound(db: AccountDB, userId: string, doc: Record<string, unknown>, now: Date): Promise<Outcome> {
  const record = doc.data;
  if (!isValidWordCountRoundRecord(record)) return { restored: false, reason: "Not a valid word-count round." };
  const data = JSON.stringify(record);
  if (data.length > MAX_SAVED_WORD_COUNT_ROUND_BYTES) return { restored: false, reason: "Too large to save to your account." };
  const [existing] = await db
    .select({ id: savedWordCountRounds.id })
    .from(savedWordCountRounds)
    .where(and(eq(savedWordCountRounds.userId, userId), eq(savedWordCountRounds.clientId, record.roundId)))
    .limit(1);
  if (existing) return { restored: false, reason: "Already in your account." };
  await db.insert(savedWordCountRounds).values({ userId, clientId: record.roundId, data, createdAt: createdAtOf(doc, now), updatedAt: now });
  return { restored: true };
}

async function restoreDrillSet(db: AccountDB, userId: string, doc: Record<string, unknown>, now: Date): Promise<Outcome> {
  const record = doc.data;
  if (!isValidDrillSetRecord(record)) return { restored: false, reason: "Not a valid drill set." };
  const data = JSON.stringify(record);
  if (data.length > MAX_SAVED_DRILL_SET_BYTES) return { restored: false, reason: "Too large to save to your account." };
  const [existing] = await db
    .select({ id: savedDrillSets.id })
    .from(savedDrillSets)
    .where(and(eq(savedDrillSets.userId, userId), eq(savedDrillSets.clientId, record.roundId)))
    .limit(1);
  if (existing) return { restored: false, reason: "Already in your account." };
  await db.insert(savedDrillSets).values({ userId, clientId: record.roundId, data, createdAt: createdAtOf(doc, now), updatedAt: now });
  return { restored: true };
}

async function restorePracticeRound(db: AccountDB, userId: string, email: string, doc: Record<string, unknown>, now: Date): Promise<Outcome> {
  const record = doc.data;
  if (!isValidDebateVsBotRecord(record)) return { restored: false, reason: "Not a valid practice debate." };
  const outcome = record.outcome ?? "";
  // A `savedDocId` names a file in the exporting account, so it never travels.
  const { savedDocId: _savedDocId, ...portable } = record;
  const stored = { ...portable, email, outcome: outcome || undefined };
  const data = JSON.stringify(stored);
  if (data.length > MAX_SAVED_PRACTICE_DEBATE_BYTES) return { restored: false, reason: "Too large to save to your account." };
  const startedAt = new Date(record.createdAt * 1000);
  const mine = eq(practiceVsAiDebates.userId, userId);
  const sameId = typeof doc.id === "number" && Number.isInteger(doc.id) ? and(mine, eq(practiceVsAiDebates.id, doc.id)) : undefined;
  const sameRound = and(mine, eq(practiceVsAiDebates.topic, record.topic), eq(practiceVsAiDebates.botName, record.botName), eq(practiceVsAiDebates.createdAt, startedAt));
  const [existing] = await db
    .select({ id: practiceVsAiDebates.id })
    .from(practiceVsAiDebates)
    .where(sameId ? or(sameId, sameRound) : sameRound)
    .limit(1);
  if (existing) return { restored: false, reason: "Already in your account." };
  await db.insert(practiceVsAiDebates).values({
    userId,
    email,
    botName: record.botName,
    topic: record.topic,
    outcome,
    // Same derivation as the store's `setOutcome`, so a forged `result` can't stick.
    result: !outcome ? "pending" : outcome === "User conceded" ? "loss" : resolveResultStatus(outcome),
    data,
    createdAt: startedAt,
    updatedAt: now,
  });
  return { restored: true };
}

async function restoreJudgeDecision(db: AccountDB, userId: string, doc: Record<string, unknown>, now: Date): Promise<Outcome> {
  const record = doc.data;
  if (!isValidJudgeDecisionRecord(record)) return { restored: false, reason: "Not a valid judge decision." };
  const data = JSON.stringify(record);
  if (data.length > MAX_SAVED_JUDGE_DECISION_BYTES) return { restored: false, reason: "Too large to save to your account." };
  const [existing] = await db
    .select({ id: savedJudgeDecisions.id })
    .from(savedJudgeDecisions)
    .where(and(eq(savedJudgeDecisions.userId, userId), eq(savedJudgeDecisions.clientId, record.id)))
    .limit(1);
  if (existing) return { restored: false, reason: "Already in your account." };
  await db.insert(savedJudgeDecisions).values({ userId, clientId: record.id, roundId: record.roundId, data, createdAt: createdAtOf(doc, now), updatedAt: now });
  return { restored: true };
}

async function restoreSpeechSend(db: AccountDB, userId: string, doc: Record<string, unknown>, now: Date): Promise<Outcome> {
  const entry = doc.data;
  if (!isValidSpeechSendLogEntry(entry)) return { restored: false, reason: "Not a valid sent speech." };
  const data = JSON.stringify(entry);
  if (data.length > MAX_SAVED_SPEECH_SEND_LOG_BYTES) return { restored: false, reason: "Too large to save to your account." };
  const [existing] = await db
    .select({ id: savedSpeechSendLog.id })
    .from(savedSpeechSendLog)
    .where(and(eq(savedSpeechSendLog.userId, userId), eq(savedSpeechSendLog.clientId, entry.id)))
    .limit(1);
  if (existing) return { restored: false, reason: "Already in your account." };
  await db.insert(savedSpeechSendLog).values({ userId, clientId: entry.id, data, createdAt: createdAtOf(doc, now), updatedAt: now });
  return { restored: true };
}

async function restoreDoc(
  db: AccountDB,
  userId: string,
  doc: Record<string, unknown>,
  now: Date,
  author: string | null,
  notes: RestoreSkip[],
): Promise<Outcome> {
  if (typeof doc.content !== "string") return { restored: false, reason: "Not a valid document." };
  if (doc.content.length > MAX_RESTORE_DOC_CHARS) return { restored: false, reason: "Too large to save to your account." };
  if (typeof doc.id === "number" && Number.isInteger(doc.id)) {
    const [existing] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.id, doc.id), eq(documents.userId, userId)))
      .limit(1);
    if (existing) return { restored: false, reason: "Already in your account." };
  }
  // Narrowed, never trusted: `format` decides whether a reader gunzips the column.
  const format = normalizeFormat(doc.format);
  const title = titleOf(doc, "Untitled").slice(0, 500);
  const [created] = await db
    .insert(documents)
    .values({
      title,
      content: doc.content,
      format,
      userId,
      parentId: null,
      isFolder: false,
      author,
      createdAt: createdAtOf(doc, now),
      updatedAt: now,
      ...(await fileStatColumns(doc.content, format)),
    })
    .returning({ id: documents.id });
  // Its publication details come back with it; a publisher the caller doesn't run stays in the file.
  if (created && doc.publication !== undefined) {
    const publication = await restoreDocumentPublication(db, userId, created.id, doc.publication, now);
    if (publication.leftOut) notes.push({ kind: "docs", title: `${title} (publication details)`, reason: publication.leftOut });
  }
  return { restored: true };
}

/** `"3 records"` / `"1 record"`. */
const recordCount = (n: number) => `${n} ${n === 1 ? "record" : "records"}`;

/**
 * Adds back the tool-data records the caller's account no longer holds.
 * Insert-only like the rest of the restore: a record whose id is still in the
 * account is skipped, never overwritten.
 */
export async function restoreOwnToolRecords(
  db: AccountDB,
  userId: string,
  groups: readonly ToolRecordGroup[],
  now = new Date(),
): Promise<{ restored: number; skipped: RestoreSkip[] }> {
  const skipped: RestoreSkip[] = [];
  const skip = (title: string, n: number, why: string) => {
    if (n > 0) skipped.push({ kind: "toolRecords", title: `${title} · ${recordCount(n)}`, reason: why });
  };
  if (groups.length === 0) return { restored: 0, skipped };

  // `title` and `title_version` are newer than the table; a database the migration hasn't reached gets it here.
  await ensureTableColumns(db, savedToolRecords);
  const held = new Set<string>();
  const existing: Array<{ collection: string; clientId: string }> = await db
    .select({ collection: savedToolRecords.collection, clientId: savedToolRecords.clientId })
    .from(savedToolRecords)
    .where(eq(savedToolRecords.userId, userId));
  for (const row of existing) held.add(`${row.collection}\u0000${row.clientId}`);

  const values: Array<typeof savedToolRecords.$inferInsert> = [];
  for (const { collection: key, records: list } of groups) {
    const collection = findToolRecordCollection(key);
    if (!collection) {
      skip(key, list.length, "This tool no longer saves to your account.");
      continue;
    }
    let invalid = 0;
    let tooLarge = 0;
    let already = 0;
    for (const raw of list) {
      // The same `redact` the client applies before every push, so a
      // hand-edited file can't put fields in the account (a File Sources
      // password, say) that a device would never have uploaded.
      const record = collection.redact && isSyncableToolRecord(collection, raw) ? collection.redact(raw) : raw;
      if (!isSyncableToolRecord(collection, record)) {
        invalid += 1;
        continue;
      }
      const data = JSON.stringify(record);
      if (data.length > MAX_TOOL_RECORD_BYTES) {
        tooLarge += 1;
        continue;
      }
      const clientId = toolRecordId(collection, record) as string;
      const heldKey = `${key}\u0000${clientId}`;
      if (held.has(heldKey)) {
        already += 1;
        continue;
      }
      // Marked as held so a second copy of the same id in this file is
      // reported as already restored rather than colliding mid-batch.
      held.add(heldKey);
      values.push({ userId, collection: key, clientId, data, ...toolRecordStoredTitleColumns(key, data, clientId), createdAt: now, updatedAt: now });
    }
    skip(collection.label, already, "Already in your account.");
    skip(collection.label, invalid, `Not valid ${collection.label} records.`);
    skip(collection.label, tooLarge, "Too large to save to your account.");
  }

  // `onConflictDoNothing` keeps a record another tab synced since the SELECT
  // above, rather than failing the batch on the unique key.
  const inserts = values.map((row) => db.insert(savedToolRecords).values(row).onConflictDoNothing());
  for (const batch of chunkStatements(inserts)) await db.batch(batch);
  return { restored: values.length, skipped };
}

/** A row a "More saved work" restore writes; every restorable table has these columns. */
interface SqlToolRow {
  userId: string;
  clientId: string;
  data: string;
  createdAt: Date;
  updatedAt: Date;
}

/** How one "More saved work" table is restored: the checks its own `PUT` route runs, and its reads and writes. */
interface RestorableSqlTool {
  /** Plural noun for skip lines ("quick cards"). */
  noun: string;
  /** The record's own id, which is the row's `client_id`; null when the record isn't valid for this table. */
  idOf: (record: unknown) => string | null;
  maxBytes: number;
  /**
   * The record as it is saved, for a table that must not take every field
   * back as exported (a persona's `shared` flag). Runs after `idOf`, before
   * the byte cap. Absent means the record is saved as it is.
   */
  prepare?: (record: Record<string, unknown>) => Record<string, unknown>;
  heldIds: (db: AccountDB, userId: string) => Promise<string[]>;
  /**
   * One `INSERT … ON CONFLICT DO NOTHING` statement, sent later in a
   * `db.batch()`. `record` is the validated record, for a table whose `PUT`
   * route also copies a field into its own column (a strategy's `matchupId`,
   * an outcome chart's `roundId`).
   */
  insert: (db: AccountDB, row: SqlToolRow, record: Record<string, unknown>) => unknown;
}

/**
 * The "More saved work" tables (`SAVED_SQL_TOOLS` keys) that **Restore from
 * export…** writes back. All of them are `(user_id, client_id)` record stores
 * whose tool merges "the account can fill gaps" on load
 * (`useRoundPairings`' account merge adopts a pairing only the account holds,
 * `QuickCardsStore.mergeRemote`, the Learn store's account merge,
 * `useStrategyRecommendations` / `useCounselPanelAssessments`, which adopt a
 * record whose id the device lacks, and `useSprintSessionsSync` /
 * `useDailyBestCardComments`, which only ever fill gaps since a session or a
 * comment is never edited once saved), so an insert-only restore can't fight
 * a device. Strategies, outcome charts, topic sprints and best-card comments
 * also copy one field of the record into a column (`matchup_id`, `round_id`,
 * `topic`, `day_key`), as their `PUT` routes do. Opponent personas
 * (`useCustomOpponentPersonaLibrary` adopts an entry only the account holds)
 * come back private: `prepare` clears the record's `shared` flag and the
 * `shared` column is written false, since restoring it would republish a
 * persona to every user's "shared by your team" list. Coach materials
 * (`useCoachMaterialsSync` adopts a material, and a version, only the account
 * holds) come back with their earlier versions: see
 * {@link restoreCoachMaterialVersions}.
 */
export const RESTORABLE_SQL_TOOLS: Readonly<Record<string, RestorableSqlTool>> = {
  roundPairings: {
    noun: "briefings",
    // The pairing's `roundId` is its row's `client_id`, as `PUT /api/round-pairings/[pairingId]` requires.
    idOf: (record) => (isValidRoundPairingRecord(record) ? record.roundId : null),
    maxBytes: MAX_SAVED_ROUND_PAIRING_BYTES,
    heldIds: async (db, userId) =>
      (await db.select({ clientId: savedRoundPairings.clientId }).from(savedRoundPairings).where(eq(savedRoundPairings.userId, userId))).map(
        (row: { clientId: string }) => row.clientId,
      ),
    insert: (db, row) => db.insert(savedRoundPairings).values(row).onConflictDoNothing(),
  },
  quickCards: {
    noun: "quick cards",
    idOf: (record) => (isValidQuickCardRecord(record) ? record.id : null),
    maxBytes: MAX_SAVED_QUICK_CARD_BYTES,
    heldIds: async (db, userId) =>
      (await db.select({ clientId: savedQuickCards.clientId }).from(savedQuickCards).where(eq(savedQuickCards.userId, userId))).map(
        (row: { clientId: string }) => row.clientId,
      ),
    insert: (db, row) => db.insert(savedQuickCards).values(row).onConflictDoNothing(),
  },
  learnDecks: {
    noun: "flashcard decks",
    idOf: (record) => (isValidLearnDeckRecord(record) ? record.deckId : null),
    maxBytes: MAX_SAVED_LEARN_DECK_BYTES,
    heldIds: async (db, userId) =>
      (await db.select({ clientId: savedLearnDecks.clientId }).from(savedLearnDecks).where(eq(savedLearnDecks.userId, userId))).map(
        (row: { clientId: string }) => row.clientId,
      ),
    insert: (db, row) => db.insert(savedLearnDecks).values(row).onConflictDoNothing(),
  },
  learnCards: {
    noun: "flashcards",
    idOf: (record) => (isValidLearnCardRecord(record) ? record.id : null),
    maxBytes: MAX_SAVED_LEARN_CARD_BYTES,
    heldIds: async (db, userId) =>
      (await db.select({ clientId: savedLearnCards.clientId }).from(savedLearnCards).where(eq(savedLearnCards.userId, userId))).map(
        (row: { clientId: string }) => row.clientId,
      ),
    insert: (db, row) => db.insert(savedLearnCards).values(row).onConflictDoNothing(),
  },
  strategyRecommendations: {
    noun: "strategies",
    // Keyed by the recommendation's own `id`, as `PUT /api/strategy-recommendations/[recommendationId]` requires.
    idOf: (record) => (isValidStrategyRecommendationRecord(record) ? record.id : null),
    maxBytes: MAX_SAVED_STRATEGY_RECOMMENDATION_BYTES,
    heldIds: async (db, userId) =>
      (
        await db
          .select({ clientId: savedStrategyRecommendations.clientId })
          .from(savedStrategyRecommendations)
          .where(eq(savedStrategyRecommendations.userId, userId))
      ).map((row: { clientId: string }) => row.clientId),
    // The route fills `matchup_id` from the record; so does the restore.
    insert: (db, row, record) =>
      db
        .insert(savedStrategyRecommendations)
        .values({ ...row, matchupId: String(record.matchupId) })
        .onConflictDoNothing(),
  },
  counselPanelAssessments: {
    noun: "outcome charts",
    // Keyed by the assessment's own `id`, as `PUT /api/counsel-panel-assessments/[assessmentId]` requires.
    idOf: (record) => (isValidCounselPanelAssessmentRecord(record) ? record.id : null),
    maxBytes: MAX_SAVED_COUNSEL_PANEL_ASSESSMENT_BYTES,
    heldIds: async (db, userId) =>
      (
        await db
          .select({ clientId: savedCounselPanelAssessments.clientId })
          .from(savedCounselPanelAssessments)
          .where(eq(savedCounselPanelAssessments.userId, userId))
      ).map((row: { clientId: string }) => row.clientId),
    // The route fills `round_id` from the record; so does the restore.
    insert: (db, row, record) =>
      db
        .insert(savedCounselPanelAssessments)
        .values({ ...row, roundId: String(record.roundId) })
        .onConflictDoNothing(),
  },
  sprintSessions: {
    noun: "topic sprints",
    // Keyed by the session's own `id`, as `PUT /api/sprint-sessions/[sessionId]` requires.
    idOf: (record) => (isValidSprintSession(record) ? record.id : null),
    maxBytes: MAX_SAVED_SPRINT_SESSION_BYTES,
    heldIds: async (db, userId) =>
      (await db.select({ clientId: savedSprintSessions.clientId }).from(savedSprintSessions).where(eq(savedSprintSessions.userId, userId))).map(
        (row: { clientId: string }) => row.clientId,
      ),
    // The route fills `topic` from the record; so does the restore.
    insert: (db, row, record) =>
      db
        .insert(savedSprintSessions)
        .values({ ...row, topic: String(record.topic) })
        .onConflictDoNothing(),
  },
  dailyBestCardComments: {
    noun: "best-card comments",
    // Keyed by the comment's own `id`, as `PUT /api/daily-best-card-comments/[commentId]` requires.
    idOf: (record) => (isValidDailyBestCardComment(record) ? record.id : null),
    maxBytes: MAX_SAVED_DAILY_BEST_CARD_COMMENT_BYTES,
    heldIds: async (db, userId) =>
      (
        await db
          .select({ clientId: savedDailyBestCardComments.clientId })
          .from(savedDailyBestCardComments)
          .where(eq(savedDailyBestCardComments.userId, userId))
      ).map((row: { clientId: string }) => row.clientId),
    // The route fills `day_key` from the record; so does the restore.
    insert: (db, row, record) =>
      db
        .insert(savedDailyBestCardComments)
        .values({ ...row, dayKey: String(record.dayKey) })
        .onConflictDoNothing(),
  },
  customOpponentPersonas: {
    noun: "opponent personas",
    // Keyed by the entry's own `id`, as `PUT /api/custom-opponent-personas/[id]` requires.
    idOf: (record) => (isValidSavedCustomOpponentPersona(record) ? record.id : null),
    maxBytes: MAX_SAVED_CUSTOM_OPPONENT_PERSONA_BYTES,
    // Never republish: a restored persona is private until its owner shares it again.
    prepare: (record) => ({ ...record, shared: false }),
    heldIds: async (db, userId) =>
      (
        await db
          .select({ clientId: savedCustomOpponentPersonas.clientId })
          .from(savedCustomOpponentPersonas)
          .where(eq(savedCustomOpponentPersonas.userId, userId))
      ).map((row: { clientId: string }) => row.clientId),
    // The route copies `shared` into its own column; a restore always writes it false.
    insert: (db, row) => db.insert(savedCustomOpponentPersonas).values({ ...row, shared: false }).onConflictDoNothing(),
  },
  coachMaterials: {
    noun: "coach materials",
    // Keyed by the material's own `id`, as `PUT /api/coach-materials/[materialId]` requires.
    idOf: (record) => (isValidCoachMaterialRecord(record) ? record.id : null),
    maxBytes: MAX_SAVED_COACH_MATERIAL_BYTES,
    heldIds: async (db, userId) =>
      (await db.select({ clientId: savedCoachMaterials.clientId }).from(savedCoachMaterials).where(eq(savedCoachMaterials.userId, userId))).map(
        (row: { clientId: string }) => row.clientId,
      ),
    insert: (db, row) => db.insert(savedCoachMaterials).values(row).onConflictDoNothing(),
  },
  tournamentResults: {
    noun: "tournament results",
    // Keyed by the result's own `id`, as `PUT /api/tournament-results/[resultId]` requires.
    idOf: (record) => (isValidTournamentResultRecord(record) ? record.id : null),
    maxBytes: MAX_SAVED_TOURNAMENT_RESULT_BYTES,
    heldIds: async (db, userId) =>
      (
        await db
          .select({ clientId: savedTournamentResults.clientId })
          .from(savedTournamentResults)
          .where(eq(savedTournamentResults.userId, userId))
      ).map((row: { clientId: string }) => row.clientId),
    insert: (db, row) => db.insert(savedTournamentResults).values(row).onConflictDoNothing(),
  },
};

/** Key and label of coach materials' earlier versions in a restore report. */
export const COACH_MATERIAL_VERSIONS_KEY = "coachMaterialVersions";
const COACH_MATERIAL_VERSIONS_LABEL = "Coach material versions";

/** One exported coach material whose earlier versions may come back: it is in the account, or is being restored. */
interface VersionedMaterial {
  materialId: string;
  /** The export row's `versions`, unchecked. */
  versions: unknown;
}

/**
 * Builds the inserts for coach materials' earlier versions (each export row's
 * `versions`, see `attachCoachMaterialVersions`). A version must pass
 * `isValidCoachMaterialVersionRecord`, belong to the material it was exported
 * with (`materialId`), and fit `MAX_SAVED_COACH_MATERIAL_VERSION_BYTES`, as
 * `PUT /api/coach-material-versions/[versionId]` requires; it comes back under
 * its own id with `material_id` set. Only the newest
 * `MAX_VERSIONS_PER_MATERIAL` per material (by `replacedAt`) are considered,
 * the number the Coaching page keeps. Insert-only: a version id the caller
 * already has is skipped. `orphaned` counts versions whose material was not
 * restored (invalid or too large), which are never written on their own.
 */
export async function restoreCoachMaterialVersions(
  db: AccountDB,
  userId: string,
  materials: readonly VersionedMaterial[],
  orphaned: number,
  now: Date,
): Promise<{ inserts: unknown[]; written: number; skipped: RestoreSkip[] }> {
  const skipped: RestoreSkip[] = [];
  const skip = (n: number, why: string) => {
    if (n > 0) skipped.push({ kind: "moreSavedWork", title: `${COACH_MATERIAL_VERSIONS_LABEL} · ${rowCount(n)}`, reason: why });
  };
  const inserts: unknown[] = [];
  const hasVersions = materials.some((material) => Array.isArray(material.versions) && material.versions.length > 0);
  const held = new Set<string>(
    hasVersions
      ? (
          await db
            .select({ clientId: savedCoachMaterialVersions.clientId })
            .from(savedCoachMaterialVersions)
            .where(eq(savedCoachMaterialVersions.userId, userId))
        ).map((row: { clientId: string }) => row.clientId)
      : [],
  );
  let invalid = 0;
  let tooLarge = 0;
  let already = 0;
  let overCap = 0;
  let written = 0;
  for (const { materialId, versions } of materials) {
    if (!Array.isArray(versions)) continue;
    const valid: Array<{ version: CoachMaterialVersion; data: string }> = [];
    for (const version of versions) {
      if (!isValidCoachMaterialVersionRecord(version) || version.materialId !== materialId) {
        invalid += 1;
        continue;
      }
      const data = JSON.stringify(version);
      if (data.length > MAX_SAVED_COACH_MATERIAL_VERSION_BYTES) {
        tooLarge += 1;
        continue;
      }
      valid.push({ version, data });
    }
    valid.sort((a, b) => b.version.replacedAt - a.version.replacedAt);
    overCap += Math.max(0, valid.length - MAX_VERSIONS_PER_MATERIAL);
    for (const { version, data } of valid.slice(0, MAX_VERSIONS_PER_MATERIAL)) {
      if (held.has(version.id)) {
        already += 1;
        continue;
      }
      held.add(version.id);
      const at = new Date(version.replacedAt);
      const createdAt = Number.isFinite(at.getTime()) && at.getTime() > 0 ? at : now;
      inserts.push(
        db.insert(savedCoachMaterialVersions).values({ userId, clientId: version.id, materialId, data, createdAt, updatedAt: now }).onConflictDoNothing(),
      );
      written += 1;
    }
  }
  skip(already, "Already in your account.");
  skip(invalid, "Not valid coach material versions.");
  skip(tooLarge, "Too large to save to your account.");
  skip(overCap, `Older than the ${MAX_VERSIONS_PER_MATERIAL} versions a coach material keeps.`);
  skip(orphaned, "Their coach material wasn't restored.");
  return { inserts, written, skipped };
}

/** `"3 rows"` / `"1 row"`. */
const rowCount = (n: number) => `${n} ${n === 1 ? "row" : "rows"}`;

/**
 * Adds back the "More saved work" rows the caller's account no longer holds,
 * for the tables in {@link RESTORABLE_SQL_TOOLS}. Each exported row's `data`
 * is the record its tool stored; it must pass that table's `PUT` validator
 * and byte cap, and comes back under the record's own id with the export's
 * `createdAt`. Insert-only: an id still in the account is skipped. A coach
 * material brings its earlier versions with it
 * ({@link restoreCoachMaterialVersions}). A table Restore can't write, or a
 * key no table has, is reported as one skipped line and left alone. One
 * `SELECT` per table, inserts in `db.batch()`.
 */
export async function restoreOwnSqlTools(
  db: AccountDB,
  userId: string,
  groups: readonly SqlToolGroup[],
  now = new Date(),
): Promise<{ restored: Record<string, number>; skipped: RestoreSkip[] }> {
  const restored: Record<string, number> = {};
  const skipped: RestoreSkip[] = [];
  const skip = (title: string, n: number, why: string) => {
    if (n > 0) skipped.push({ kind: "moreSavedWork", title: `${title} · ${rowCount(n)}`, reason: why });
  };
  const inserts: unknown[] = [];
  for (const { key, rows } of groups) {
    const known = SAVED_SQL_TOOLS.find((tool) => tool.key === key);
    const tool = Object.hasOwn(RESTORABLE_SQL_TOOLS, key) ? RESTORABLE_SQL_TOOLS[key] : undefined;
    if (key === TOPIC_NOTES_KEY) {
      skip(TOPIC_NOTES_TOOL.label, rows.length, "Restore doesn't bring these back yet; they stay in the file.");
      continue;
    }
    if (key === REBUTTAL_DRILLS_KEY) {
      skip(REBUTTAL_DRILLS_TOOL.label, rows.length, "Restore doesn't bring these back yet; they stay in the file.");
      continue;
    }
    if (isPracticeListingKey(key)) {
      skip(PRACTICE_LISTING_LABELS[key], rows.length, "Restore doesn't bring this back; edit it on the Practice Debates board.");
      continue;
    }
    if (isTopicBoardKey(key)) {
      skip(TOPIC_BOARD_LABELS[key], rows.length, "Restore doesn't bring these back; sign up or join a squad on the topic's board.");
      continue;
    }
    if (key === PRACTICE_CHALLENGES_KEY) {
      skip(PRACTICE_CHALLENGES_LABEL, rows.length, "Restore doesn't bring these back; challenges are made and answered on the Practice Debates board.");
      continue;
    }
    if (key === JUDGE_HIRE_REQUESTS_KEY) {
      skip(JUDGE_HIRE_REQUESTS_LABEL, rows.length, "Restore doesn't bring these back; hire requests are sent and answered in the Judge Pool.");
      continue;
    }
    if (key === REBUTTAL_REDOS_KEY) {
      skip(REBUTTAL_REDOS_LABEL, rows.length, "Restore doesn't bring these back; redos are assigned, turned in and reviewed on the Rebuttal Redos board.");
      continue;
    }
    if (key === GROUP_LESSONS_KEY) {
      skip(GROUP_LESSONS_LABEL, rows.length, GROUP_LESSONS_RESTORE_REASON);
      continue;
    }
    if (!known) {
      skip(key, rows.length, "This kind of saved work isn't in your account anymore.");
      continue;
    }
    if (!tool) {
      skip(known.label, rows.length, "Restore doesn't bring these back yet; they stay in the file.");
      continue;
    }
    const held = new Set(await tool.heldIds(db, userId));
    const versioned = key === "coachMaterials";
    // Coach materials in the account after this restore, and versions left behind with a material that wasn't.
    const materials: VersionedMaterial[] = [];
    let orphaned = 0;
    const versionsOf = (row: unknown) => (isRecord(row) ? row.versions : undefined);
    const orphan = (row: unknown) => {
      const versions = versionsOf(row);
      if (versioned && Array.isArray(versions)) orphaned += versions.length;
    };
    let invalid = 0;
    let tooLarge = 0;
    let already = 0;
    let written = 0;
    for (const row of rows) {
      const record = isRecord(row) ? row.data : undefined;
      const clientId = tool.idOf(record);
      if (!clientId) {
        invalid += 1;
        orphan(row);
        continue;
      }
      const saved = tool.prepare ? tool.prepare(record as Record<string, unknown>) : (record as Record<string, unknown>);
      const data = JSON.stringify(saved);
      if (data.length > tool.maxBytes) {
        tooLarge += 1;
        orphan(row);
        continue;
      }
      if (versioned) materials.push({ materialId: clientId, versions: versionsOf(row) });
      if (held.has(clientId)) {
        already += 1;
        continue;
      }
      // Held from here on, so a second copy in the same file counts as already restored.
      held.add(clientId);
      inserts.push(
        tool.insert(db, { userId, clientId, data, createdAt: createdAtOf(row as Record<string, unknown>, now), updatedAt: now }, saved),
      );
      written += 1;
    }
    if (written > 0) restored[key] = written;
    skip(known.label, already, "Already in your account.");
    skip(known.label, invalid, `Not valid ${tool.noun}.`);
    skip(known.label, tooLarge, "Too large to save to your account.");
    if (versioned) {
      const versions = await restoreCoachMaterialVersions(db, userId, materials, orphaned, now);
      inserts.push(...versions.inserts);
      if (versions.written > 0) restored[COACH_MATERIAL_VERSIONS_KEY] = versions.written;
      skipped.push(...versions.skipped);
    }
  }
  // `onConflictDoNothing` keeps a row a device synced since the SELECTs above.
  for (const batch of chunkStatements(inserts)) await db.batch(batch as Parameters<AccountDB["batch"]>[0]);
  return { restored, skipped };
}

const FALLBACK_TITLES: Record<ItemKind, string> = {
  docs: "Untitled",
  flows: "Untitled flow",
  rounds: "Untitled round",
  practiceRounds: "Practice debate",
  wordCountRounds: "Word-count round",
  drills: "Drill set",
  judgeDecisions: "Judge decision",
  speeches: "Sent speech",
};

/**
 * Writes each entry back as the caller's own row, one at a time, then the
 * file's tool data (`toolRecords`) and "More saved work" (`moreSavedWork`)
 * in batches, then fills in its account `settings`, and reports what was restored
 * and what was skipped. Never deletes a row, and never updates one except to
 * fill an account setting that has no value yet.
 */
export async function restoreOwnSavedData(
  db: AccountDB,
  userId: string,
  entries: readonly RestoreEntry[],
  {
    now = new Date(),
    author = null,
    email = "",
    toolRecords = [],
    moreSavedWork = [],
    settings = null,
  }: {
    now?: Date;
    author?: string | null;
    email?: string;
    toolRecords?: readonly ToolRecordGroup[];
    moreSavedWork?: readonly SqlToolGroup[];
    settings?: Record<string, unknown> | null;
  } = {},
): Promise<RestoreReport> {
  const restored: Record<ItemKind, number> = { docs: 0, flows: 0, rounds: 0, practiceRounds: 0, wordCountRounds: 0, drills: 0, judgeDecisions: 0, speeches: 0 };
  const skipped: RestoreSkip[] = [];
  if (entries.some((e) => e.kind === "docs")) await ensureDocumentColumns(db);
  for (const { kind, doc } of entries) {
    let outcome: Outcome;
    switch (kind) {
      case "flows":
        outcome = await restoreFlow(db, userId, doc, now);
        break;
      case "rounds":
        outcome = await restoreRound(db, userId, doc, now);
        break;
      case "docs":
        outcome = await restoreDoc(db, userId, doc, now, author, skipped);
        break;
      case "practiceRounds":
        outcome = await restorePracticeRound(db, userId, email, doc, now);
        break;
      case "wordCountRounds":
        outcome = await restoreWordCountRound(db, userId, doc, now);
        break;
      case "drills":
        outcome = await restoreDrillSet(db, userId, doc, now);
        break;
      case "judgeDecisions":
        outcome = await restoreJudgeDecision(db, userId, doc, now);
        break;
      case "speeches":
        outcome = await restoreSpeechSend(db, userId, doc, now);
        break;
    }
    if (outcome.restored) restored[kind] += 1;
    else skipped.push({ kind, title: titleOf(doc, FALLBACK_TITLES[kind]), reason: outcome.reason });
  }
  const tools = await restoreOwnToolRecords(db, userId, toolRecords, now);
  const sqlTools = await restoreOwnSqlTools(db, userId, moreSavedWork, now);
  const ownSettings = await restoreOwnSettings(db, userId, settings, now);
  return {
    restored,
    restoredToolRecords: tools.restored,
    restoredMoreSavedWork: sqlTools.restored,
    restoredSettings: ownSettings.restored,
    skipped: [
      ...skipped,
      ...tools.skipped,
      ...sqlTools.skipped,
      ...ownSettings.skipped.map(({ label, reason }) => ({ kind: "settings" as const, title: label, reason })),
    ],
  };
}
