"use client";

/**
 * @fileoverview Admin card that caches each Tabroom season's tournaments into SQL.
 *
 * The "Start cache" button posts to `/api/admin/tabroom-recent-cache`
 * with { action: "cache" }, which lists the current season's tournaments
 * from Tabroom and caches them in SQL (hosted `tourn` table plus the
 * `tabroom_recent_tournaments` cache table). Status shows whether a Tabroom
 * login is configured and how many tournaments are cached.
 */

import { useCallback, useEffect, useState } from "react";
import { History, Loader2 } from "lucide-react";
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

interface RecentCacheResult {
  action: string;
  seasons: Array<{ season: string; tournaments: number; error: string | null }>;
  totalTournaments: number;
  error: string | null;
}

export function TabroomRecentCachePanel() {
  const [status, setStatus] = useState<RecentCacheStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RecentCacheResult | null>(null);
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

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(API, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "cache" }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { error?: string })?.error || `HTTP ${res.status}`);
      setResult(body as RecentCacheResult);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      load();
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
          <code> /api/tabroom/rest/tourns</code> list and tournament pages serve
          them from SQL instead of hitting api.tabroom.com live. Newest season
          first: list tournaments with published results, then cache each
          tournament in SQL. Uses the Tabroom login under Service logins (or
          the <code>TABROOM_API_KEY</code> secret).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {status ? (
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge variant={status.credentialsConfigured ? "secondary" : "destructive"}>
              {status.credentialsConfigured ? "Tabroom session set" : "No Tabroom session"}
            </Badge>
            <Badge variant={status.done ? "secondary" : "outline"}>
              {status.done ? "Cached" : status.season ? `Season ${status.season}` : "Not started"}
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
          <Button onClick={start} disabled={busy || !status?.credentialsConfigured || status?.done}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <History aria-hidden />}
            {busy ? "Caching…" : status?.done ? "Cached" : "Start cache"}
          </Button>
        </div>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        {result ? (
          <ul className="space-y-1 text-sm">
            {result.seasons.map((s, i) => (
              <li key={`${s.season}-${i}`}>
                Season {s.season}: {s.tournaments} tournament{s.tournaments === 1 ? "" : "s"}
                {s.error ? ` (error: ${s.error})` : ""}
              </li>
            ))}
            {result.error ? <li className="text-destructive">Error: {result.error}</li> : null}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
