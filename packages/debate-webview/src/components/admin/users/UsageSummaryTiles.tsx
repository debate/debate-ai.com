"use client";

import { useCallback, useEffect, useState } from "react";
import { boostPreviewTotals } from "../../../lib/admin/preview-stats";
import { useAdminPreviewMode } from "../../../lib/admin/use-admin-preview-mode";
import { USAGE_SUMMARY_TILES } from "./usage-summary";

/**
 * Site-wide usage aggregates as a compact tile strip. Loads totals from
 * `/api/admin/users` (limit 1 — only the `totals` object is used). When the
 * URL has `preview=1`, displayed numbers are boosted; the underlying table
 * rows stay real.
 */
export function UsageSummaryTiles() {
  const preview = useAdminPreviewMode();
  const [totals, setTotals] = useState<Record<string, number> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ page: "1", limit: "1", sort: "joined", dir: "desc" });
      const res = await fetch(`/api/admin/users?${params.toString()}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || `Request failed: ${res.status}`);
      setTotals((body?.totals as Record<string, number> | undefined) ?? {});
    } catch (err) {
      setError((err as Error).message);
      setTotals(null);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <div data-testid="usage-summary-tiles" data-preview={preview ? "1" : undefined}>
        <p className="text-destructive text-sm">{error}</p>
      </div>
    );
  }

  if (!totals) {
    return (
      <div data-testid="usage-summary-tiles" data-preview={preview ? "1" : undefined}>
        <p className="text-muted-foreground text-sm">Loading usage totals…</p>
      </div>
    );
  }

  const displayed = boostPreviewTotals(totals, preview);

  return (
    <div
      data-testid="usage-summary-tiles"
      data-preview={preview ? "1" : undefined}
      className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-11"
    >
      {USAGE_SUMMARY_TILES.map((tile) => (
        <div key={tile.key} className="rounded-lg border px-2 py-2 text-center">
          <div className="text-lg font-semibold tabular-nums">
            {(displayed[tile.key] ?? 0).toLocaleString()}
          </div>
          <div className="text-muted-foreground text-xs">{tile.label}</div>
        </div>
      ))}
    </div>
  );
}
