"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../../ui/primitives/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";

/** A synced caselist, before its full debates are loaded. */
interface CoverageCaselist {
  slug: string;
  label: string;
  dataset: string | null;
  pages: number;
  rounds: number;
}

interface DebateSide {
  roundId: number;
  school: string;
  team: string;
  side: string;
  opensource: string | null;
  documentId: number | null;
  cardCount: number;
  stored: boolean;
}

interface FullDebate {
  id: string;
  tournament: string;
  round: string;
  aff: DebateSide;
  neg: DebateSide;
  importableDocumentIds: number[];
  pendingFiles: string[];
}

const ENDPOINT = "/api/admin/caselist-team-sync";

/** Documents one import-cards request accepts (server cap). */
const IMPORT_BATCH = 4;

/** openCaselist allows ten downloads a minute per account. */
const FILE_GAP_MS = 6500;
const RATE_LIMIT_WAIT_MS = 61_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const fileName = (path: string) => path.split("/").pop() ?? path;

const sideLabel = (side: DebateSide) => `${side.school} ${side.team.replace(side.school, "").trim() || side.team}`;

/**
 * "Full debates": lists reconstructed rounds (both sides stored via ranked
 * scrape / team sync / opponent coverage), stores any still-missing open-source
 * files, and imports cards from those documents into the card library so they
 * show up in card search. Caselists are newest season first.
 */
export function CaselistFullDebatesPanel() {
  const [caselists, setCaselists] = useState<CoverageCaselist[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [debates, setDebates] = useState<FullDebate[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tally, setTally] = useState<{ imported: number; docs: number } | null>(null);
  const stopRef = useRef(false);

  const post = async (body: Record<string, unknown>) => {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: response.status, ok: response.ok, data };
  };

  const loadCaselists = useCallback(async () => {
    try {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "full-debates" }),
      });
      if (response.ok) setCaselists(((await response.json()) as { caselists: CoverageCaselist[] }).caselists);
    } catch {
      // Listing is a convenience.
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void loadCaselists();
  }, [loadCaselists]);

  const loadDebates = async (slug: string) => {
    setSelected(slug);
    setError(null);
    setTally(null);
    setBusy(true);
    try {
      const result = await post({ action: "full-debates", caselist: slug });
      if (!result.ok) throw new Error(String(result.data.error ?? `HTTP ${result.status}`));
      setDebates((result.data.debates as FullDebate[]) ?? []);
    } catch (err) {
      setDebates([]);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setStatus(null);
    }
  };

  const syncFiles = async (paths: string[]) => {
    for (const [index, path] of paths.entries()) {
      if (stopRef.current) return;
      if (index > 0) await sleep(FILE_GAP_MS);
      setStatus(`Storing ${index + 1} / ${paths.length}: ${fileName(path)}`);
      let result = await post({ action: "file", path });
      if (result.status === 429 && !stopRef.current) {
        setStatus("Waiting out openCaselist's download limit");
        await sleep(RATE_LIMIT_WAIT_MS);
        result = await post({ action: "file", path });
      }
      if (!result.ok) setError(`${fileName(path)} failed: ${String(result.data.error ?? `HTTP ${result.status}`)}`);
    }
  };

  const importDocumentIds = async (documentIds: number[]) => {
    let imported = 0;
    let docs = 0;
    for (let at = 0; at < documentIds.length && !stopRef.current; at += IMPORT_BATCH) {
      const batch = documentIds.slice(at, at + IMPORT_BATCH);
      setStatus(`Importing cards ${at + 1}–${Math.min(at + IMPORT_BATCH, documentIds.length)} of ${documentIds.length}`);
      const result = await post({ action: "import-cards", documentIds: batch });
      if (!result.ok) throw new Error(String(result.data.error ?? `HTTP ${result.status}`));
      imported += Number(result.data.imported ?? 0);
      docs += ((result.data.documents as unknown[]) ?? []).length;
      setTally({ imported, docs });
    }
    return { imported, docs };
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    stopRef.current = false;
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setStatus(null);
    }
  };

  const refreshDebates = async (slug: string) => {
    const refreshed = await post({ action: "full-debates", caselist: slug });
    if (!refreshed.ok) throw new Error(String(refreshed.data.error ?? `HTTP ${refreshed.status}`));
    const list = (refreshed.data.debates as FullDebate[]) ?? [];
    setDebates(list);
    return list;
  };

  const storePending = (debate: FullDebate) =>
    run(async () => {
      await syncFiles(debate.pendingFiles);
      if (selected) await refreshDebates(selected);
    });

  const importOne = (debate: FullDebate) =>
    run(async () => {
      if (debate.pendingFiles.length > 0) await syncFiles(debate.pendingFiles);
      const list = selected ? await refreshDebates(selected) : [debate];
      const updated = list.find((row) => row.id === debate.id) ?? debate;
      if (updated.importableDocumentIds.length === 0) {
        throw new Error("No stored speech docs with cards on this debate yet.");
      }
      await importDocumentIds(updated.importableDocumentIds);
    });

  const importAll = () =>
    run(async () => {
      const pending = [...new Set(debates.flatMap((debate) => debate.pendingFiles))];
      if (pending.length > 0) await syncFiles(pending);
      const list = selected ? await refreshDebates(selected) : debates;
      const ids = [...new Set(list.flatMap((debate) => debate.importableDocumentIds))];
      if (ids.length === 0) throw new Error("No stored speech docs with cards to import yet.");
      await importDocumentIds(ids);
    });

  const importableCount = debates.reduce((sum, debate) => sum + debate.importableDocumentIds.length, 0);
  const pendingCount = debates.reduce((sum, debate) => sum + debate.pendingFiles.length, 0);

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Full debates</CardTitle>
        <CardDescription>
          Reconstructed rounds where both sides are already on a synced caselist (from ranked scrape, team sync, or
          opponent coverage). Current season caselists are listed first, then earlier seasons. Store missing open-source
          files under openCaselist&apos;s download limit, then import their cards into card search.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {loaded && caselists.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No synced team pages yet. Run &quot;Scrape caselists by rank&quot; (this season first) or sync a team, then
            use Opponent coverage to pair missing sides.
          </p>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {status && (
          <p className="text-sm" aria-live="polite">
            {status}
          </p>
        )}
        {tally && (
          <p className="text-sm text-muted-foreground">
            Imported {tally.imported.toLocaleString()} cards from {tally.docs.toLocaleString()} documents into card
            search.
          </p>
        )}

        <ul className="space-y-2">
          {caselists.map((entry) => (
            <li key={entry.slug} className="rounded border p-3" data-testid={`full-debates-${entry.slug}`}>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium">
                  {entry.label} <span className="font-mono text-xs text-muted-foreground">{entry.slug}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {entry.pages.toLocaleString()} pages · {entry.rounds.toLocaleString()} rounds
                </p>
                <div className="ml-auto flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={selected === entry.slug ? "default" : "outline"}
                    disabled={busy}
                    onClick={() => void loadDebates(entry.slug)}
                  >
                    {busy && selected === entry.slug ? "Loading…" : "Show full debates"}
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>

        {selected && (
          <div className="space-y-2" data-testid="full-debates-list">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-medium">
                {debates.length.toLocaleString()} full debate{debates.length === 1 ? "" : "s"}
                {importableCount > 0 ? ` · ${importableCount.toLocaleString()} docs ready to import` : ""}
                {pendingCount > 0 ? ` · ${pendingCount.toLocaleString()} files still to store` : ""}
              </p>
              <div className="ml-auto flex gap-2">
                <Button type="button" size="sm" disabled={busy || debates.length === 0} onClick={() => void importAll()}>
                  Import all cards
                </Button>
                {busy && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      stopRef.current = true;
                    }}
                  >
                    Stop
                  </Button>
                )}
              </div>
            </div>
            {debates.length === 0 && !busy && (
              <p className="text-sm text-muted-foreground">
                No paired full debates yet for this caselist. Find missing opponents under Opponent coverage after
                scraping top teams.
              </p>
            )}
            <ul className="max-h-[28rem] space-y-2 overflow-y-auto">
              {debates.map((debate) => (
                <li key={debate.id} className="rounded border p-2 text-sm" data-testid={`full-debate-${debate.id}`}>
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        {debate.tournament || "Tournament"} · Round {debate.round || "?"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Aff: {sideLabel(debate.aff)}
                        {debate.aff.stored
                          ? ` (${debate.aff.cardCount} cards)`
                          : debate.aff.opensource
                            ? " (file not stored)"
                            : " (no opensource)"}
                        {" · "}
                        Neg: {sideLabel(debate.neg)}
                        {debate.neg.stored
                          ? ` (${debate.neg.cardCount} cards)`
                          : debate.neg.opensource
                            ? " (file not stored)"
                            : " (no opensource)"}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {debate.pendingFiles.length > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void storePending(debate)}
                        >
                          Store files
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy || (debate.importableDocumentIds.length === 0 && debate.pendingFiles.length === 0)}
                        onClick={() => void importOne(debate)}
                      >
                        Import cards
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
