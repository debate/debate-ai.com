"use client";

/**
 * @fileoverview Admin card that matches every round video to a tournament
 * bracket on College Debate Results or Tabroom, then lists matched and
 * unmatched videos with a retry. Steps `POST /api/admin/videos/tournament-brackets`.
 * @module components/TournamentBracketsPanel
 */

import { useEffect, useRef, useState } from "react";
import { Button } from "../ui/primitives/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/primitives/card";

interface StepResult {
  checked: number;
  statuses: Record<string, number>;
  remaining: number;
  total: number;
}

export interface TournamentBracketsProgress {
  checked: number;
  statuses: Record<string, number>;
  remaining: number;
  finished: boolean;
  stopped: boolean;
}

const STATUS_LABELS: [string, string][] = [
  ["matched", "matched"],
  ["not_found", "not found"],
  ["ambiguous", "ambiguous"],
  ["error", "failed"],
];

/** `"Done: 1,480 checked — 1,201 matched, 200 not found."` */
export function formatTournamentBracketsProgress(p: TournamentBracketsProgress): string {
  const head = p.finished
    ? `Done: ${p.checked.toLocaleString()} checked`
    : p.stopped
      ? `Stopped after ${p.checked.toLocaleString()} (${p.remaining.toLocaleString()} left — press again to continue)`
      : `${p.checked.toLocaleString()} checked, ${p.remaining.toLocaleString()} to go`;
  const parts = STATUS_LABELS.filter(([key]) => p.statuses[key]).map(
    ([key, label]) => `${p.statuses[key].toLocaleString()} ${label}`,
  );
  return `${head}${parts.length ? ` — ${parts.join(", ")}` : ""}.`;
}

export interface BracketListVideo {
  videoId: string;
  title: string;
  tournament: string | null;
  roundLevel: string | null;
  seasonYear: number | null;
  status: string;
  source: string | null;
  tournamentId: number | null;
}

const LISTS: [status: string, label: string][] = [
  ["matched", "Matched"],
  ["not_found", "Not found"],
  ["ambiguous", "Ambiguous"],
  ["error", "Failed"],
];

const seasonLabel = (year: number | null) => (year ? `${year - 1}-${String(year).slice(-2)}` : "");

function BracketList({ status }: { status: string }) {
  const [state, setState] = useState<{ rows: BracketListVideo[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setState(null);
    setError(null);
    fetch(`/api/admin/videos/tournament-brackets?status=${encodeURIComponent(status)}`)
      .then(async (res) => {
        const data = (await res.json()) as { rows?: BracketListVideo[]; total?: number; error?: string };
        if (!res.ok) throw new Error(data?.error || "Could not load the list");
        if (live) setState({ rows: data.rows ?? [], total: data.total ?? 0 });
      })
      .catch((err: Error) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [status]);

  if (error) return <p className="text-destructive text-sm">{error}</p>;
  if (!state) return <p className="text-muted-foreground text-sm">Loading…</p>;
  if (state.rows.length === 0) return <p className="text-muted-foreground text-sm">None.</p>;
  return (
    <div className="flex flex-col gap-1" data-testid="tournament-brackets-list">
      <p className="text-muted-foreground text-xs">
        {state.total.toLocaleString()} round{state.total === 1 ? "" : "s"}
        {state.total > state.rows.length ? `, showing the first ${state.rows.length.toLocaleString()}` : ""}.
      </p>
      <ul className="max-h-96 overflow-y-auto rounded border text-sm divide-y">
        {state.rows.map((row) => (
          <li key={row.videoId} className="flex flex-wrap items-baseline gap-x-2 px-2 py-1">
            <span className="text-muted-foreground text-xs tabular-nums">{seasonLabel(row.seasonYear)}</span>
            <span className="font-medium">
              {row.tournament}
              {row.roundLevel ? ` · ${row.roundLevel}` : ""}
            </span>
            {row.tournamentId != null && (
              <span className="text-muted-foreground text-xs">
                {row.source} #{row.tournamentId}
              </span>
            )}
            <a
              href={`/videos/watch/${encodeURIComponent(row.videoId)}`}
              target="_blank"
              rel="noreferrer"
              className="text-muted-foreground min-w-0 truncate text-xs underline"
              title={row.title}
            >
              {row.title}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TournamentBracketsPanel() {
  const [list, setList] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef(false);

  const run = async (recheck: boolean) => {
    setRunning(true);
    setError(null);
    setProgress(null);
    stopRef.current = false;
    const since = recheck ? Math.floor(Date.now() / 1000) : 0;
    const totals: TournamentBracketsProgress = {
      checked: 0,
      statuses: {},
      remaining: 0,
      finished: false,
      stopped: false,
    };
    try {
      for (;;) {
        const res = await fetch("/api/admin/videos/tournament-brackets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ since }),
        });
        const data = (await res.json()) as StepResult & { error?: string; details?: string };
        if (!res.ok) throw new Error(data?.details || data?.error || "Match failed");
        totals.checked += data.checked;
        for (const [key, n] of Object.entries(data.statuses ?? {})) totals.statuses[key] = (totals.statuses[key] ?? 0) + n;
        totals.remaining = data.remaining;
        totals.finished = data.remaining === 0 || data.checked === 0;
        totals.stopped = !totals.finished && stopRef.current;
        setProgress(formatTournamentBracketsProgress(totals));
        if (totals.finished || totals.stopped) break;
      }
    } catch (err) {
      setError(`${(err as Error).message} — press "Match tournament brackets" to pick up where it stopped.`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <Card data-testid="tournament-brackets-panel">
      <CardHeader>
        <CardTitle>Match tournament brackets</CardTitle>
        <CardDescription>
          Matches every round video to a tournament on College Debate Results (college) or Tabroom
          (high school Policy, PF, LD and Parliamentary) from the video&rsquo;s tournament name and
          season. Ambiguous names are skipped. The watch page then offers View tournament bracket
          when the tournament name is clicked. Recheck all retries every round, including ones that
          did not match.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => run(false)} disabled={running} variant="outline">
            {running ? "Matching…" : "Match tournament brackets"}
          </Button>
          <Button
            onClick={() => run(true)}
            disabled={running}
            variant="ghost"
            title="Match every round again, including ones already checked"
          >
            Recheck all
          </Button>
          {running && (
            <Button onClick={() => (stopRef.current = true)} variant="ghost">
              Stop
            </Button>
          )}
        </div>
        {progress && <p className="text-muted-foreground text-sm">{progress}</p>}
        {error && <p className="text-destructive text-sm">{error}</p>}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Show rounds:</span>
          {LISTS.map(([status, label]) => (
            <Button
              key={status}
              size="sm"
              variant={list === status ? "secondary" : "ghost"}
              aria-pressed={list === status}
              onClick={() => setList((current) => (current === status ? null : status))}
            >
              {label}
            </Button>
          ))}
        </div>
        {list && <BracketList key={`${list}-${running}`} status={list} />}
      </CardContent>
    </Card>
  );
}
