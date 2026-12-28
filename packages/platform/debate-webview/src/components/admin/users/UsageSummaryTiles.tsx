"use client";

import type { ComponentType } from "react";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  BookOpen,
  Bot,
  FileText,
  Film,
  Gavel,
  Layers,
  MessageSquareText,
  Mic,
  Repeat,
  Swords,
  Type,
  UserCheck,
  Users,
} from "lucide-react";
import { boostPreviewTotals } from "../../../lib/admin/preview-stats";
import { useAdminPreviewMode } from "../../../lib/admin/use-admin-preview-mode";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../../ui/primitives/tooltip";
import { USAGE_SUMMARY_TILES, type UsageSummaryTileKey } from "./usage-summary";

const TILE_ICONS: Record<UsageSummaryTileKey, ComponentType<{ className?: string; "aria-hidden"?: boolean }>> = {
  users: Users,
  monthlyActiveUsers: UserCheck,
  activity: Layers,
  videosWatched: Film,
  docs: BookOpen,
  flows: Activity,
  rounds: FileText,
  wordCountRounds: Type,
  judgeDecisions: Gavel,
  speeches: Mic,
  drills: MessageSquareText,
  practiceRoundsVsAi: Bot,
  practiceRoundsVsHumans: Swords,
  videoRebuttalRedos: Repeat,
};

/**
 * Site-wide usage aggregates as a wrapping tile grid. Loads totals from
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
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5"
    >
      {USAGE_SUMMARY_TILES.map((tile) => {
        const Icon = TILE_ICONS[tile.key];
        const value = displayed[tile.key] ?? 0;
        const formatted = value.toLocaleString();
        return (
          <Tooltip key={tile.key}>
            <TooltipTrigger asChild>
              <div
                data-testid={`usage-tile-${tile.key}`}
                tabIndex={0}
                className="bg-card flex min-w-0 flex-col gap-2 rounded-lg border px-3 py-3 outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
                  <Icon className="size-3.5 shrink-0" aria-hidden />
                  <span className="leading-tight">{tile.label}</span>
                </div>
                <div className="text-xl font-semibold tabular-nums leading-none tracking-tight">{formatted}</div>
              </div>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={6} className="max-w-xs text-left">
              <p className="font-medium">
                {tile.label}: {formatted}
              </p>
              <p className="text-background/80 mt-1">{tile.description}</p>
              <p className="text-background/70 mt-1">
                {"period" in tile ? tile.period : "All-time site total"}
                {preview ? " (preview boost on)" : ""}.
              </p>
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}
