/**
 * @fileoverview Settings → "More saved work" → **Manage**: the rows of one
 * {@link SAVED_SQL_TOOLS} table (briefings, strategies, outcome charts,
 * opponent personas, coach materials, topic sprints, quick cards, flashcard
 * decks, flashcards, best-card comments), listed one by one with a title read
 * from each row's stored JSON, and one row's content as a download.
 *
 * Read-only on purpose: each of these tools keeps a local copy and pushes it
 * back to its own `/api` route, so a delete from Settings would come back from
 * any device that still holds the row. They are removed in the tool itself.
 */

import { and, desc, eq, getTableColumns } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import type { getDBFromContext } from "@/lib/database/context";
import { SAVED_SQL_TOOLS } from "./saved-data";
import { attachCoachMaterialVersions, MAX_ITEMS, sqlToolExportRow, type SavedItemExport, type SavedItemsPage } from "./saved-data-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;
type SqlTool = (typeof SAVED_SQL_TOOLS)[number];

/** Longest list title for a More saved work row; longer text is clipped with "…". */
export const SQL_TOOL_TITLE_MAX = 80;

/** Most rows one Manage search reads; titles come from JSON, so the filter runs in memory. */
export const SQL_TOOL_SEARCH_SCAN_MAX = 2000;

export const findSqlTool = (key: string): SqlTool | undefined => SAVED_SQL_TOOLS.find((tool) => tool.key === key);

const clip = (value: string): string => {
  const line = value.replace(/\s+/g, " ").trim();
  return line.length > SQL_TOOL_TITLE_MAX ? `${line.slice(0, SQL_TOOL_TITLE_MAX - 1).trimEnd()}…` : line;
};

const text = (value: unknown): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");

/** Strips tags from flashcard faces, which may hold editor HTML. */
const plain = (value: unknown): string => text(text(value).replace(/<[^>]*>/g, " "));

const joined = (...parts: string[]): string => parts.filter(Boolean).join(" · ");

/** Extra columns some tables keep beside `data`, which a title may use. */
export interface SqlToolRowMeta {
  clientId: string;
  topic?: string | null;
  roundId?: string | null;
  matchupId?: string | null;
  dayKey?: string | null;
}

/**
 * Title for one row of a {@link SAVED_SQL_TOOLS} table, from its stored JSON
 * (the record the tool saved) and its extra columns — the names each tool
 * shows: a briefing's tournament and round, a persona's name, a deck's name, a
 * flashcard's front, a comment's text. Blank or malformed data falls back to
 * the table's label and the row's own id ("Quick card q-12"), so every row
 * gets a title and two rows never look alike for lack of one.
 */
export function sqlToolItemTitle(key: string, rawData: string, meta: SqlToolRowMeta): string {
  let data: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(rawData);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
  } catch {
    data = {};
  }
  let title = "";
  switch (key) {
    case "roundPairings":
      title = joined(text(data.tournamentName), text(data.roundLabel), text(data.opponentLabel) ? `vs ${text(data.opponentLabel)}` : "");
      break;
    case "strategyRecommendations": {
      const recommendation = data.recommendation as { recommendedCase?: { name?: unknown } | null } | undefined;
      const caseName = text(recommendation?.recommendedCase?.name);
      title = caseName ? `Run ${caseName}` : "";
      if (title && text(meta.matchupId)) title = joined(title, text(meta.matchupId));
      break;
    }
    case "counselPanelAssessments": {
      const roundId = text(meta.roundId) || text(data.roundId);
      title = roundId ? `Outcome chart · Round ${roundId}` : "";
      break;
    }
    case "customOpponentPersonas":
    case "quickCards":
    case "learnDecks":
      title = text(data.name);
      break;
    case "coachMaterials":
      title = text(data.title) || text(data.topic);
      break;
    case "sprintSessions":
      title = joined(text(data.title), text(meta.topic) || text(data.topic));
      break;
    case "learnCards":
      title = plain(data.front);
      break;
    case "dailyBestCardComments":
      title = text(data.text) ? joined(text(meta.dayKey) || text(data.dayKey), text(data.text)) : "";
      break;
    case "tournamentResults":
      title = text(data.teamId) && text(data.tournamentName) ? joined(text(data.teamId), text(data.tournamentName), text(data.date)) : "";
      break;
  }
  if (title) return clip(title);
  const label = findSqlTool(key)?.label ?? "Saved item";
  const singular = label.endsWith("ies") ? `${label.slice(0, -3)}y` : label.endsWith("s") ? label.slice(0, -1) : label;
  return clip(meta.clientId ? `${singular} ${meta.clientId}` : singular);
}

/**
 * Where one row of the {@link SAVED_SQL_TOOLS} table `key` opens. A briefing
 * (`roundPairings`, whose `client_id` is the pairing's `roundId`) links to that
 * pairing: `/research?section=briefings&pairing=<roundId>`, mirroring
 * `buildRoundPairingOpenHref` in `@debate-ai/round` (`state/savedRoundPairings.ts`);
 * the pairing schedule outlines and scrolls to it. A strategy
 * (`strategyRecommendations`, whose `client_id` is the recommendation's `id`)
 * links to `/research?section=strategy&strategy=<id>`, mirroring
 * `buildStrategyRecommendationOpenHref` in `@debate-ai/round`
 * (`state/savedStrategyRecommendations.ts`). A coach material
 * (`coachMaterials`, whose `client_id` is the material's `id`) links to
 * `/coaching?section=materials&material=<id>`, mirroring
 * `buildCoachMaterialOpenHref` in `@debate-ai/speech-writer`
 * (`state/savedCoachMaterials.ts`). An outcome chart
 * (`counselPanelAssessments`) links by the row's `round_id` column — pass it
 * as the id, see {@link sqlToolItemLinkId} — to
 * `/coaching/outcomes?outcomeRound=<roundId>`, mirroring
 * `buildOutcomeChartOpenHref` in `@debate-ai/practice-rounds`
 * (`state/savedCounselPanelAssessments.ts`). A best-card comment
 * (`dailyBestCardComments`, whose `client_id` is the comment's `id`) links to
 * `/research/cards/best-card?comment=<id>`, mirroring
 * `buildDailyBestCardCommentOpenHref` in `@debate-ai/community`
 * (`state/dailyBestCardComments.ts`). An opponent persona
 * (`customOpponentPersonas`, whose `client_id` is the library entry's `id`)
 * links to `/practice/versus-ai?personaEntry=<id>#round-simulator`, mirroring
 * `buildOpponentPersonaOpenHref` in `@debate-ai/practice-rounds`
 * (`state/customOpponentPersonaLibrary.ts`). A topic sprint session
 * (`sprintSessions`, whose `client_id` is the scheduled session's `id`) links
 * to `/research?section=sprint&sprintSession=<id>`, mirroring
 * `buildSprintSessionOpenHref` in `@debate-ai/team-collaboration`
 * (`state/sprintSessions.ts`). A quick card (`quickCards`, whose `client_id`
 * is the card's own `id`) links to `/reason-editor?quickCard=<id>`, mirroring
 * `buildQuickCardOpenHref` in `@debate-ai/editor/quick-card-link`; the editor
 * opens its Quick Cards overlay on that card. A flashcard deck (`learnDecks`,
 * whose `client_id` is the deck's `deckId`) links to
 * `/reason-editor?flashcardDeck=<id>`, mirroring `buildFlashcardDeckOpenHref`
 * in `@debate-ai/editor/flashcard-deck-link`; the editor opens its Decks
 * overlay on that deck. A flashcard (`learnCards`, whose `client_id` is the
 * card's own `id`) links to `/reason-editor?flashcard=<id>`, mirroring
 * `buildFlashcardOpenHref` in `@debate-ai/editor/flashcard-link`; the editor
 * opens its Flashcards overlay on that card. A tournament result
 * (`tournamentResults`, whose `client_id` is the result's `id`) links to
 * `/coaching/standings?result=<id>`, mirroring `buildTournamentResultOpenHref`
 * in `@debate-ai/rankings/leaderboard`; the page highlights that result.
 * Every other table, and a blank
 * id, opens the tool's page (`toolHref`).
 */
export function sqlToolItemHref(key: string, toolHref: string, clientId: string | null | undefined): string {
  if (!clientId) return toolHref;
  if (key === "roundPairings") return `/research?section=briefings&pairing=${encodeURIComponent(clientId)}`;
  if (key === "strategyRecommendations") return `/research?section=strategy&strategy=${encodeURIComponent(clientId)}`;
  if (key === "coachMaterials") return `/research?section=materials&material=${encodeURIComponent(clientId)}`;
  if (key === "counselPanelAssessments") return `/coaching/outcomes?outcomeRound=${encodeURIComponent(clientId)}`;
  if (key === "dailyBestCardComments") return `/research/cards/best-card?comment=${encodeURIComponent(clientId)}`;
  if (key === "customOpponentPersonas") return `/practice/versus-ai?personaEntry=${encodeURIComponent(clientId)}#round-simulator`;
  if (key === "sprintSessions") return `/research?section=sprint&sprintSession=${encodeURIComponent(clientId)}`;
  if (key === "quickCards") return `/reason-editor?quickCard=${encodeURIComponent(clientId)}`;
  if (key === "learnDecks") return `/reason-editor?flashcardDeck=${encodeURIComponent(clientId)}`;
  if (key === "learnCards") return `/reason-editor?flashcard=${encodeURIComponent(clientId)}`;
  if (key === "tournamentResults") return `/coaching/standings?result=${encodeURIComponent(clientId)}`;
  return toolHref;
}

/**
 * The id {@link sqlToolItemHref} links a row by: its `round_id` for an outcome
 * chart (`counselPanelAssessments`, whose `client_id` is the assessment's own
 * id while the page is organised by round), its `client_id` otherwise.
 */
export function sqlToolItemLinkId(key: string, meta: SqlToolRowMeta): string | null {
  if (key === "counselPanelAssessments") return meta.roundId?.trim() || null;
  return meta.clientId;
}

type SelectedRow = SqlToolRowMeta & { id: number; data: string; updatedAt: Date | null };

/** Columns read for the list: the row id, its JSON and the extra columns a title may use. */
function listColumns(tool: SqlTool) {
  const columns = getTableColumns(tool.table) as Record<string, AnySQLiteColumn>;
  const picked: Record<string, AnySQLiteColumn> = { id: columns.id, clientId: columns.clientId, data: columns.data, updatedAt: columns.updatedAt };
  for (const extra of ["topic", "roundId", "matchupId", "dayKey"]) if (columns[extra]) picked[extra] = columns[extra];
  return { columns, picked };
}

/**
 * One newest-first page of the caller's rows of the {@link SAVED_SQL_TOOLS}
 * table `key` (titles only, never content), in the same shape as the work
 * kinds' Manage list: `{ items, hasMore, deletable: false }`. Each item opens
 * where {@link sqlToolItemHref} says: a briefing opens its own pairing, a
 * strategy its own recommendation, a coach material its own material, an
 * outcome chart its own round, a best-card comment its own comment, an
 * opponent persona its own library entry, a topic sprint its own scheduled
 * session and a quick card its own card; the other tables open the tool's
 * page (they have no per-row deep link yet). A
 * non-blank `query` keeps only rows whose title contains it; titles are read
 * from JSON, so a search scans the newest {@link SQL_TOOL_SEARCH_SCAN_MAX}
 * rows. Returns `null` for a key that isn't in `SAVED_SQL_TOOLS`. Another
 * user's rows are never read.
 */
export async function listOwnSqlToolItemsPage(db: AccountDB, userId: string, key: string, limit = MAX_ITEMS, offset = 0, query = ""): Promise<SavedItemsPage | null> {
  const tool = findSqlTool(key);
  if (!tool) return null;
  const { columns, picked } = listColumns(tool);
  const q = query.trim().toLowerCase();
  const base = db
    .select(picked)
    .from(tool.table)
    .where(eq(tool.userId, userId))
    .orderBy(desc(columns.updatedAt), desc(columns.id));
  const rows = (q ? await base.limit(SQL_TOOL_SEARCH_SCAN_MAX) : await base.limit(limit + 1).offset(offset)) as SelectedRow[];
  const items = rows
    .map((row) => ({
      id: Number(row.id),
      title: sqlToolItemTitle(key, String(row.data ?? ""), row),
      updatedAt: (row.updatedAt instanceof Date ? row.updatedAt : new Date(0)).toISOString(),
      href: sqlToolItemHref(key, tool.href, sqlToolItemLinkId(key, row)),
    }))
    .filter((item) => !q || item.title.toLowerCase().includes(q));
  const window = q ? items.slice(offset, offset + limit + 1) : items;
  return { items: window.slice(0, limit), hasMore: window.length > limit, deletable: false };
}

/**
 * One of the caller's rows of the {@link SAVED_SQL_TOOLS} table `key` as a
 * download, in the shape of **Export all**'s `moreSavedWork`
 * (`{ exportedAt, moreSavedWork: { <key>: [row] }, moreSavedWorkTruncated: [] }`),
 * so it lines up with the table's own **Export** file; a coach material comes
 * with its earlier versions. `null` when the key is
 * unknown or the row doesn't exist or isn't theirs.
 */
export async function exportOwnSqlToolItem(db: AccountDB, userId: string, key: string, id: number, now = new Date()): Promise<SavedItemExport | null> {
  const tool = findSqlTool(key);
  if (!tool) return null;
  const { columns } = listColumns(tool);
  const [row] = (await db
    .select()
    .from(tool.table)
    .where(and(eq(tool.userId, userId), eq(columns.id, id)))
    .limit(1)) as Array<Record<string, unknown>>;
  if (!row) return null;
  const exported = key === "coachMaterials" ? await attachCoachMaterialVersions(db, userId, [sqlToolExportRow(row)]) : [sqlToolExportRow(row)];
  const file = { exportedAt: now.toISOString(), moreSavedWork: { [key]: exported }, moreSavedWorkTruncated: [] };
  return { filename: `moreSavedWork-${key.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${id}.json`, body: JSON.stringify(file, null, 2) };
}
