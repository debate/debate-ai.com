"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../../ui/primitives/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";

/** A synced caselist, before its pairing is checked. */
interface CoverageCaselist {
  slug: string;
  label: string;
  dataset: string | null;
  pages: number;
  rounds: number;
}

/** A round whose other side is not stored. */
interface UnmatchedRound {
  roundId: number;
  school: string;
  team: string;
  side: string;
  tournament: string;
  round: string;
  opponent: string;
}

/** What the pairing found in one caselist (lib/caselist/opponent-coverage.ts). */
interface Coverage extends CoverageCaselist {
  withOpponent: number;
  noOpponent: number;
  paired: number;
  unpaired: number;
  fullDebates: number;
  unmatched: UnmatchedRound[];
}

/** Outcome of each backfilled round: `linked`/`saved` found the other side, the rest did not. */
interface Tally {
  attempted: number;
  linked: number;
  saved: number;
  noTeam: number;
  noRound: number;
}

const ENDPOINT = "/api/admin/caselist-team-sync";

/** Rounds one backfill request resolves (the server's cap is the same). */
const OPPONENT_BATCH = 4;

/** openCaselist allows ten downloads a minute per account. */
const FILE_GAP_MS = 6500;
const RATE_LIMIT_WAIT_MS = 61_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const fileName = (path: string) => path.split("/").pop() ?? path;

const percent = (part: number, whole: number) => (whole === 0 ? "0%" : `${Math.round((part / whole) * 100)}%`);

/**
 * "Opponent coverage": for each synced caselist, how many rounds that name an
 * opponent have the opponent's side stored too (which is what the team
 * profile's "Full debate" view needs). Checking re-runs the pairing — it is
 * computed on read, so there is nothing stored to rebuild — and "Find missing
 * opponents" backfills: it looks each unpaired round's opponent up on
 * openCaselist, saves their page, then downloads the newly listed .docx files
 * under openCaselist's download limit.
 */
export function CaselistOpponentCoveragePanel() {
  const [caselists, setCaselists] = useState<CoverageCaselist[]>([]);
  const [coverage, setCoverage] = useState<Record<string, Coverage>>({});
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [tally, setTally] = useState<(Tally & { slug: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  const load = useCallback(async () => {
    try {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "opponent-coverage" }),
      });
      if (response.ok) setCaselists(((await response.json()) as { caselists: CoverageCaselist[] }).caselists);
    } catch {
      // The list is a convenience; checking a caselist still works without it.
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const check = async (slug: string) => {
    const result = await post({ action: "opponent-coverage", caselist: slug });
    if (!result.ok) throw new Error(String(result.data.error ?? `HTTP ${result.status}`));
    setCoverage((prev) => ({ ...prev, [slug]: result.data.coverage as Coverage }));
  };

  const run = async (slug: string, work: () => Promise<void>) => {
    setBusy(slug);
    setError(null);
    stopRef.current = false;
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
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

  const backfill = (entry: CoverageCaselist) =>
    run(entry.slug, async () => {
      const plan = await post({ action: "opponents-plan", caselist: entry.slug });
      if (!plan.ok) throw new Error(String(plan.data.error ?? `HTTP ${plan.status}`));
      const roundIds = plan.data.roundIds as number[];
      const totals: Tally = { attempted: 0, linked: 0, saved: 0, noTeam: 0, noRound: 0 };
      const files: string[] = [];
      setTally({ slug: entry.slug, ...totals });
      for (let at = 0; at < roundIds.length && !stopRef.current; at += OPPONENT_BATCH) {
        setStatus(`Finding opponents ${at + 1}–${Math.min(at + OPPONENT_BATCH, roundIds.length)} of ${roundIds.length}`);
        const result = await post({
          action: "opponents",
          roundIds: roundIds.slice(at, at + OPPONENT_BATCH),
          ...(entry.dataset ? { dataset: entry.dataset } : {}),
        });
        if (!result.ok) throw new Error(String(result.data.error ?? `HTTP ${result.status}`));
        for (const outcome of (result.data.results ?? []) as { status: string }[]) {
          totals.attempted += 1;
          if (outcome.status === "linked") totals.linked += 1;
          else if (outcome.status === "saved") totals.saved += 1;
          else if (outcome.status === "no-round") totals.noRound += 1;
          else totals.noTeam += 1;
        }
        files.push(...((result.data.pendingFiles ?? []) as string[]));
        setTally({ slug: entry.slug, ...totals });
      }
      await syncFiles(files);
      await check(entry.slug);
    });

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Opponent coverage</CardTitle>
        <CardDescription>
          A team&apos;s &quot;Full debate&quot; view needs both sides of a round on the caselist. Rounds are paired by
          tournament, round and opposite side, where one team&apos;s opponent text (&quot;Westwood GL&quot;) names the
          other. Check re-runs that pairing over a whole caselist; Find missing opponents looks each unpaired
          round&apos;s opponent up on openCaselist, saves their page and stores their .docx files.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {loaded && caselists.length === 0 && (
          <p className="text-sm text-muted-foreground">No synced team pages yet. Sync a team or run the ranked scrape first.</p>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {status && (
          <p className="text-sm" aria-live="polite">
            {status}
          </p>
        )}
        {caselists.map((entry) => {
          const found = coverage[entry.slug];
          const working = busy === entry.slug;
          const progress = tally?.slug === entry.slug ? tally : null;
          return (
            <div key={entry.slug} className="rounded border p-3" data-testid={`coverage-${entry.slug}`}>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium">
                  {entry.label} <span className="font-mono text-xs text-muted-foreground">{entry.slug}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {entry.pages.toLocaleString()} pages, {entry.rounds.toLocaleString()} rounds
                </p>
                <div className="ml-auto flex gap-2">
                  <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => void run(entry.slug, () => check(entry.slug))}>
                    {working && !status ? "Checking…" : "Check coverage"}
                  </Button>
                  <Button type="button" size="sm" disabled={busy !== null || !found || found.unpaired === 0} onClick={() => void backfill(entry)}>
                    Find missing opponents
                  </Button>
                  {working && (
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
              {found && (
                <div className="mt-2 text-sm">
                  <p>
                    {found.paired.toLocaleString()} of {found.withOpponent.toLocaleString()} rounds with an opponent have both sides (
                    {percent(found.paired, found.withOpponent)}) · {found.fullDebates.toLocaleString()} full debates ·{" "}
                    {found.unpaired.toLocaleString()} missing
                    {found.noOpponent > 0 ? ` · ${found.noOpponent.toLocaleString()} name no opponent` : ""}
                  </p>
                  {found.unmatched.length > 0 && (
                    <details className="mt-1 text-xs text-muted-foreground">
                      <summary className="cursor-pointer">Unmatched rounds (newest {found.unmatched.length})</summary>
                      <ul className="mt-1 space-y-0.5">
                        {found.unmatched.map((round) => (
                          <li key={round.roundId}>
                            {round.school} {round.team} ({round.side || "?"}) · {round.tournament} round {round.round} · vs{" "}
                            <span className="text-foreground">{round.opponent}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              )}
              {progress && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Backfill: {progress.attempted} tried · {progress.saved} opponent pages saved · {progress.linked} already stored ·{" "}
                  {progress.noTeam} opponents not on the caselist · {progress.noRound} with no matching round
                </p>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
