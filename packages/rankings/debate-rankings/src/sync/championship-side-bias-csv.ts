/**
 * @fileoverview Reads a championship's round-result CSVs — the files
 * `debate-rankings-sync-data` keeps under `tournaments/<format>/<slug>/`, one
 * per Tabroom round, copied from the tournament's published round results —
 * into the side-bias counts `side-bias.ts` serves. This is the source that
 * needs no Tabroom login, so it covers only the seasons that repository holds.
 *
 * - Prelim rounds carry speaker-point columns ("Aff Points", "Neg Points");
 *   elimination rounds never do, which is how the two are told apart.
 * - The `Win` cell is the winning side in a prelim (`Aff`) and the panel's
 *   vote with the side in an elim (`2-1 NEG`). Byes and forfeits read
 *   `<team> advances` and are skipped, the same rule the API sync applies.
 * @module sync/championship-side-bias-csv
 */

import { parseCsv } from "../parse";
import {
  championshipTournament,
  countRounds,
  type ChampionshipRound,
  type SideBiasFormat,
  type SideBiasRecord,
} from "../side-bias";

/** Where each format's championship lives in `debate-rankings-sync-data`. */
export const RANKINGS_CHAMPIONSHIP_FOLDERS: Record<SideBiasFormat, { dataset: string; slug: string }> = {
  pf: { dataset: "hspf", slug: "toc" },
  ld: { dataset: "hsld", slug: "toc" },
  policy: { dataset: "hscx", slug: "toc" },
  college: { dataset: "cpd", slug: "ndt" },
};

const clean = (cell: string | undefined) => (cell ?? "").replace(/\s+/g, " ").trim();

const winnerOf = (cell: string | undefined): "aff" | "neg" | null => {
  const token = clean(cell).split(" ").pop()?.toUpperCase();
  if (token === "AFF" || token === "PRO") return "aff";
  if (token === "NEG" || token === "CON") return "neg";
  return null;
};

/** Whether a round CSV is an elimination round: prelims list speaker points, elims do not. */
export function isElimRoundCsv(header: readonly string[]): boolean {
  return !header.some((cell) => /points/i.test(cell));
}

/** The decided rounds of one round CSV; rows without a winning side are skipped. */
export function parseRoundCsv(text: string): ChampionshipRound[] {
  const [header, ...body] = parseCsv(text);
  if (!header) return [];
  const win = header.findIndex((cell) => clean(cell).toLowerCase() === "win");
  if (win < 0) return [];
  const elim = isElimRoundCsv(header);
  const rounds: ChampionshipRound[] = [];
  for (const row of body) {
    const winner = winnerOf(row[win]);
    if (winner) rounds.push({ winner, elim });
  }
  return rounds;
}

/**
 * The stored row for a format's championship in a season, from its round CSVs'
 * text, or `null` when the season has no registered tournament or no decided
 * rounds.
 */
export function recordFromRoundCsvs(
  format: SideBiasFormat,
  year: number,
  csvTexts: readonly string[],
): SideBiasRecord | null {
  const tournament = championshipTournament(format, year);
  if (!tournament) return null;
  const rounds = csvTexts.flatMap(parseRoundCsv);
  if (rounds.length === 0) return null;
  return { format, year, tabroomId: tournament.tabroomId, ...countRounds(rounds) };
}

/** `records` with `next` replacing any stored row of the same format and season, in file order. */
export function mergeSideBiasRecord(records: readonly SideBiasRecord[], next: SideBiasRecord): SideBiasRecord[] {
  const order = (r: SideBiasRecord) => `${r.format}|${String(r.year).padStart(4, "0")}`;
  return [...records.filter((r) => !(r.format === next.format && r.year === next.year)), next].sort((a, b) =>
    order(a).localeCompare(order(b)),
  );
}
