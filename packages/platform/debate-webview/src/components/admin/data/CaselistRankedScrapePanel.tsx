"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../../ui/primitives/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";

/** One team in the ranked scrape queue. */
interface ScrapeTeam {
  dataset: string;
  school: string;
  team: string;
  rank: number;
}

/** What the hourly cron last did (lib/caselist/hourly-ranked-scrape.ts). */
interface HourlyRun {
  startedAt: number;
  finishedAt: number;
  teamsProcessed: number;
  docsStored: number;
  stopReason: string;
}

/** The hourly cron's schedule and status, as the queue endpoint answers it. */
interface HourlyStatus {
  teamsPerRun: number;
  paused: boolean;
  running: boolean;
  lastRun: HourlyRun | null;
  inFlight: { school: string; team: string } | null;
  /** Ranked teams the cron has yet to scrape, the one it is finishing included. */
  remaining: number;
}

interface ScrapeQueue {
  configured: boolean;
  season: number;
  remaining: number;
  skipped: number;
  teams: ScrapeTeam[];
  hourly?: HourlyStatus;
}

interface LogLine {
  team: string;
  detail: string;
}

const QUEUE_ENDPOINT = "/api/admin/caselist-ranked-scrape";
const SYNC_ENDPOINT = "/api/admin/caselist-team-sync";

/** openCaselist allows ten downloads a minute per account. */
const FILE_GAP_MS = 6500;
const RATE_LIMIT_WAIT_MS = 61_000;

const FORMAT_LABEL: Record<string, string> = {
  hspf: "HS PF",
  hsld: "HS LD",
  hscx: "HS Policy",
  cpd: "College Policy",
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** "Hourly: 100 teams per run, last run Nov 30, 1:45 AM (2 teams, 71 docs), 4,810 left". */
function describeHourly(hourly: HourlyStatus): string {
  const last = hourly.lastRun
    ? `last run ${new Date(hourly.lastRun.finishedAt * 1000).toLocaleString()} (${hourly.lastRun.teamsProcessed} teams, ${hourly.lastRun.docsStored} docs)`
    : "no run yet";
  return `Hourly: ${hourly.teamsPerRun} teams per run, ${last}, ${hourly.remaining.toLocaleString()} left`;
}

const fileName = (path: string) => path.split("/").pop() ?? path;

/**
 * "Scrape caselists by rank": walks every rankings circuit, current season
 * first (and only, until that season is done), highest-ranked teams first.
 * Each team is handed to the one-team sync, which reconstructs its rounds
 * from openCaselist and then downloads the open-source `.docx` files, paced
 * under the download limit. Teams already saved for this season are skipped,
 * so stopping and starting again continues the run.
 */
export function CaselistRankedScrapePanel() {
  const [queue, setQueue] = useState<ScrapeQueue | null>(null);
  const [busy, setBusy] = useState(false);
  const [index, setIndex] = useState(0);
  const [current, setCurrent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pausing, setPausing] = useState(false);
  const [log, setLog] = useState<LogLine[]>([]);
  const stopRef = useRef(false);

  const loadQueue = useCallback(async () => {
    try {
      const response = await fetch(QUEUE_ENDPOINT);
      if (!response.ok) return;
      setQueue((await response.json()) as ScrapeQueue);
    } catch {
      // The button stays disabled until a queue loads.
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const post = async (body: Record<string, unknown>) => {
    const response = await fetch(SYNC_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: response.status, ok: response.ok, data };
  };

  const note = (team: string, detail: string) => setLog((prev) => [{ team, detail }, ...prev].slice(0, 12));

  const syncFiles = async (label: string, paths: string[]) => {
    for (const [fileIndex, path] of paths.entries()) {
      if (stopRef.current) return;
      if (fileIndex > 0) await sleep(FILE_GAP_MS);
      setCurrent(`${label} · ${fileName(path)}`);
      let result = await post({ action: "file", path });
      if (result.status === 429 && !stopRef.current) {
        setCurrent(`${label} · waiting for openCaselist's download limit`);
        await sleep(RATE_LIMIT_WAIT_MS);
        result = await post({ action: "file", path });
      }
      if (!result.ok) note(label, `${fileName(path)} failed: ${String(result.data.error ?? `HTTP ${result.status}`)}`);
    }
  };

  const run = async () => {
    if (!queue || queue.teams.length === 0) return;
    setBusy(true);
    setError(null);
    setIndex(0);
    setLog([]);
    stopRef.current = false;
    try {
      for (const [position, team] of queue.teams.entries()) {
        if (stopRef.current) break;
        const label = `#${team.rank} ${FORMAT_LABEL[team.dataset] ?? team.dataset} ${team.school} ${team.team}`;
        setIndex(position);
        setCurrent(label);
        const result = await post({
          action: "pages",
          dataset: team.dataset,
          school: team.school,
          team: team.team,
          maxSeasons: 1,
        });
        if (result.status === 401 || result.status === 503) {
          throw new Error(String(result.data.error ?? `HTTP ${result.status}`));
        }
        if (!result.ok) {
          note(label, String(result.data.error ?? `HTTP ${result.status}`));
          continue;
        }
        const pages = (result.data.pages ?? []) as unknown[];
        const pending = (result.data.pendingFiles ?? []) as string[];
        note(label, pages.length === 0 ? "No openCaselist page this season." : `${pages.length} page, ${pending.length} .docx to store.`);
        await syncFiles(label, pending);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setCurrent(null);
      void loadQueue();
    }
  };

  const setPaused = async (paused: boolean) => {
    setPausing(true);
    try {
      const response = await fetch(QUEUE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paused }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await loadQueue();
    } catch (err) {
      setError(`Could not ${paused ? "pause" : "resume"} the hourly scrape: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setPausing(false);
    }
  };

  const hourly = queue?.hourly;
  const remaining = queue?.remaining ?? 0;
  const season = queue ? `${queue.season}–${String(queue.season + 1).slice(2)}` : null;

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Scrape caselists by rank</CardTitle>
        <CardDescription>
          Reconstructs every ranked team&apos;s rounds from openCaselist and stores the open-source .docx files.
          The current season comes first, and within it the highest-ranked teams across HS Policy, HS LD, HS PF and
          College Policy. Downloads stay under openCaselist&apos;s ten-a-minute limit. Teams already saved for this
          season are skipped, so a stopped run resumes at the next team. The same scrape, opponents&apos; speech docs
          included, also runs every hour on the server; pause it here.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {queue && !queue.configured && (
          <p className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-sm">
            openCaselist is not configured on the server. Save a login under Admin → Service logins first.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={() => void run()} disabled={busy || !queue?.configured || remaining === 0 || Boolean(hourly?.running)}>
            {busy ? "Scraping…" : "Start scrape"}
          </Button>
          {busy && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                stopRef.current = true;
              }}
            >
              Stop
            </Button>
          )}
          {season && (
            <p className="text-sm text-muted-foreground">
              {season}: {remaining.toLocaleString()} teams left
              {queue && queue.skipped > 0 ? `, ${queue.skipped.toLocaleString()} already saved` : ""}
            </p>
          )}
        </div>
        {hourly && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p className="text-muted-foreground">
              {describeHourly(hourly)}
              {hourly.inFlight ? `; finishing ${hourly.inFlight.school} ${hourly.inFlight.team}` : ""}
              {hourly.running ? "; running now" : ""}
              {hourly.paused ? "; paused" : ""}
            </p>
            <Button type="button" size="sm" variant="outline" disabled={pausing} onClick={() => void setPaused(!hourly.paused)}>
              {hourly.paused ? "Resume hourly" : "Pause hourly"}
            </Button>
          </div>
        )}
        {current && (
          <p className="text-sm" aria-live="polite">
            {index + 1} / {remaining}: {current}
          </p>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {log.length > 0 && (
          <ul className="space-y-1 text-xs text-muted-foreground">
            {log.map((line, lineIndex) => (
              <li key={`${line.team}:${lineIndex}`}>
                <span className="text-foreground">{line.team}</span> — {line.detail}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
