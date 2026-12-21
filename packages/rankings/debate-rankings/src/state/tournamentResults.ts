/**
 * @fileoverview Persistent storage for `ndca-standings.ts`'s `TournamentResult`
 * records. A team can attend many tournaments, so records aren't keyed by
 * `teamId` alone — each recorded result gets its own synthetic `id`
 * (assigned by the caller), mirroring `debate-card-search`'s
 * `revisionHistory.ts` wrapped-record convention (SSR/no-storage-safe,
 * corrupt or missing JSON degrades to an empty list rather than throwing).
 * `buildStandingsFromStore` groups every persisted result by `teamId` and
 * runs it directly through the existing `buildStandings`/`rankStandings`
 * computation, introducing no new standings logic here.
 *
 * @module state/tournamentResults
 */

import type {
  BuildStandingsOptions,
  RankedTeamStanding,
  TournamentResult,
} from "../sync/ndca-standings";
import { buildSchoolStandings, buildStandings, buildTournamentStandings, rankStandings } from "../sync/ndca-standings";
import { parseTournamentResultsCsv } from "../sync/tournament-results-csv-import";

/** A `TournamentResult` as persisted: a unique id, since a team can attend many tournaments. */
export interface TournamentResultRecord extends TournamentResult {
  id: string;
}

const STORAGE_KEY = "tournamentResults";

function readAll(): TournamentResultRecord[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TournamentResultRecord[]) : [];
  } catch {
    return [];
  }
}

function writeAll(records: TournamentResultRecord[]): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

/** Lists every persisted tournament result, across every team. */
export function listTournamentResults(): TournamentResultRecord[] {
  return readAll();
}

/** Lists every persisted tournament result for one team. */
export function listTournamentResultsForTeam(teamId: string): TournamentResultRecord[] {
  return readAll().filter((record) => record.teamId === teamId);
}

/** Saves a new tournament result record, appending it to the persisted history. */
export function saveTournamentResult(record: TournamentResultRecord): void {
  const records = readAll();
  records.push(record);
  writeAll(records);
}

/** Deletes a persisted tournament result by `id`; a no-op if it isn't stored. */
export function deleteTournamentResult(id: string): void {
  writeAll(readAll().filter((record) => record.id !== id));
}

/** Result of a bulk CSV import of tournament results. */
export interface TournamentResultCsvImportResult {
  importedCount: number;
  skippedCount: number;
  errors: string[];
}

/**
 * Parses a bulk CSV of tournament results (`sync/tournament-results-csv-import.ts#parseTournamentResultsCsv`)
 * and appends every well-formed row to the persisted history in one pass,
 * mirroring `opponentRoundRecords.ts#bulkImportOpponentRoundRecords`'s
 * generated-id convention (`teamId-tournamentName-date-importedAt-index`, so
 * a result can be told apart from another row imported in the same batch for
 * the same team/tournament/date).
 */
export function bulkImportTournamentResults(rawCsv: string): TournamentResultCsvImportResult {
  const { entries, skippedCount, errors } = parseTournamentResultsCsv(rawCsv);
  if (entries.length === 0) {
    return { importedCount: 0, skippedCount, errors };
  }

  const records = readAll();
  const importedAt = Date.now();
  const newEntries: TournamentResultRecord[] = entries.map((entry, index) => ({
    ...entry,
    id: `${entry.teamId}-${entry.tournamentName}-${entry.date}-${importedAt}-${index}`,
  }));
  records.push(...newEntries);
  writeAll(records);

  return { importedCount: newEntries.length, skippedCount, errors };
}

/** Groups every persisted tournament result by `teamId`, in the shape `buildStandings` expects. */
function groupResultsByTeam(
  records: TournamentResultRecord[],
): Record<string, TournamentResult[]> {
  const byTeam: Record<string, TournamentResult[]> = {};
  for (const record of records) {
    (byTeam[record.teamId] ??= []).push(record);
  }
  return byTeam;
}

/**
 * Builds ranked season standings directly from every persisted tournament
 * result — groups records by `teamId` and runs them through the existing
 * `buildStandings`/`rankStandings` computation. This is the ready-to-render
 * order for a standings dashboard.
 *
 * Scores with the tournament-points formula unless `options.pointsTable`
 * is passed. A saved illustrative table is no longer the default.
 */
export function buildStandingsFromStore(
  options: BuildStandingsOptions = {},
): RankedTeamStanding[] {
  const byTeam = groupResultsByTeam(readAll());
  return rankStandings(buildStandings(byTeam, options));
}

/** School totals from the same stored results, for high school and college. */
export function buildSchoolStandingsFromStore(
  options: BuildStandingsOptions = {},
): ReturnType<typeof buildSchoolStandings> {
  return buildSchoolStandings(groupResultsByTeam(readAll()), options);
}

/** Tournament totals from the same stored results, for high school and college. */
export function buildTournamentStandingsFromStore(
  options: BuildStandingsOptions = {},
): ReturnType<typeof buildTournamentStandings> {
  return buildTournamentStandings(groupResultsByTeam(readAll()), options);
}

/** Replaces this browser's whole tournament-result history, e.g. with {@link mergeTournamentResults}' `merged`. */
export function replaceTournamentResults(records: TournamentResultRecord[]): void {
  writeAll(records);
}

/** What {@link mergeTournamentResults} found when joining this browser's results with the account's. */
export interface TournamentResultsMerge {
  /** Every result in either place, once each by `id` — this browser's order first, then the account's new ones. */
  merged: TournamentResultRecord[];
  /** Results only this browser has: the ones to upload to the account. */
  localOnly: TournamentResultRecord[];
  /** Results only the account has: the ones this browser adopts. */
  accountOnly: TournamentResultRecord[];
}

/**
 * Joins this browser's results with the ones synced to the account
 * (`saved_tournament_results`), by `id`. A result is never edited in place
 * (it is logged or removed), so when both sides hold an id they hold the same
 * result and this browser's copy is kept. Account records that fail
 * `isValid` (if given) are dropped rather than adopted.
 */
export function mergeTournamentResults(
  local: TournamentResultRecord[],
  account: TournamentResultRecord[],
  isValid: (value: unknown) => boolean = () => true,
): TournamentResultsMerge {
  const localIds = new Set(local.map((record) => record.id));
  const accountIds = new Set<string>();
  const accountOnly: TournamentResultRecord[] = [];
  for (const record of account) {
    if (!isValid(record) || accountIds.has(record.id)) continue;
    accountIds.add(record.id);
    if (!localIds.has(record.id)) accountOnly.push(record);
  }
  const localOnly = local.filter((record) => !accountIds.has(record.id));
  return { merged: [...local, ...accountOnly], localOnly, accountOnly };
}
