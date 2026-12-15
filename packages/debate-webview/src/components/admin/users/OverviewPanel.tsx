"use client";

import { MonthlyUsersCard } from "./MonthlyUsersCard";
import { UsageSummaryTiles } from "./UsageSummaryTiles";

/**
 * Admin home (Overview): the same usage summary tiles as Users, plus the
 * Amplitude daily-users chart that used to live only on the Users tab.
 */
export function OverviewPanel() {
  return (
    <div className="flex flex-col gap-6" data-testid="admin-overview">
      <UsageSummaryTiles />
      <MonthlyUsersCard />
    </div>
  );
}
