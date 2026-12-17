"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "../../../ui/primitives/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/primitives/card";

interface AuthorsSharedCitesStatus {
  cards: number;
  servingFrom: "sql" | "unseeded";
  sourcePrefix: string;
}

/**
 * Admin seed control for journal References → Shared Cites (`debate_cards`).
 * Loads `authors-snapshot.json` into the existing card corpus so
 * `/research/cards` search finds those citations — no separate authors search
 * index.
 */
export function AuthorsSharedCitesPanel() {
  const [status, setStatus] = useState<AuthorsSharedCitesStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/authors/shared-cites", { credentials: "include" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not load Shared Cites status");
      setStatus(data);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const seed = useCallback(async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/authors/shared-cites", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || data?.details || "Seed failed");
      setNotice(
        `Seeded ${data.imported ?? 0} Shared Cites card${data.imported === 1 ? "" : "s"}` +
          (data.skipped ? ` (${data.skipped} skipped)` : "") +
          ` across ${data.batches ?? 0} collection${data.batches === 1 ? "" : "s"}.`,
      );
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }, [load]);

  return (
    <Card id="authors-shared-cites">
      <CardHeader>
        <CardTitle>Authors → Shared Cites</CardTitle>
        <CardDescription>
          Load journal References from the authors snapshot into the Shared Cites card library
          (<code>debate_cards</code>). Search at /research/cards uses the same FTS index as Parquet
          and caselist cards — no separate authors table for search.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && <p className="text-sm text-destructive">{error}</p>}
        {notice && <p className="text-sm text-muted-foreground">{notice}</p>}
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Cards from authors-ref</dt>
            <dd className="font-medium">{status?.cards ?? "…"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Status</dt>
            <dd className="font-medium">{status?.servingFrom ?? "…"}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">source_file prefix</dt>
            <dd className="font-mono text-xs">{status?.sourcePrefix ?? "authors-ref:"}</dd>
          </div>
        </dl>
        <Button type="button" disabled={busy} onClick={() => void seed()}>
          {busy ? "Seeding…" : "Seed from authors snapshot"}
        </Button>
      </CardContent>
    </Card>
  );
}
