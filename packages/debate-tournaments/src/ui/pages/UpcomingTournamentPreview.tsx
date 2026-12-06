"use client";

/**
 * Expandable preview under an upcoming tournament row: the latest published
 * pairings schematic, or the latest elimination results (bracket / final
 * places), whichever is more recent. The row only offers expand when
 * `hasUpcomingPreview` finds rounds or result sets.
 */

import { useState } from "react";
import { CalendarDays, ChevronRight, ListOrdered, MapPin } from "lucide-react";
import { isElimRound } from "../bracket";
import {
  csvText,
  tournamentTime,
  type PublishedRound,
  type ResultSet,
  type ResultsIndexEvent,
  type UpcomingTournament,
} from "../client";
import { Badge, cn } from "../primitives";
import { ErrorNote, Loading, useApi, useTournaments, type LinkLike } from "../shared";
import { pickResultSets } from "../top-formats";
import type { TournamentHrefs } from "../../routes";
import { TournamentRegisterButton } from "../TournamentRegisterButton";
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
}: {
  tourn: UpcomingTournament;
  past: boolean;
  hrefs: TournamentHrefs;
  Link: LinkLike;
  circuitsLabel: string[];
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
  const expandable = !past && probe.status === "ready" && hasUpcomingPreview(probe.data.rounds, probe.data.results);
  const eventsLabel = csvText(tourn.events);

  return (
    <li className="transition-colors hover:bg-accent/60" data-upcoming-row="" data-expandable={expandable ? "true" : undefined}>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2 p-4">
        {expandable ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${open ? "Collapse" : "Expand"} ${tourn.name}`}
            onClick={() => setOpen((value) => !value)}
            className="mt-0.5 shrink-0 rounded-md p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            data-upcoming-expand=""
          >
            <ChevronRight className={cn("h-4 w-4 transition-transform", open && "rotate-90")} aria-hidden />
          </button>
        ) : (
          <span className="mt-0.5 inline-block w-5 shrink-0" aria-hidden />
        )}
        <Link
          href={past ? hrefs.results(tourn.tournId) : hrefs.tournament(tourn.tournId)}
          className="flex min-w-0 flex-1 flex-wrap items-start gap-x-4 gap-y-1"
        >
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 font-medium">
              {tourn.name}
              {tourn.source === "hosted" ? <Badge variant="outline">Hosted here</Badge> : null}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                {tourn.fullDates || tourn.dates}
              </span>
              {(tourn.location || tourn.state) && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" aria-hidden />
                  {[tourn.location, tourn.state].filter(Boolean).join(", ")}
                </span>
              )}
              {tourn.modes && <Badge variant="outline">{tourn.modes.trim()}</Badge>}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1 text-right text-xs text-muted-foreground">
            {circuitsLabel.length > 0 && (
              <span className="flex flex-wrap justify-end gap-1">
                {circuitsLabel.map((c) => (
                  <Badge key={c}>{c}</Badge>
                ))}
              </span>
            )}
            {eventsLabel && <p className="max-w-[16rem] truncate">{eventsLabel}</p>}
            {tourn.schoolCount ? <p>{tourn.schoolCount} schools</p> : null}
          </div>
        </Link>
        {!past && (
          <TournamentRegisterButton
            target={{ tournId: tourn.tournId, tournName: tourn.name, tournSource: tourn.source }}
            stopRowNavigate
            className="shrink-0 self-center"
          />
        )}
      </div>
      {open && expandable && probe.status === "ready" ? (
        <div className="border-t bg-background px-4 py-3" data-upcoming-preview="">
          <UpcomingPreviewPanel tournId={tourn.tournId} rounds={probe.data.rounds} results={probe.data.results} />
        </div>
      ) : null}
    </li>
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

const FINALS_SHOWN = 8;
const placeOf = (row: NonNullable<ResultSet["results"]>[number]) => row.place ?? (row.rank != null ? String(row.rank) : "");
const placeNumber = (row: NonNullable<ResultSet["results"]>[number]) => {
  const n = Number.parseInt(placeOf(row), 10);
  return Number.isNaN(n) ? Number.POSITIVE_INFINITY : n;
};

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
            {[...(finals!.results ?? [])]
              .sort((a, b) => placeNumber(a) - placeNumber(b))
              .slice(0, FINALS_SHOWN)
              .map((row, i) => (
                <li key={row.Entry?.id ?? i} className="flex gap-2">
                  <span className="w-6 shrink-0 text-right tabular-nums text-muted-foreground">{placeOf(row)}</span>
                  <span className="min-w-0 truncate">
                    <span className="font-medium">{row.Entry?.code}</span>
                    {row.Entry?.name && row.Entry.name !== row.Entry.code ? (
                      <span className="text-muted-foreground"> {row.Entry.name}</span>
                    ) : null}
                    {row.School?.name ? <span className="text-muted-foreground"> · {row.School.name}</span> : null}
                  </span>
                </li>
              ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}
