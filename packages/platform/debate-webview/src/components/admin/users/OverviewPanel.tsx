"use client";

import { EstimateMetricsTiles } from "./EstimateMetricsTiles";
import { MonthlyUsersCard } from "./MonthlyUsersCard";
import { UsageSummaryTiles } from "./UsageSummaryTiles";

/**
 * Admin home (Overview): usage summary tiles with icons/tooltips, debate
 * activity estimates (measured vs labeled estimates), plus the Amplitude
 * daily-users chart (summary chips and hover detail).
 */
export function OverviewPanel() {
  return (
    <div className="flex flex-col gap-6" data-testid="admin-overview">
      <UsageSummaryTiles />
      <EstimateMetricsTiles />
      <MonthlyUsersCard />
    </div>
  );
}
