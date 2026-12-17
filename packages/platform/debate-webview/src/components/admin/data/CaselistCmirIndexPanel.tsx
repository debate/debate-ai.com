"use client";

/**
 * @fileoverview Admin card that walks stored caselist `.docx` speech docs,
 * caches each as Debate Editor `.cmir` in R2, and indexes card metadata into
 * cites search via the card parser. Each click-batch hits
 * `/api/admin/caselist-cmir-index` once (Worker CPU budget); Start loops until
 * done or Stop.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { FileArchive, Loader2, RotateCcw, Square } from "lucide-react";
import { Badge } from "../../../ui/primitives/badge";
import { Button } from "../../../ui/primitives/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";

const API = "/api/admin/caselist-cmir-index";

interface CmirIndexStatus {
  bucket: boolean;
  paused: boolean;
  cursor: number;
  docxDocuments: number;
  remaining: number;
  cached: number;
  indexed: number;
  errors: number;
  lastError: string | null;
  lastDocumentId: number | null;
  lastPath: string | null;
}

interface CmirIndexBatch {
  action: string;
  documentId: number | null;
  path: string | null;
  fileName: string | null;
  cmirCached: boolean;
  cmirKey: string | null;
  cardsImported: number;
  status: string;
  error: string | null;
  remaining: number;
  cursor: number;
}

function formatBatch(batch: CmirIndexBatch): string {
  if (batch.action === "done") return "Walk complete — every stored .docx was visited.";
  if (batch.action === "paused") return "Paused";
  const name = batch.fileName || batch.path || `#${batch.documentId}`;
  const cards =
    batch.cardsImported > 0 ? `, ${batch.cardsImported.toLocaleString()} cards indexed` : "";
  if (batch.error) return `${name}: ${batch.status} — ${batch.error}${cards}`;
  return `${name}: ${batch.status}${batch.cmirCached ? " (.cmir in R2)" : ""}${cards} · ${batch.remaining.toLocaleString()} left`;
}

export function CaselistCmirIndexPanel() {
  const [status, setStatus] = useState<CmirIndexStatus | null>(null);
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(API, { credentials: "include" });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || "Failed to load CardMirror caselist index status");
      setStatus(body as CmirIndexStatus);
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

  const run = async () => {
    stop.current = false;
    setRunning(true);
    setError(null);
    setLog([]);
    try {
      if (status?.paused) await post({ action: "resume" });
      while (!stop.current) {
        const batch = (await post({ action: "batch" })) as CmirIndexBatch;
        setLog((current) => [formatBatch(batch), ...current].slice(0, 40));
        await load();
        if (batch.action === "done" || batch.action === "paused") break;
        if (batch.error && batch.status === "error" && batch.remaining === 0) break;
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
      await load();
    }
  };

  const pause = async () => {
    stop.current = true;
    try {
      await post({ action: "pause" });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const reset = async (clear: boolean) => {
    stop.current = true;
    try {
      await post({ action: "reset", clear });
      setLog([]);
      setError(null);
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <Card className="mb-6" data-testid="caselist-cmir-index-panel">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileArchive className="h-5 w-5" aria-hidden />
          Cache caselist as CardMirror + index cites
        </CardTitle>
        <CardDescription>
          Walks every stored openCaselist <code>.docx</code> (after ranked scrape / team sync), writes Debate Editor{" "}
          <code>.cmir</code> into R2 (<code>caselist-cmir/&lt;id&gt;.cmir</code>), then parses cards with the card
          parser so cites land in CARD search. One document per request; Start loops until Stop or done. Needs the{" "}
          <code>CARD_TEXT</code> bucket and originals under <code>caselist-files/…</code>.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && <p className="text-sm text-destructive">{error}</p>}
        {status && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant={status.bucket ? "secondary" : "destructive"}>
              {status.bucket ? "R2 bound" : "CARD_TEXT missing"}
            </Badge>
            {status.paused && <Badge variant="outline">Paused</Badge>}
            <span className="text-muted-foreground">
              {status.docxDocuments.toLocaleString()} .docx · {status.remaining.toLocaleString()} left ·{" "}
              {status.cached.toLocaleString()} cmir · {status.indexed.toLocaleString()} indexed
              {status.errors > 0 ? ` · ${status.errors.toLocaleString()} errors` : ""}
            </span>
          </div>
        )}
        {status?.lastError && (
          <p className="text-xs text-muted-foreground">
            Last error (doc {status.lastDocumentId}
            {status.lastPath ? `: ${status.lastPath}` : ""}): {status.lastError}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            disabled={running || !status?.bucket || (status?.remaining === 0 && !status?.paused)}
            onClick={() => void run()}
            data-testid="caselist-cmir-index-start"
          >
            {running ? (
              <>
                <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden />
                Caching…
              </>
            ) : (
              "Start"
            )}
          </Button>
          {running && (
            <Button type="button" size="sm" variant="outline" onClick={() => void pause()}>
              <Square className="mr-1 h-4 w-4" aria-hidden />
              Stop
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={running}
            onClick={() => void reset(false)}
            title="Restart from the first .docx; keep per-doc results"
          >
            <RotateCcw className="mr-1 h-4 w-4" aria-hidden />
            Reset cursor
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={running}
            onClick={() => void reset(true)}
            title="Restart and clear per-document cmir/index results"
          >
            Reset + clear
          </Button>
        </div>

        {log.length > 0 && (
          <ul className="max-h-48 space-y-1 overflow-y-auto rounded border p-2 font-mono text-xs" aria-live="polite">
            {log.map((line, index) => (
              <li key={`${index}-${line.slice(0, 24)}`}>{line}</li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
