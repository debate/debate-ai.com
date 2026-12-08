"use client";

/**
 * Admin → Debate cards → Duplicates. Scans the card corpus for near-duplicates
 * (same cut with different highlighting or summary tags) via TF-vector cosine
 * similarity, assigns shared `bucket_id` values, and leaves each card's read
 * count (`duplicate_count`) unchanged.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../../ui/primitives/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../../ui/primitives/card";

const API = "/api/admin/debate-cards/duplicate-buckets";
const CURSOR_KEY = "admin:card-duplicate-buckets-cursor";
const MAX_CONSECUTIVE_ERRORS = 5;

interface Stats {
  total: number;
  withBucket: number;
  multiCardBuckets: number;
}

interface PageResult {
  processed: number;
  cardsUpdated: number;
  bucketsFormed: number;
  pageUpdated: number;
  nextAfterId: number;
  done: boolean;
  sample: Array<{ id: number; bucketId: number; duplicateCount: number; similarity: number }>;
}

interface RunProgress {
  processed: number;
  cardsUpdated: number;
  bucketsFormed: number;
}

const EMPTY_RUN: RunProgress = { processed: 0, cardsUpdated: 0, bucketsFormed: 0 };

function readCursor(): number {
  try {
    return Math.max(0, Number(window.localStorage.getItem(CURSOR_KEY) || 0) || 0);
  } catch {
    return 0;
  }
}

function writeCursor(afterId: number | null): void {
  try {
    if (afterId === null) window.localStorage.removeItem(CURSOR_KEY);
    else window.localStorage.setItem(CURSOR_KEY, String(afterId));
  } catch {
    // private mode
  }
}

export function CardDuplicateBucketsPanel() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [run, setRun] = useState<RunProgress | null>(null);
  const [sample, setSample] = useState<PageResult["sample"]>([]);
  const [error, setError] = useState<string | null>(null);
  const [savedCursor, setSavedCursor] = useState(0);
  const stopRef = useRef(false);

  const loadStats = useCallback(async () => {
    try {
      const res = await fetch(API);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.details || data?.error || "Counting buckets failed");
      setStats(data as Stats);
      setStatsError(null);
    } catch (err) {
      setStatsError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadStats();
    setSavedCursor(readCursor());
  }, [loadStats]);

  const handleRun = async (fromStart: boolean) => {
    let afterId = fromStart ? 0 : readCursor();
    stopRef.current = false;
    setIsRunning(true);
    setError(null);
    setRun({ ...EMPTY_RUN });
    setSample([]);
    let consecutiveErrors = 0;
    let first = true;
    try {
      while (!stopRef.current) {
        let data: PageResult;
        try {
          const res = await fetch(API, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ afterId, reset: first && fromStart }),
          });
          data = await res.json();
          if (!res.ok) throw new Error((data as any)?.details || (data as any)?.error || `HTTP ${res.status}`);
          consecutiveErrors = 0;
          first = false;
        } catch (err) {
          consecutiveErrors += 1;
          if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) throw err;
          setError(`${(err as Error).message} — retrying (${consecutiveErrors}/${MAX_CONSECUTIVE_ERRORS})`);
          await new Promise((resolve) => setTimeout(resolve, 2_000 * consecutiveErrors));
          continue;
        }
        setError(null);
        afterId = data.nextAfterId;
        setRun({
          processed: data.processed,
          cardsUpdated: data.cardsUpdated,
          bucketsFormed: data.bucketsFormed,
        });
        if (data.sample.length > 0) {
          setSample((current) => [...data.sample, ...current].slice(0, 12));
        }
        if (data.done) {
          writeCursor(null);
          setSavedCursor(0);
          break;
        }
        writeCursor(afterId);
        setSavedCursor(afterId);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsRunning(false);
      void loadStats();
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Near-duplicate buckets</CardTitle>
        <CardDescription>
          Scans every card&apos;s unhighlighted body text, builds a term-frequency vector, and groups
          near-duplicates (cosine ≥ 0.92) that are the same cut with different highlighting or
          summary tags into one <code>bucket_id</code>. Each card keeps its own read count (
          <code>duplicate_count</code>); bucketing never rewrites it.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {stats ? (
          <p className="text-muted-foreground text-sm">
            {stats.total.toLocaleString()} cards · {stats.withBucket.toLocaleString()} already in a
            bucket · {stats.multiCardBuckets.toLocaleString()} bucket ids in use
          </p>
        ) : (
          <p className="text-muted-foreground text-sm">{statsError ?? "Counting cards…"}</p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          {!isRunning && savedCursor > 0 && (
            <Button onClick={() => void handleRun(false)}>Resume from card {savedCursor}</Button>
          )}
          {!isRunning && (
            <Button variant={savedCursor > 0 ? "outline" : "default"} onClick={() => void handleRun(true)}>
              {savedCursor > 0 ? "Start over" : "Scan for duplicates"}
            </Button>
          )}
          {isRunning && (
            <Button
              variant="outline"
              onClick={() => {
                stopRef.current = true;
              }}
            >
              Stop
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => void loadStats()} disabled={isRunning}>
            Refresh
          </Button>
        </div>

        {run && (
          <p className="text-sm">
            Processed {run.processed.toLocaleString()} · updated {run.cardsUpdated.toLocaleString()}{" "}
            bucket ids · {run.bucketsFormed.toLocaleString()} multi-card buckets in the current scan
            {isRunning ? "…" : " (done)"}
          </p>
        )}

        {sample.length > 0 && (
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground text-xs font-medium">Recent bucketed cards</span>
            <ul className="text-muted-foreground space-y-1 text-xs">
              {sample.map((row) => (
                <li key={`${row.id}-${row.bucketId}`}>
                  #{row.id} → bucket {row.bucketId} · reads {row.duplicateCount.toLocaleString()} ·
                  similarity {row.similarity.toFixed(3)}
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && <p className="text-destructive text-sm">{error}</p>}
      </CardContent>
    </Card>
  );
}
