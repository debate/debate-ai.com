"use client";

/**
 * @fileoverview Admin "Detect & summarize last two speeches" card: one button
 * that walks every round newest upload first, runs Detect speeches when the
 * round is untimed, and writes LLM summaries for its last two closing speeches
 * (in policy the 2NR and 2AR). Alternatives and round-flow charts are left to
 * their own jobs.
 *
 * The work happens on the server (`POST /api/admin/videos/closing-speech-summaries`);
 * this panel loops on the returned cursor. Rounds that already hold those
 * summaries (and a detection when needed) are skipped, never replaced. The
 * cursor is kept in this browser so a stopped or reloaded run resumes.
 * @module components/ClosingSpeechSummariesPanel
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../ui/primitives/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/primitives/card";

interface ClosingStats {
  rounds: number;
  withSummaries: number;
  aiConfigured: boolean;
  ownKey?: boolean;
}

/** One round the server ran (skipped ones are only counted). */
export interface ClosingSpeechSummariesVideoResult {
  videoId: string;
  title: string;
  publishedAt: string;
  status: "done" | "skipped" | "failed";
  reason?: string;
  speeches: string[];
  detected: boolean;
  summaries: string[];
  outcomes: string[];
  errors: string[];
}

interface ClosingPage {
  scanned: number;
  processed: number;
  skipped: number;
  failed: number;
  results: ClosingSpeechSummariesVideoResult[];
  nextAfterId: string | null;
  done: boolean;
}

/** Totals of a run, as it goes. */
export interface ClosingSpeechSummariesRunProgress {
  checked: number;
  generated: number;
  skipped: number;
  failed: number;
  finished: boolean;
  stopped: boolean;
}

/** "Checked 40 · generated 12 · already done 26 · failed 2" plus how it ended. */
export function formatClosingSpeechSummariesProgress(progress: ClosingSpeechSummariesRunProgress): string {
  const parts = [
    `Checked ${progress.checked.toLocaleString()}`,
    `generated ${progress.generated.toLocaleString()}`,
    `already done ${progress.skipped.toLocaleString()}`,
  ];
  if (progress.failed > 0) parts.push(`failed ${progress.failed.toLocaleString()}`);
  const line = parts.join(" · ");
  if (progress.stopped) return `${line} — stopped. Resume picks up from here.`;
  if (progress.finished) return `${line} — done.`;
  return `${line}…`;
}

/** One-line description of a round the server just ran. */
export function describeClosingSpeechSummariesResult(result: ClosingSpeechSummariesVideoResult): string {
  if (result.status === "failed") return result.reason ?? result.errors[0] ?? "Failed.";
  const parts: string[] = [];
  if (result.detected) parts.push("detected speeches");
  if (result.summaries.length) parts.push(`summaries for ${result.summaries.join(", ")}`);
  const line = parts.length ? `Wrote ${parts.join("; ")}.` : (result.reason ?? "Nothing new.");
  return result.errors.length ? `${line} ${result.errors.length} step(s) failed: ${result.errors.join("; ")}` : line;
}

/** Where the resume point is kept. */
export const CLOSING_SPEECH_SUMMARIES_CURSOR_STORAGE_KEY = "admin:closing-speech-summaries-cursor";

/** Results kept on screen. */
const RECENT_RESULTS = 30;
/** The run stops after this many failed rounds in a row. */
const MAX_CONSECUTIVE_FAILURES = 5;

function readCursor(): string | null {
  try {
    return window.localStorage.getItem(CLOSING_SPEECH_SUMMARIES_CURSOR_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

function writeCursor(cursor: string | null): void {
  try {
    if (cursor) window.localStorage.setItem(CLOSING_SPEECH_SUMMARIES_CURSOR_STORAGE_KEY, cursor);
    else window.localStorage.removeItem(CLOSING_SPEECH_SUMMARIES_CURSOR_STORAGE_KEY);
  } catch {
    // Storage blocked: the run still works, it just can't resume after a reload.
  }
}

export function ClosingSpeechSummariesPanel() {
  const [stats, setStats] = useState<ClosingStats | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<ClosingSpeechSummariesRunProgress | null>(null);
  const [recent, setRecent] = useState<ClosingSpeechSummariesVideoResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/videos/closing-speech-summaries");
      const body = await res.json();
      if (!res.ok) throw new Error(body?.details || body?.error || "Failed to load stats");
      setStats(body as ClosingStats);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    setCursor(readCursor());
    void load();
  }, [load]);

  const post = async (afterId: string | null): Promise<ClosingPage> => {
    const res = await fetch("/api/admin/videos/closing-speech-summaries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ afterId }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body?.details || body?.error || "Detect & summarize last two failed");
    return body as ClosingPage;
  };

  /** Walks every round from `from` (or the newest) until done or stopped. */
  const runAll = async (from: string | null) => {
    stopRef.current = false;
    setRunning(true);
    setError(null);
    const totals: ClosingSpeechSummariesRunProgress = {
      checked: 0,
      generated: 0,
      skipped: 0,
      failed: 0,
      finished: false,
      stopped: false,
    };
    setProgress({ ...totals });
    let afterId = from;
    let consecutiveFailures = 0;
    try {
      for (;;) {
        const page = await post(afterId);
        totals.checked += page.scanned;
        totals.generated += page.processed;
        totals.skipped += page.skipped;
        totals.failed += page.failed;
        if (page.results.length) {
          setRecent((current) => [...[...page.results].reverse(), ...current].slice(0, RECENT_RESULTS));
        }
        consecutiveFailures = page.processed > 0 ? 0 : consecutiveFailures + page.failed;
        afterId = page.nextAfterId;
        writeCursor(page.done ? null : afterId);
        setCursor(page.done ? null : afterId);
        setProgress({ ...totals });
        if (page.done || !afterId) break;
        if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
          totals.stopped = true;
          setError(`Stopped after ${MAX_CONSECUTIVE_FAILURES} failed rounds in a row. Check the reasons below, then Resume.`);
          break;
        }
        if (stopRef.current) {
          totals.stopped = true;
          break;
        }
      }
      totals.finished = !totals.stopped;
      setProgress({ ...totals });
    } catch (err) {
      totals.stopped = true;
      setProgress({ ...totals });
      setError(`${(err as Error).message} Resume picks up from the last round that finished.`);
    } finally {
      setRunning(false);
      void load();
    }
  };

  const startOver = () => {
    writeCursor(null);
    setCursor(null);
    setProgress(null);
  };

  const disabled = running || stats?.aiConfigured === false;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Detect &amp; summarize last two speeches</CardTitle>
        <CardDescription>
          Runs Detect speeches when a round is untimed, then writes LLM summaries for its last two
          closing speeches (in policy the 2NR and 2AR), newest upload first. Rounds that already have
          those summaries are skipped; nothing anyone saved is replaced. Alternatives and flow charts
          stay on Watch page AI / Round flow.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {cursor ? (
            <>
              <Button onClick={() => runAll(cursor)} disabled={disabled}>
                {running ? "Running…" : "Resume"}
              </Button>
              <Button variant="outline" onClick={startOver} disabled={running}>
                Start over from newest
              </Button>
            </>
          ) : (
            <Button onClick={() => runAll(null)} disabled={disabled}>
              {running ? "Running…" : "Detect & summarize last two on all rounds"}
            </Button>
          )}
          {running && (
            <Button variant="outline" onClick={() => (stopRef.current = true)}>
              Stop
            </Button>
          )}
        </div>
        <p className="text-muted-foreground text-sm">
          Order: most recently uploaded first.
          {cursor && !running ? ` Paused after ${cursor}.` : ""}
        </p>
        {stats && (
          <p className="text-muted-foreground text-sm">
            {stats.withSummaries.toLocaleString()} of {stats.rounds.toLocaleString()} rounds have at least one
            shared speech summary
          </p>
        )}
        {stats?.ownKey && (
          <p className="text-muted-foreground text-sm">Using your own AI key from Settings → General.</p>
        )}
        {stats?.aiConfigured === false && (
          <p className="text-destructive text-sm">
            No AI key: add your own in Settings → General, or set OPENROUTER_API_KEY on the server.
          </p>
        )}
        {progress && <p className="text-muted-foreground text-sm">{formatClosingSpeechSummariesProgress(progress)}</p>}
        {error && <p className="text-destructive text-sm">{error}</p>}

        {recent.length > 0 && (
          <ul className="flex flex-col gap-1">
            {recent.map((result, index) => (
              <li key={`${result.videoId}-${index}`} className="text-xs">
                <span className={result.status === "failed" ? "text-destructive" : "text-muted-foreground"}>
                  <span className="font-medium text-foreground">{result.title || result.videoId}</span>
                  {result.publishedAt ? ` (${result.publishedAt.slice(0, 10)})` : ""} —{" "}
                  {describeClosingSpeechSummariesResult(result)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
