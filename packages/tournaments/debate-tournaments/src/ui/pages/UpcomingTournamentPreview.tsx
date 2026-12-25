"use client";

/**
 * Expandable preview under an upcoming tournament row: the latest published
 * pairings schematic, or the latest elimination results (bracket / final
 * places), whichever is more recent. The row only offers expand when
 * `hasUpcomingPreview` finds rounds or result sets.
 */

import { useState } from "react";
import { ChevronRight, ListOrdered } from "lucide-react";
import { isElimRound } from "../bracket";
import {
  tournamentTime,
  type PublishedRound,
  type ResultsIndexEvent,
  type UpcomingTournament,
} from "../client";
import { FINAL_PLACES_PREVIEW_SHOWN, PlaceEntryLabel, placeOf, topPlacedRows } from "../final-places";
import { DeleteTournamentButton } from "../DeleteTournamentButton";
import { Badge, cn } from "../primitives";
import { ErrorNote, Loading, useApi, useTournaments, type LinkLike } from "../shared";
import {
  TOURNAMENT_NAME_CELL_CLASS,
  TOURNAMENT_NAME_LINK_CLASS,
  TournamentGridDataCells,
} from "../tournament-grid-cells";
import { TOURNAMENT_GRID_COLUMNS, tournamentEntryCounts } from "../tournament-grid";
import { fillTournamentGridCounts } from "../tournament-grid-fill";
import { pickResultSets } from "../top-formats";
import type { TournamentHrefs } from "../../routes";
import { ElimBracket } from "./ElimBracket";
import { ResultSetView } from "./ResultSetPage";
import { Schematic } from "./RoundPage";

/** Whether a tournament has anything an upcoming row can expand into. */
export function hasUpcomingPreview(
  rounds: readonly PublishedRound[],
  results: Record<string, ResultsIndexEvent> | null | undefined,
): boolean {
  if (rounds.length > 0) return true;
  return Object.values(results ?? {}).some((event) => (event?.ResultSets?.length ?? 0) > 0);
}

/** The published round with the highest round number (then id), i.e. the latest pairing. */
export function latestPairingRound(rounds: readonly PublishedRound[]): PublishedRound | null {
  if (rounds.length === 0) return null;
  return [...rounds].sort((a, b) => b.name - a.name || b.id - a.id)[0] ?? null;
}

/** One event with elimination activity, and a freshness timestamp in ms (0 when unknown). */
export function latestElimCandidate(
  results: Record<string, ResultsIndexEvent> | null | undefined,
  rounds: readonly PublishedRound[],
  elimStartByAbbr: Record<string, string | null | undefined> = {},
): { event: ResultsIndexEvent; at: number; hasElimRounds: boolean } | null {
  const byAbbr = new Map<string, ResultsIndexEvent>();
  for (const event of Object.values(results ?? {})) {
    if (event?.abbr) byAbbr.set(event.abbr, event);
  }
  // Events that only appear on the rounds list still need a stub for elim rounds.
  for (const round of rounds) {
    if (!isElimRound(round.type)) continue;
    if (byAbbr.has(round.Event.abbr)) continue;
    byAbbr.set(round.Event.abbr, {
      id: round.Event.id,
      name: round.Event.name,
      abbr: round.Event.abbr,
      type: round.Event.type,
      ResultSets: [],
    });
  }

  let best: { event: ResultsIndexEvent; at: number; hasElimRounds: boolean } | null = null;
  for (const event of byAbbr.values()) {
    const sets = pickResultSets(event.ResultSets ?? []);
    const hasElimRounds = rounds.some((round) => round.Event.abbr === event.abbr && isElimRound(round.type));
    if (!sets.bracket && !sets.finals && !hasElimRounds) continue;
    const times = [sets.bracket?.createdAt, sets.finals?.createdAt, elimStartByAbbr[event.abbr]]
      .map((value) => tournamentTime(value))
      .filter((value) => !Number.isNaN(value));
    const at = times.length > 0 ? Math.max(...times) : 0;
    if (!best || at > best.at || (at === best.at && event.id > best.event.id)) {
      best = { event, at, hasElimRounds };
    }
  }
  return best;
}

export type UpcomingPreviewChoice =
  | { kind: "pairings"; round: PublishedRound }
  | { kind: "elim"; event: ResultsIndexEvent; hasElimRounds: boolean };

/**
 * Picks pairings or elim results for the expanded panel. `pairingStart` is the
 * latest pairing schematic's `startTime`; `elimStartByAbbr` holds elim round
 * start times when result-set `createdAt` is missing.
 */
export function chooseUpcomingPreview({
  rounds,
  results,
  pairingStart,
  elimStartByAbbr = {},
}: {
  rounds: readonly PublishedRound[];
  results: Record<string, ResultsIndexEvent> | null | undefined;
  pairingStart?: string | null;
  elimStartByAbbr?: Record<string, string | null | undefined>;
}): UpcomingPreviewChoice | null {
  const pairingRound = latestPairingRound(rounds);
  const elim = latestElimCandidate(results, rounds, elimStartByAbbr);
  if (!pairingRound && !elim) return null;
  if (!pairingRound && elim) return { kind: "elim", event: elim.event, hasElimRounds: elim.hasElimRounds };
  if (pairingRound && !elim) return { kind: "pairings", round: pairingRound };

  const pairingAt = tournamentTime(pairingStart);
  const elimAt = elim!.at;
  const elimChoice = (): UpcomingPreviewChoice => ({
    kind: "elim",
    event: elim!.event,
    hasElimRounds: elim!.hasElimRounds,
  });
  const pairingChoice = (): UpcomingPreviewChoice => ({ kind: "pairings", round: pairingRound! });

  // Elim rounds without a timestamp beat prelim pairings — the tournament is further along.
  if (elim!.hasElimRounds && (elimAt === 0 || Number.isNaN(elimAt)) && !isElimRound(pairingRound!.type)) {
    return elimChoice();
  }
  // Latest posted round is an elim: prefer the full bracket over a single schematic.
  if (elim!.hasElimRounds && isElimRound(pairingRound!.type) && (elimAt === 0 || Number.isNaN(elimAt) || Number.isNaN(pairingAt))) {
    return elimChoice();
  }
  if (Number.isNaN(pairingAt)) return elimChoice();
  if (Number.isNaN(elimAt) || elimAt === 0) return pairingChoice();
  return elimAt >= pairingAt ? elimChoice() : pairingChoice();
}

/** One upcoming (or past) tournament row; upcoming rows expand when pairings/results exist. */
export function UpcomingTournamentRow({
  tourn,
  past,
  hrefs,
  Link,
  circuitsLabel,
  onDeleted,
}: {
  tourn: UpcomingTournament;
  past: boolean;
  hrefs: TournamentHrefs;
  Link: LinkLike;
  circuitsLabel: string[];
  /** When set, this row is a tournament the signed-in user created and can delete. */
  onDeleted?: () => void | Promise<void>;
}) {
  const { client } = useTournaments();
  const [open, setOpen] = useState(false);
  const probe = useApi(past ? `upcoming-probe:off:${tourn.tournId}` : `upcoming-probe:${tourn.tournId}`, (signal) =>
    past
      ? Promise.resolve({ rounds: [] as PublishedRound[], results: {} as Record<string, ResultsIndexEvent> })
      : Promise.all([
          client.rounds(tourn.tournId, signal).catch((): PublishedRound[] => []),
          client.results(tourn.tournId, signal).catch((): Record<string, ResultsIndexEvent> => ({})),
        ]).then(([rounds, results]) => ({ rounds, results })),
  );
  // The upcoming list only has a school total; the invite's per-event entry
  // counts split it into debate teams and speakers, and each debate
  // division's field report supplies the unique debate-school names.
  const needsCounts = tournamentEntryCounts(tourn).teams == null || tourn.debateSchoolCount == null;
  const counts = useApi(`upcoming-counts:${needsCounts ? "" : "off:"}${tourn.tournId}`, (signal) =>
    needsCounts ? fillTournamentGridCounts(client, tourn, signal).catch(() => tourn) : Promise.resolve(tourn),
  );
  const row = counts.status === "ready" ? counts.data : tourn;
  const expandable = !past && probe.status === "ready" && hasUpcomingPreview(probe.data.rounds, probe.data.results);
  const href = past ? hrefs.results(tourn.tournId) : hrefs.tournament(tourn.tournId);
  const hasMeta = tourn.source === "hosted" || Boolean(onDeleted) || circuitsLabel.length > 0;
  const name = (
    // Stack badges under the name. Sharing one flex row with shrink-0 chips
    // squeezed wrapping names down to a few pixels and broke them mid-word.
    <span className="flex min-w-0 flex-1 flex-col items-stretch gap-1">
      <span className="min-w-0" onClick={(event) => event.stopPropagation()}>
        <Link
          href={href}
          title={tourn.name}
          className={`${TOURNAMENT_NAME_LINK_CLASS} font-medium text-foreground hover:underline`}
        >
          {tourn.name}
        </Link>
      </span>
      {hasMeta ? (
        <span className="flex min-w-0 flex-wrap items-center gap-1">
          {tourn.source === "hosted" ? <Badge variant="outline">Hosted here</Badge> : null}
          {onDeleted ? (
            <span onClick={(event) => event.stopPropagation()}>
              <DeleteTournamentButton tournId={tourn.tournId} name={tourn.name} onDeleted={onDeleted} />
            </span>
          ) : null}
          {circuitsLabel.map((c) => (
            <Badge key={c} variant="outline">
              {c}
            </Badge>
          ))}
        </span>
      ) : null}
    </span>
  );

  return (
    <>
      <tr
        data-upcoming-row=""
        data-expandable={expandable ? "true" : undefined}
        className={cn("border-b border-border transition-colors", expandable && "cursor-pointer hover:bg-muted/50")}
        onClick={expandable ? () => setOpen((value) => !value) : undefined}
      >
        <td className={`${TOURNAMENT_NAME_CELL_CLASS} px-2`}>
          <div className="flex min-w-0 items-start gap-2">
            {expandable ? (
              <button
                type="button"
                aria-expanded={open}
                aria-label={`${open ? "Collapse" : "Expand"} ${tourn.name}`}
                onClick={(event) => {
                  event.stopPropagation();
                  setOpen((value) => !value);
                }}
                className="shrink-0 rounded-md p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                data-upcoming-expand=""
              >
                <ChevronRight className={cn("h-4 w-4 transition-transform", open && "rotate-90")} aria-hidden />
              </button>
            ) : (
              <span className="inline-block w-5 shrink-0" aria-hidden />
            )}
            {name}
          </div>
        </td>
        <TournamentGridDataCells tourn={row} />
      </tr>
      {open && expandable && probe.status === "ready" ? (
        <tr className="border-b border-border bg-background" data-upcoming-preview="">
          <td colSpan={TOURNAMENT_GRID_COLUMNS} className="px-3 py-3">
            <UpcomingPreviewPanel tournId={tourn.tournId} rounds={probe.data.rounds} results={probe.data.results} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

/** Loads schematic / elim start times, chooses pairings vs elim, and renders that panel. */
function UpcomingPreviewPanel({
  tournId,
  rounds,
  results,
}: {
  tournId: number;
  rounds: PublishedRound[];
  results: Record<string, ResultsIndexEvent>;
}) {
  const { client } = useTournaments();
  const pairingRound = latestPairingRound(rounds);
  const elimStub = latestElimCandidate(results, rounds);
  const state = useApi(`upcoming-preview:${tournId}`, async (signal) => {
    const pairing = pairingRound
      ? await client.round(tournId, pairingRound.Event.abbr, String(pairingRound.name), signal).catch(() => null)
      : null;
    const elimStartByAbbr: Record<string, string | null> = {};
    if (elimStub?.hasElimRounds) {
      const elimRounds = rounds
        .filter((round) => round.Event.abbr === elimStub.event.abbr && isElimRound(round.type))
        .sort((a, b) => b.name - a.name);
      const latestElim = elimRounds[0];
      if (latestElim) {
        const schematic = await client.round(tournId, latestElim.Event.abbr, String(latestElim.name), signal).catch(() => null);
        elimStartByAbbr[elimStub.event.abbr] = schematic?.startTime ?? null;
      }
    }
    const choice = chooseUpcomingPreview({
      rounds,
      results,
      pairingStart: pairing?.startTime,
      elimStartByAbbr,
    });
    return { choice, pairing };
  });

  if (state.status === "loading") return <Loading label="Loading pairings and results…" />;
  if (state.status === "error") return <ErrorNote error={state.error} />;
  const { choice, pairing } = state.data;
  if (!choice) {
    return <p className="text-xs text-muted-foreground">No pairings or elimination results have been posted yet.</p>;
  }
  if (choice.kind === "pairings") {
    if (!pairing) return <p className="text-xs text-muted-foreground">Pairings for the latest round could not be loaded.</p>;
    return (
      <div data-upcoming-pairings="">
        <Schematic round={pairing} source={client.sourceOf(tournId)} />
      </div>
    );
  }
  return <ElimPreview tournId={tournId} event={choice.event} rounds={rounds} hasElimRounds={choice.hasElimRounds} />;
}

/** Elimination bracket and/or final places for the chosen event. */
function ElimPreview({
  tournId,
  event,
  rounds,
  hasElimRounds,
}: {
  tournId: number;
  event: ResultsIndexEvent;
  rounds: PublishedRound[];
  hasElimRounds: boolean;
}) {
  const { client } = useTournaments();
  const sets = pickResultSets(event.ResultSets ?? []);
  const loadSet = (id: number | undefined, signal: AbortSignal) =>
    id === undefined ? Promise.resolve(null) : client.resultSet(tournId, id, signal).then((found) => found[0] ?? null);
  const state = useApi(`upcoming-elim:${tournId}:${event.id}`, (signal) =>
    Promise.all([
      loadSet(hasElimRounds ? undefined : sets.bracket?.id, signal).catch(() => null),
      loadSet(sets.finals?.id, signal).catch(() => null),
    ]).then(([bracket, finals]) => ({ bracket, finals })),
  );
  if (state.status === "loading") return <Loading label={`Loading ${event.name} results…`} />;
  if (state.status === "error") return <ErrorNote error={state.error} />;
  const { bracket, finals } = state.data;
  const placed = finals?.results?.length ?? 0;
  return (
    <div className="space-y-4" data-upcoming-elim={event.abbr}>
      <p className="text-xs font-medium text-muted-foreground">{event.name} · elimination</p>
      {hasElimRounds ? (
        <ElimBracket tournId={tournId} eventAbbr={event.abbr} rounds={rounds} />
      ) : bracket ? (
        <ResultSetView set={bracket} />
      ) : placed === 0 ? (
        <p className="text-xs text-muted-foreground">No elimination bracket has been posted.</p>
      ) : null}
      {placed > 0 ? (
        <div>
          <h4 className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <ListOrdered className="h-3.5 w-3.5" aria-hidden />
            Final places
          </h4>
          <ol className="space-y-0.5 text-xs" data-final-places="">
            {topPlacedRows(finals!.results, FINAL_PLACES_PREVIEW_SHOWN).map((row, i) => (
              <li key={row.Entry?.id ?? i} className="flex gap-2">
                <span className="w-6 shrink-0 text-right tabular-nums text-muted-foreground">{placeOf(row)}</span>
                <PlaceEntryLabel row={row} />
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}
