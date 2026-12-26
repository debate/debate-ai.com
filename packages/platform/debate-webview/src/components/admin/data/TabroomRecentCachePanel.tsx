"use client";

/**
 * @fileoverview Admin card that caches each Tabroom season's tournaments into SQL.
 *
 * Each click runs batches against `/api/admin/tabroom-recent-cache` until the walk
 * finishes or Stop is pressed; the server remembers the season cursor and which
 * tournaments are still pending. A stopped run resumes at the next pending tournament.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { History, Loader2, RotateCcw, Square } from "lucide-react";
import { Badge } from "../../../ui/primitives/badge";
import { Button } from "../../../ui/primitives/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";

const API = "/api/admin/tabroom-recent-cache";

interface RecentCacheStatus {
  credentialsConfigured: boolean;
  paused: boolean;
  season: string | null;
  seasonsDone: number;
  tournamentsCached: number;
  lastRunAt: number | null;
  lastError: string | null;
  done: boolean;
}

/** Alias for the API response (same shape as RecentCacheStatus). */
type CacheBatch = RecentCacheStatus;

interface CacheBatch {
  action: string;
  season: string | null;
  tournId: number | null;
  tournamentName: string | null;
  listed: number;
  payloadsSaved: number;
  requests: number;
  pendingInSeason: number;
  seasonsDone: number;
  done: boolean;
  error: string | null;
}

function formatBatch(batch: CacheBatch): string {
  if (batch.action === "cached") {
    return `Cached ${batch.season ?? "—"} (${batch.payloadsSaved} tournaments)`;
  }
  return batch.error ? `Idle: ${batch.error}` : "Idle";
}

/** Stops a run after this many batches in a row that saved nothing useful. */
const MAX_IDLE_BATCHES = 5;

export function TabroomRecentCachePanel() {
  const [status, setStatus] = useState<RecentCacheStatus | null>(null);
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const stop = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(API, { credentials: "include" });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || "Failed to load Tabroom recent cache");
      setStatus(body as RecentCacheStatus);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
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
    return json as RecentCacheStatus;
  };

  const run = async () => {
    stop.current = false;
    setRunning(true);
    setError(null);
    setLog([]);
    let idle = 0;
    try {
      if (status?.paused) await post({ action: "resume" });
      while (!stop.current) {
        const batch = (await post({ action: "cache" })) as RecentCacheStatus;
        setLog((current) => [formatBatch(batch), ...current].slice(0, 40));
        if (batch.error && batch.payloadsSaved === 0 && batch.listed === 0) {
          idle += 1;
        } else {
          idle = batch.payloadsSaved === 0 && batch.action === "cached" ? idle + 1 : 0;
        }
        if (batch.done || batch.action === "finished" || batch.action === "paused") break;
        if (idle >= MAX_IDLE_BATCHES) break;
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
      load();
    }
  };

  const pause = async () => {
    stop.current = true;
    try {
      await post({ action: "pause" });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      load();
    }
  };

  const reset = async (clear: boolean) => {
    stop.current = true;
    setError(null);
    try {
      const next = (await post({ action: "reset", clear })) as RecentCacheStatus;
      setStatus(next);
      setLog([clear ? "Cleared cache and reset to the newest season" : "Reset cursor to the newest season"]);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="size-5" aria-hidden /> Cache recent tournaments
        </CardTitle>
        <CardDescription>
          Cache recent Tabroom seasons' tournaments into SQL so the public
          `/api/tabroom/rest/tourns` list and tournament pages serve them from
          SQL instead of hitting api.tabroom.com live. Newest season first:
          list tournaments with published results, then cache each tournament's
          invite, rounds, result sets and round results in SQL. Uses the Tabroom
          login under Service logins (or the <code>TABROOM_API_KEY</code> secret).
          A stopped run resumes at the next pending tournament.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {status ? (
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge variant={status.credentialsConfigured ? "secondary" : "destructive"}>
              {status.credentialsConfigured ? "Tabroom session set" : "No Tabroom session"}
            </Badge>
            <Badge variant={status.done ? "secondary" : "outline"}>
              {status.done
                ? "Walk complete"
                : status.paused
                  ? "Paused"
                  : status.season
                    ? `Season ${status.season}`
                    : "Not started"}
            </Badge>
            <Badge variant="outline">{status.tournamentsCached.toLocaleString()} tournaments cached</Badge>
            {status.season && status.seasonsDone > 0 ? (
              <Badge variant="outline">{status.seasonsDone.toLocaleString()} seasons</Badge>
            ) : null}
          </div>
        ) : null}

        {status?.lastRunAt ? (
          <p className="text-xs text-muted-foreground">
            Last run {new Date(status.lastRunAt * 1000).toLocaleString()}
            {status.lastError ? ` — ${status.lastError}` : ""}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button onClick={run} disabled={running || !status?.credentialsConfigured || status?.done}>
            {running ? <Loader2 className="animate-spin" aria-hidden /> : <History aria-hidden />}
            {running ? "Caching…" : status?.done ? "Complete" : "Start cache"}
          </Button>
          {running ? (
            <Button variant="ghost" onClick={pause}>
              <Square aria-hidden /> Stop
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => reset(true)} disabled={running}>
            Clear &amp; restart
          </Button>
        </div>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        {log.length ? (
          <ul className="max-h-40 space-y-0.5 overflow-y-auto rounded-md border bg-muted/40 p-2 font-mono text-xs">
            {log.map((line, i) => (
              <li key={`${i}-${line.slice(0, 24)}`}>{line}</li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
