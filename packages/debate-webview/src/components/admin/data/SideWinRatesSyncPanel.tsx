"use client";

/**
 * @fileoverview Admin card that fills Aff/Neg/Elim win rates for top-N ranked
 * teams across formats and seasons via Tabroom ballots and Extinction.GG /
 * NPDL rankings. Params are selectable; each Start click runs batches against
 * `/api/admin/side-win-rates-sync` until the queue finishes, a hard error, or
 * Stop is pressed.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Square } from "lucide-react";
import { Badge } from "../../../ui/primitives/badge";
import { Button } from "../../../ui/primitives/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";
import { Input } from "../../../ui/primitives/input";

const API = "/api/admin/side-win-rates-sync";

const FORMAT_OPTIONS: Array<{ id: string; label: string }> = [
  { id: "pf", label: "Public Forum" },
  { id: "ld", label: "Lincoln-Douglas" },
  { id: "policy", label: "HS Policy" },
  { id: "college", label: "College Policy" },
  { id: "parli", label: "Parli" },
];

interface JobParams {
  formats: string[];
  seasons: number[];
  teamLimit: number;
  useTabroom: boolean;
  useExtinction: boolean;
  maxTournaments?: number;
}

interface SyncStatus {
  credentialsConfigured: boolean;
  paused: boolean;
  status: string;
  params: JobParams;
  unitIndex: number;
  unitsTotal: number;
  unitsDone: number;
  current: {
    format: string;
    season: number;
    label: string;
    status: string;
    tournamentCount: number;
    tournamentsDone: number;
    teamsWithRates: number;
    error: string | null;
  } | null;
  lastRunAt: number | null;
  lastError: string | null;
  lastMessage: string | null;
  startedAt: number | null;
  finishedAt: number | null;
  done: boolean;
  recentResults: Array<{
    format: string;
    season: number;
    label: string;
    teamsWithRates: number;
    sources: string[];
  }>;
}

interface SyncBatch {
  action: string;
  label: string | null;
  message: string;
  done: boolean;
  error: string | null;
  teamsWithRates: number;
  unitsDone: number;
  unitsTotal: number;
}

function seasonRangeLabel(seasons: number[]): string {
  if (!seasons.length) return "—";
  const newest = Math.max(...seasons);
  const oldest = Math.min(...seasons);
  if (newest === oldest) return `${newest - 1}-${String(newest % 100).padStart(2, "0")}`;
  return `${oldest - 1}-${String(oldest % 100).padStart(2, "0")} … ${newest - 1}-${String(newest % 100).padStart(2, "0")}`;
}

export function SideWinRatesSyncPanel() {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [formats, setFormats] = useState<string[]>(FORMAT_OPTIONS.map((f) => f.id));
  const [teamLimit, setTeamLimit] = useState(100);
  const [seasonCount, setSeasonCount] = useState(10);
  const [useTabroom, setUseTabroom] = useState(true);
  const [useExtinction, setUseExtinction] = useState(true);
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(API, { credentials: "include" });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || "Failed to load side-win-rates sync status");
      const next = body as SyncStatus;
      setStatus(next);
      setFormats(next.params.formats);
      setTeamLimit(next.params.teamLimit);
      setSeasonCount(next.params.seasons.length || 10);
      setUseTabroom(next.params.useTabroom);
      setUseExtinction(next.params.useExtinction);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const post = async (body: Record<string, unknown>) => {
    const res = await fetch(API, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((json as { error?: string })?.error || `HTTP ${res.status}`);
    return json;
  };

  /** Prior seasons only (matches `defaultSideWinRateSeasons` / July season boundary). */
  const buildSeasons = (count: number): number[] => {
    const now = new Date();
    const currentEnd = now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear();
    return Array.from({ length: Math.max(1, count) }, (_, i) => currentEnd - 1 - i);
  };

  const configure = async () => {
    setError(null);
    try {
      const next = (await post({
        action: "configure",
        formats,
        seasons: buildSeasons(seasonCount),
        teamLimit,
        useTabroom,
        useExtinction,
      })) as SyncStatus;
      setStatus(next);
      setLog([`Configured ${next.unitsTotal} format×season units`]);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const run = async () => {
    stop.current = false;
    setRunning(true);
    setError(null);
    setLog([]);
    try {
      // Apply current form params before running.
      await post({
        action: "configure",
        formats,
        seasons: buildSeasons(seasonCount),
        teamLimit,
        useTabroom,
        useExtinction,
      });
      if (status?.paused) await post({ action: "resume" });
      while (!stop.current) {
        const batch = (await post({ action: "batch" })) as SyncBatch;
        setLog((current) => [batch.message || batch.action, ...current].slice(0, 40));
        if (batch.error && batch.action === "error") throw new Error(batch.error);
        if (batch.done || batch.action === "finished" || batch.action === "paused") break;
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
      void load();
    }
  };

  const pause = async () => {
    stop.current = true;
    try {
      await post({ action: "pause" });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      void load();
    }
  };

  const reset = async (clear: boolean) => {
    stop.current = true;
    setError(null);
    try {
      const next = (await post({ action: "reset", clear })) as SyncStatus;
      setStatus(next);
      setLog([clear ? "Cleared results and reconfigured defaults" : "Reset queue to the first unit"]);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const toggleFormat = (id: string) => {
    setFormats((current) => (current.includes(id) ? current.filter((f) => f !== id) : [...current, id]));
  };

  const credsOk = status?.credentialsConfigured ?? false;
  const canStart = formats.length > 0 && (useTabroom || useExtinction) && !running;

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Sync Aff / Neg / Elim win rates</CardTitle>
        <CardDescription>
          For the top-N ranked teams in each selected format and season, read Tabroom ballots and
          Extinction.GG (or NPDL seasons already in D1 for Parli) rankings, then store Aff / Neg /
          Aff Elim / Neg Elim rates in D1. Parli needs NPDL rows seeded or cron-scraped first
          (<code className="text-xs">bun run db:seed:rankings</code>). Defaults: all five formats,
          last 10 prior seasons, top 100. Needs a Tabroom session under Service logins (or{" "}
          <code className="text-xs">TABROOM_API_KEY</code>).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {FORMAT_OPTIONS.map((f) => {
            const on = formats.includes(f.id);
            return (
              <Button
                key={f.id}
                type="button"
                size="sm"
                variant={on ? "default" : "outline"}
                onClick={() => toggleFormat(f.id)}
                disabled={running}
              >
                {f.label}
              </Button>
            );
          })}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">Top N teams</span>
            <Input
              type="number"
              min={1}
              max={500}
              value={teamLimit}
              disabled={running}
              onChange={(e) => setTeamLimit(Number(e.target.value) || 100)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">Prior seasons (count)</span>
            <Input
              type="number"
              min={1}
              max={20}
              value={seasonCount}
              disabled={running}
              onChange={(e) => setSeasonCount(Number(e.target.value) || 10)}
            />
          </label>
        </div>

        <div className="flex flex-col gap-2 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={useTabroom}
              disabled={running}
              onChange={(e) => setUseTabroom(e.target.checked)}
            />
            Tabroom API (ballots &amp; circuit calendars)
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={useExtinction}
              disabled={running}
              onChange={(e) => setUseExtinction(e.target.checked)}
            />
            Extinction.GG rankings (HS Elo + college policy)
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge variant={credsOk ? "secondary" : "destructive"}>
            {credsOk ? "Tabroom session ready" : "No Tabroom session"}
          </Badge>
          {status && (
            <>
              <span>
                {status.unitsDone}/{status.unitsTotal || "—"} units done
              </span>
              <span>{seasonRangeLabel(status.params.seasons)}</span>
              {status.current && (
                <span>
                  Current: {status.current.label} ({status.current.tournamentsDone}/
                  {status.current.tournamentCount} tournaments)
                </span>
              )}
            </>
          )}
        </div>

        {!credsOk && (
          <p className="text-sm text-destructive">
            Save a Tabroom login under Admin → Service logins, or set the Worker secret{" "}
            <code className="text-xs">TABROOM_API_KEY</code> (TabroomToken cookie). Without it the job
            fails clearly when reading ballots.
          </p>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}
        {status?.lastError && !error && <p className="text-sm text-destructive">{status.lastError}</p>}
        {status?.lastMessage && <p className="text-sm text-muted-foreground">{status.lastMessage}</p>}

        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => void run()} disabled={!canStart || (!credsOk && useTabroom)}>
            {running ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Running…
              </>
            ) : status?.paused ? (
              "Resume"
            ) : (
              "Start sync"
            )}
          </Button>
          <Button type="button" variant="outline" onClick={() => void pause()} disabled={!running}>
            <Square className="mr-2 h-4 w-4" /> Stop
          </Button>
          <Button type="button" variant="outline" onClick={() => void configure()} disabled={running}>
            Apply params
          </Button>
          <Button type="button" variant="outline" onClick={() => void reset(false)} disabled={running}>
            Reset cursor
          </Button>
          <Button type="button" variant="outline" onClick={() => void reset(true)} disabled={running}>
            Clear &amp; reconfigure
          </Button>
        </div>

        {log.length > 0 && (
          <ul className="max-h-48 overflow-auto rounded border p-2 font-mono text-xs">
            {log.map((line, i) => (
              <li key={`${i}-${line.slice(0, 24)}`}>{line}</li>
            ))}
          </ul>
        )}

        {status && status.recentResults.length > 0 && (
          <div className="space-y-1 text-sm">
            <p className="font-medium">Recent results</p>
            <ul className="space-y-1 text-muted-foreground">
              {status.recentResults.map((r) => (
                <li key={`${r.format}-${r.season}`}>
                  {r.label}: {r.teamsWithRates} teams
                  {r.sources.length ? ` · ${r.sources.join("; ")}` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
