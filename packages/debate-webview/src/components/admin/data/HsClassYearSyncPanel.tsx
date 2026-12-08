"use client";

/**
 * @fileoverview Admin card that infers each current-season HS or college
 * debater's class year (Freshman / Sophomore / Junior / Senior) from prior
 * Extinction.GG rankings seasons. Params are selectable; each Start click
 * runs batches against `/api/admin/hs-class-year-sync` until the queue
 * finishes or Stop is pressed.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Square } from "lucide-react";
import { Badge } from "../../../ui/primitives/badge";
import { Button } from "../../../ui/primitives/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";
import { Input } from "../../../ui/primitives/input";

const API = "/api/admin/hs-class-year-sync";

const FORMAT_OPTIONS: Array<{ id: string; label: string }> = [
  { id: "hspf", label: "Public Forum" },
  { id: "hsld", label: "Lincoln-Douglas" },
  { id: "hspolicy", label: "HS Policy" },
  { id: "collegepolicy", label: "College Policy" },
];

interface JobParams {
  formats: string[];
  seasons: number[];
}

interface SyncStatus {
  paused: boolean;
  status: string;
  params: JobParams;
  unitIndex: number;
  unitsTotal: number;
  unitsDone: number;
  current: {
    format: string;
    season: number;
    status: string;
    appearances: number;
    error: string | null;
  } | null;
  lastRunAt: number | null;
  lastError: string | null;
  lastMessage: string | null;
  startedAt: number | null;
  finishedAt: number | null;
  done: boolean;
  guessesWritten: number;
}

interface SyncBatch {
  action: string;
  label: string | null;
  message: string;
  done: boolean;
  error: string | null;
  appearances: number;
  unitsDone: number;
  unitsTotal: number;
  guessesWritten: number;
}

function seasonRangeLabel(seasons: number[]): string {
  if (!seasons.length) return "—";
  const newest = Math.max(...seasons);
  const oldest = Math.min(...seasons);
  if (newest === oldest) return `${newest - 1}-${String(newest % 100).padStart(2, "0")}`;
  return `${oldest - 1}-${String(oldest % 100).padStart(2, "0")} … ${newest - 1}-${String(newest % 100).padStart(2, "0")}`;
}

export function HsClassYearSyncPanel() {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [formats, setFormats] = useState<string[]>(FORMAT_OPTIONS.map((f) => f.id));
  const [seasonCount, setSeasonCount] = useState(4);
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(API, { credentials: "include" });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || "Failed to load class-year sync status");
      const next = body as SyncStatus;
      setStatus(next);
      setFormats(next.params.formats);
      setSeasonCount(next.params.seasons.length || 4);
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

  /** Current season plus prior seasons (July boundary). */
  const buildSeasons = (count: number): number[] => {
    const now = new Date();
    const currentEnd = now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear();
    return Array.from({ length: Math.max(1, count) }, (_, i) => currentEnd - i);
  };

  const configure = async () => {
    setError(null);
    try {
      const next = (await post({
        action: "configure",
        formats,
        seasons: buildSeasons(seasonCount),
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
      await post({
        action: "configure",
        formats,
        seasons: buildSeasons(seasonCount),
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
      setLog([clear ? "Cleared appearances/guesses and reconfigured" : "Reset queue to the first unit"]);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const toggleFormat = (id: string) => {
    setFormats((current) => (current.includes(id) ? current.filter((f) => f !== id) : [...current, id]));
  };

  const canStart = formats.length > 0 && !running;

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Infer debater class years</CardTitle>
        <CardDescription>
          Scan Extinction.GG HS and college rankings seasons for every debater,
          then map the span from their first ranked season through the current
          season onto Freshman / Sophomore / Junior / Senior (shown under each
          name on team pages). Defaults: PF + LD + HS Policy + College Policy,
          current season plus the prior three. No Tabroom login required —
          reuses saved rankings history when present.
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

        <label className="flex max-w-xs flex-col gap-1 text-sm">
          <span className="text-muted-foreground">Seasons to scan (current + prior)</span>
          <Input
            type="number"
            min={1}
            max={12}
            value={seasonCount}
            disabled={running}
            onChange={(e) => setSeasonCount(Number(e.target.value) || 4)}
          />
        </label>

        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge variant="secondary">Rankings history</Badge>
          {status && (
            <>
              <span>
                {status.unitsDone}/{status.unitsTotal || "—"} units done
              </span>
              <span>{seasonRangeLabel(status.params.seasons)}</span>
              {status.guessesWritten > 0 && <span>{status.guessesWritten} guesses stored</span>}
              {status.current && (
                <span>
                  Current: {status.current.format} {status.current.season}
                </span>
              )}
            </>
          )}
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}
        {status?.lastError && !error && <p className="text-sm text-destructive">{status.lastError}</p>}
        {status?.lastMessage && <p className="text-sm text-muted-foreground">{status.lastMessage}</p>}

        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => void run()} disabled={!canStart}>
            {running ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Running…
              </>
            ) : status?.paused ? (
              "Resume"
            ) : (
              "Find class years for all"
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
      </CardContent>
    </Card>
  );
}
