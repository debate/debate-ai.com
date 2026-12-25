"use client";

import { useEffect, useState } from "react";
import { isElimRound, roundDisplayLabel } from "../bracket";
import type { PublishedRound, ResultsIndexEvent } from "../client";
import { TopElimPlaces } from "../final-places";
import { isLiveDemo, liveRoundState } from "../live/demo-live";
import { LiveRoundBadge, useNow } from "../live/LiveRoom";
import { buttonVariants, cn } from "../primitives";
import { eventMatchesPreferred, readPreferredDebateStyle, type PreferredFormat } from "../preferred-format";
import { formatColumnOf } from "../tournament-grid";
import { pickResultSets } from "../top-formats";
import { Empty, Loaded, Section, formatDate, useApi, useLiveApi, useTournaments } from "../shared";
import { ElimBracket } from "./ElimBracket";
import { tournamentIsRunning } from "./LiveStandings";

/** How often the results index is re-read while the tournament runs. */
const RESULTS_INDEX_INTERVAL_MS = 60_000;

/**
 * Published result sets by event, with each division's prelim pairings, top
 * elim places, sheet links and elimination bracket together. Debate events
 * are always listed above speech events; within each group the debater's
 * preferred format sorts to the top and is highlighted.
 */
export function ResultsPage({ tournId, start, end }: { tournId: number; start?: string | null; end?: string | null }) {
  const { client } = useTournaments();
  const { state } = useLiveApi(
    `results:${tournId}`,
    (signal) => client.results(tournId, signal),
    tournamentIsRunning(start, end) ? RESULTS_INDEX_INTERVAL_MS : null,
  );
  const roundsState = useApi(`rounds:${tournId}`, (signal) => client.rounds(tournId, signal).catch(() => []));
  const rounds = roundsState.status === "ready" && Array.isArray(roundsState.data) ? roundsState.data : [];
  return (
    <div className="space-y-4">
      {isLiveDemo(tournId) && <LiveNow tournId={tournId} />}
      <Loaded state={state}>
        {(byEvent) => <DivisionListings tournId={tournId} byEvent={asResultsIndex(byEvent)} rounds={rounds} />}
      </Loaded>
    </div>
  );
}

function asResultsIndex(value: unknown): Record<string, ResultsIndexEvent> {
  if (!value || Array.isArray(value) || typeof value !== "object") return {};
  return value as Record<string, ResultsIndexEvent>;
}

function DivisionListings({
  tournId,
  byEvent,
  rounds,
}: {
  tournId: number;
  byEvent: Record<string, ResultsIndexEvent>;
  rounds: PublishedRound[];
}) {
  const preferred = usePreferredFormat();
  const divisions = mergeDivisions(byEvent, rounds);
  if (divisions.length === 0) return <Empty>No results or pairings have been published yet.</Empty>;
  const ranked = [...divisions].sort((a, b) => {
    const ad = formatColumnOf(a.event.abbr, a.event.type) === "debate" ? 0 : 1;
    const bd = formatColumnOf(b.event.abbr, b.event.type) === "debate" ? 0 : 1;
    if (ad !== bd) return ad - bd;
    const ap = eventMatchesPreferred(a.event, preferred) ? 0 : 1;
    const bp = eventMatchesPreferred(b.event, preferred) ? 0 : 1;
    return ap - bp || a.event.name.localeCompare(b.event.name);
  });
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {ranked.map((division) => (
        <EventResultsSection
          key={division.event.id}
          tournId={tournId}
          event={division.event}
          rounds={division.rounds}
          allRounds={rounds}
          preferred={eventMatchesPreferred(division.event, preferred)}
        />
      ))}
    </div>
  );
}

function mergeDivisions(byEvent: Record<string, ResultsIndexEvent>, rounds: PublishedRound[]) {
  const divisions = new Map<number, { event: ResultsIndexEvent; rounds: PublishedRound[] }>();
  for (const event of Object.values(byEvent)) {
    if (!event?.id) continue;
    divisions.set(event.id, { event: { ...event, ResultSets: event.ResultSets ?? [] }, rounds: [] });
  }
  for (const round of rounds) {
    const current = divisions.get(round.Event.id) ?? {
      event: { id: round.Event.id, name: round.Event.name, abbr: round.Event.abbr, type: round.Event.type, ResultSets: [] },
      rounds: [],
    };
    current.rounds.push(round);
    divisions.set(round.Event.id, current);
  }
  return [...divisions.values()].filter((d) => d.event.ResultSets.length > 0 || d.rounds.length > 0);
}

function usePreferredFormat(): PreferredFormat | null {
  const [preferred, setPreferred] = useState<PreferredFormat | null>(null);
  useEffect(() => {
    setPreferred(readPreferredDebateStyle());
    const onStorage = (event: StorageEvent) => {
      if (event.key === "settings" || event.key === null) setPreferred(readPreferredDebateStyle());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  return preferred;
}

/**
 * One division: preferred-format highlight, top elim places, result sheets,
 * prelim pairing links, and the elimination bracket when elim rounds exist.
 */
function EventResultsSection({
  tournId,
  event,
  rounds,
  allRounds,
  preferred,
}: {
  tournId: number;
  event: ResultsIndexEvent;
  rounds: PublishedRound[];
  allRounds: PublishedRound[];
  preferred: boolean;
}) {
  const { client, hrefs, Link } = useTournaments();
  const live = isLiveDemo(tournId);
  const now = useNow(live ? 2000 : 60_000);
  const finals = pickResultSets(event.ResultSets).finals;
  const placesState = useApi(`results-hub-finals:${tournId}:${finals?.id ?? "none"}`, (signal) =>
    finals
      ? client
          .resultSet(tournId, finals.id, signal)
          .then((found) => found[0] ?? null)
          .catch(() => null)
      : Promise.resolve(null),
  );
  const prelims = rounds.filter((round) => !isElimRound(round.type)).sort((a, b) => a.name - b.name);
  const hasElims = rounds.some((round) => isElimRound(round.type));
  return (
    <div data-preferred-format={preferred ? "true" : undefined} className={cn(preferred && "rounded-xl ring-2 ring-primary")}>
      <Section
        title={`${event.name} (${event.abbr})`}
        actions={preferred ? <span className="text-xs font-medium text-primary">Your format</span> : undefined}
      >
        {finals ? (
          placesState.status === "loading" ? (
            <p className="border-b px-4 py-2 text-xs text-muted-foreground" role="status">
              Loading top places…
            </p>
          ) : placesState.status === "ready" && placesState.data?.results?.length ? (
            <TopElimPlaces results={placesState.data.results} />
          ) : null
        ) : null}
        {event.ResultSets.length > 0 ? (
          <ul className="divide-y text-sm">
            {event.ResultSets.map((rs) => (
              <li key={rs.id}>
                <Link
                  href={hrefs.resultSet(tournId, rs.id)}
                  className="flex justify-between gap-2 px-4 py-2 transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  <span>{rs.label || rs.tag}</span>
                  <span className="text-xs text-muted-foreground">{formatDate(rs.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        {prelims.length > 0 ? (
          <ul className="flex flex-wrap gap-2 border-t p-3">
            {prelims.map((round) => (
              <li key={round.id}>
                <Link
                  href={hrefs.round(tournId, event.abbr, round.name)}
                  className={buttonVariants({
                    variant: "outline",
                    size: "sm",
                    className: live ? "h-auto min-w-28 flex-col items-start py-1.5" : undefined,
                  })}
                >
                  {roundDisplayLabel(round.label, round.name)}
                  {live && <LiveRoundBadge roundId={round.id} eventAbbr={event.abbr} eventType={event.type} now={now} />}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        {hasElims ? (
          <div className="border-t p-2">
            <ElimBracket tournId={tournId} eventAbbr={event.abbr} rounds={allRounds} />
          </div>
        ) : null}
      </Section>
    </div>
  );
}

/** The demo tournament's simulated live rounds: each event's latest round in progress, linking to its pairings. */
function LiveNow({ tournId }: { tournId: number }) {
  const { client } = useTournaments();
  const state = useApi(`rounds:${tournId}`, (signal) => client.rounds(tournId, signal));
  return state.status === "ready" && Array.isArray(state.data) ? <LiveNowList tournId={tournId} rounds={state.data} /> : null;
}

export function LiveNowList({ tournId, rounds, at }: { tournId: number; rounds: PublishedRound[]; at?: number }) {
  const { hrefs, Link } = useTournaments();
  const ticking = useNow(2000);
  const now = at ?? ticking;
  if (now === null) return null;
  const latest = new Map<number, PublishedRound>();
  for (const round of rounds) {
    if (liveRoundState(round.id, round.Event.abbr, round.Event.type, now).phase !== "live") continue;
    const seen = latest.get(round.Event.id);
    if (!seen || round.name > seen.name) latest.set(round.Event.id, round);
  }
  if (latest.size === 0) return null;
  return (
    <Section title="Live now (simulated)">
      <ul className="grid gap-2 p-4 sm:grid-cols-2 md:grid-cols-4">
        {[...latest.values()]
          .sort((a, b) => a.Event.name.localeCompare(b.Event.name))
          .map((round) => (
            <li key={round.id}>
              <Link
                href={hrefs.round(tournId, round.Event.abbr, round.name)}
                className="block rounded-md border px-3 py-2 text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                <span className="font-medium">
                  {round.Event.abbr} · {round.label || `Round ${round.name}`}
                </span>
                <LiveRoundBadge roundId={round.id} eventAbbr={round.Event.abbr} eventType={round.Event.type} now={now} />
              </Link>
            </li>
          ))}
      </ul>
    </Section>
  );
}
