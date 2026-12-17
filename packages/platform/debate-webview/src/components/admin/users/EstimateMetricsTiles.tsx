"use client";

import type { ComponentType } from "react";
import { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  CalendarRange,
  Gavel,
  Trophy,
  UserRound,
  UsersRound,
} from "lucide-react";
import { boostPreviewStat } from "../../../lib/admin/preview-stats";
import { useAdminPreviewMode } from "../../../lib/admin/use-admin-preview-mode";
import { Badge } from "../../../ui/primitives/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../../ui/primitives/tooltip";

type EstimateSource = "measured" | "estimate";

interface OverviewEstimateMetric {
  key: string;
  label: string;
  value: number | null;
  period: string;
  source: EstimateSource;
  description: string;
}

interface OverviewEstimates {
  generatedAt: string;
  seasonLabel: string;
  metrics: OverviewEstimateMetric[];
}

const TILE_ICONS: Record<string, ComponentType<{ className?: string; "aria-hidden"?: boolean }>> = {
  tournamentsSeason: CalendarRange,
  tournamentsMonth: CalendarDays,
  guestUniquesMonth: UserRound,
  judgesActiveMonth: Gavel,
  activeTeams: UsersRound,
  activeIndividuals: Trophy,
};

/**
 * Overview strip of debate-activity estimates (hosted tournaments, guests,
 * judges, rankings rosters). Loads `/api/admin/overview-estimates`. Values are
 * labeled Measured vs Estimate; `preview=1` boosts numeric displays only.
 */
export function EstimateMetricsTiles() {
  const preview = useAdminPreviewMode();
  const [data, setData] = useState<OverviewEstimates | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/admin/overview-estimates");
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || `Request failed: ${res.status}`);
      setData(body as OverviewEstimates);
    } catch (err) {
      setError((err as Error).message);
      setData(null);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <div data-testid="estimate-metrics-tiles" data-preview={preview ? "1" : undefined}>
        <p className="text-destructive text-sm">{error}</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div data-testid="estimate-metrics-tiles" data-preview={preview ? "1" : undefined}>
        <p className="text-muted-foreground text-sm">Loading estimate metrics…</p>
      </div>
    );
  }

  const metrics = Array.isArray(data.metrics) ? data.metrics : [];

  return (
    <section data-testid="estimate-metrics-tiles" data-preview={preview ? "1" : undefined} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold tracking-tight">Debate activity estimates</h3>
          <p className="text-muted-foreground text-xs">
            Season {data.seasonLabel ?? "—"}. Measured when D1 / rankings data exists; otherwise labeled Estimate.
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {metrics.map((tile) => {
          const Icon = TILE_ICONS[tile.key] ?? CalendarDays;
          const raw = tile.value;
          const display =
            raw === null ? "—" : boostPreviewStat(raw, preview && tile.source === "measured").toLocaleString();
          return (
            <Tooltip key={tile.key}>
              <TooltipTrigger asChild>
                <div
                  data-testid={`estimate-tile-${tile.key}`}
                  data-source={tile.source}
                  tabIndex={0}
                  className="bg-card flex min-w-0 flex-col gap-2 rounded-lg border px-3 py-3 outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs font-medium">
                      <Icon className="size-3.5 shrink-0" aria-hidden />
                      <span className="truncate">{tile.label}</span>
                    </div>
                    <Badge variant={tile.source === "measured" ? "secondary" : "outline"} className="shrink-0 px-1.5 py-0 text-[10px]">
                      {tile.source === "measured" ? "Measured" : "Estimate"}
                    </Badge>
                  </div>
                  <div className="text-xl font-semibold tabular-nums leading-none tracking-tight">{display}</div>
                  <div className="text-muted-foreground truncate text-[11px]">{tile.period}</div>
                </div>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={6} className="max-w-xs text-left">
                <p className="font-medium">
                  {tile.label}: {display}
                </p>
                <p className="text-background/80 mt-1">{tile.description}</p>
                <p className="text-background/70 mt-1">
                  {tile.source === "measured" ? "Measured from live site data" : "Estimate / proxy"}
                  {preview && tile.source === "measured" ? " (preview boost on)" : ""}. Period: {tile.period}.
                </p>
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    </section>
  );
}
