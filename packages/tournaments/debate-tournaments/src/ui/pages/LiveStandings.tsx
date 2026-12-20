"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { movement, type EventStandings, type SpeakerStanding, type TeamStanding } from "../live-standings";
import { Badge, Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, cn, tabsListClass, tabsTriggerClass } from "../primitives";
import { Section, useLiveApi, useTournaments } from "../shared";

/** How often the standings re-read the posted ballots while a tournament is running. */
export const LIVE_STANDINGS_INTERVAL_MS = 30_000;
/** Rows shown before "Show all". */
export const SEEDS_SHOWN = 16;
export const SPEAKERS_SHOWN = 10;

const HOUR = 3_600_000;

/**
 * Whether a tournament is running at `now`: from an hour before its start to
 * the end of its last day (plus a few hours for late elims). Unknown dates
 * count as running, so a missing invite date never stops the refresh.
 */
export function tournamentIsRunning(start: string | null | undefined, end: string | null | undefined, now = Date.now()): boolean {
  const from = start ? Date.parse(start) : NaN;
  const to = end ? Date.parse(end) : NaN;
  if (Number.isFinite(from) && now < from - HOUR) return false;
  if (Number.isFinite(to) && now > to + 12 * HOUR) return false;
  return true;
}

const timeLabel = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

/**
 * Live seeds and top speakers per event, worked out from the prelim ballots
 * posted so far and re-read every 30 seconds while the tournament runs.
 * Renders nothing until at least one ballot is in.
 */
export function LiveStandings({ tournId, start, end }: { tournId: number; start?: string | null; end?: string | null }) {
  const { client } = useTournaments();
  const running = tournamentIsRunning(start, end);
  const live = useLiveApi(`live-standings:${tournId}`, (signal) => client.liveStandings(tournId, signal), running ? LIVE_STANDINGS_INTERVAL_MS : null);
  if (live.state.status !== "ready" || live.state.data.length === 0) return null;
  return (
    <LiveStandingsView
      events={live.state.data}
      running={running}
      updatedAt={live.updatedAt}
      refreshing={live.refreshing}
      onRefresh={live.refresh}
    />
  );
}

export function LiveStandingsView({
  events,
  running,
  updatedAt,
  refreshing = false,
  onRefresh,
}: {
  events: EventStandings[];
  running: boolean;
  updatedAt: number | null;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const event = events.find((e) => e.eventId === picked) ?? events[0];
  if (!event) return null;
  return (
    <Section
      id="live-standings"
      title={running ? "Live standings" : "Prelim standings"}
      actions={
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {running && (
            <Badge className="gap-1 border-transparent bg-destructive text-white">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" aria-hidden />
              Live
            </Badge>
          )}
          {updatedAt !== null && <span>Updated {timeLabel.format(updatedAt)}</span>}
          {onRefresh && (
            <Button variant="ghost" className="h-7 px-2" onClick={onRefresh} disabled={refreshing} aria-label="Refresh standings">
              <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} aria-hidden />
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-3 p-4">
        {events.length > 1 && (
          <div className={cn(tabsListClass, "flex-wrap")} role="tablist" aria-label="Event">
            {events.map((e) => (
              <button
                key={e.eventId}
                type="button"
                role="tab"
                aria-selected={e.eventId === event.eventId}
                className={tabsTriggerClass(e.eventId === event.eventId)}
                onClick={() => setPicked(e.eventId)}
              >
                {e.eventAbbr}
              </button>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground" data-testid="standings-progress">
          {event.eventName}
          {event.latestRound && (
            <>
              {" · through "}
              {event.latestRound.label}
              {event.latestRound.ballotsIn < event.latestRound.ballotsExpected
                ? ` (${event.latestRound.ballotsIn} of ${event.latestRound.ballotsExpected} debates in)`
                : " (all debates in)"}
            </>
          )}
          {" · unofficial, from posted ballots"}
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          <SeedsTable teams={event.teams} />
          <SpeakersTable speakers={event.speakers} />
        </div>
      </div>
    </Section>
  );
}

function Move({ current, previous }: { current: number; previous: number | null }) {
  const label = movement(current, previous);
  if (!label) return null;
  return <span className={cn("ml-1 text-[10px]", label.startsWith("▲") ? "text-emerald-600" : "text-destructive")}>{label}</span>;
}

const pts = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function SeedsTable({ teams }: { teams: TeamStanding[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? teams : teams.slice(0, SEEDS_SHOWN);
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold">Seeds</h3>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-12">Seed</TableHead>
            <TableHead>Team</TableHead>
            <TableHead className="text-right">W–L</TableHead>
            <TableHead className="text-right" title="Ballots won">Ballots</TableHead>
            <TableHead className="text-right" title="Points with the best and worst round dropped">HL pts</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((t) => (
            <TableRow key={t.entryId} data-testid="seed-row">
              <TableCell className="tabular-nums">
                {t.seed}
                <Move current={t.seed} previous={t.previousSeed} />
              </TableCell>
              <TableCell>
                <span className="font-medium">{t.code}</span>
                {t.school && <span className="block text-xs text-muted-foreground">{t.school}</span>}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {t.wins}–{t.losses}
              </TableCell>
              <TableCell className="text-right tabular-nums">{t.ballotsWon}</TableCell>
              <TableCell className="text-right tabular-nums" title={`Total ${pts(t.totalPoints)}`}>
                {pts(t.highLowPoints)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {teams.length > SEEDS_SHOWN && (
        <Button variant="ghost" className="mt-1 h-7 px-2 text-xs" onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `Show all ${teams.length}`}
        </Button>
      )}
    </div>
  );
}

function SpeakersTable({ speakers }: { speakers: SpeakerStanding[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? speakers : speakers.slice(0, SPEAKERS_SHOWN);
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold">Top speakers</h3>
      {speakers.length === 0 ? (
        <p className="py-2 text-xs text-muted-foreground">No speaker points posted yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">#</TableHead>
              <TableHead>Speaker</TableHead>
              <TableHead className="text-right" title="Points with the best and worst round dropped">HL</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Avg</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((s) => (
              <TableRow key={s.key} data-testid="speaker-row">
                <TableCell className="tabular-nums">
                  {s.place}
                  <Move current={s.place} previous={s.previousPlace} />
                </TableCell>
                <TableCell>
                  <span className="font-medium">{s.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {s.entryCode}
                    {s.school && s.school !== s.entryCode ? ` · ${s.school}` : ""}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{pts(s.highLowPoints)}</TableCell>
                <TableCell className="text-right tabular-nums">{pts(s.totalPoints)}</TableCell>
                <TableCell className="text-right tabular-nums">{s.average.toFixed(2)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {speakers.length > SPEAKERS_SHOWN && (
        <Button variant="ghost" className="mt-1 h-7 px-2 text-xs" onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `Show all ${speakers.length}`}
        </Button>
      )}
    </div>
  );
}
