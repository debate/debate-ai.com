"use client";

import { ResultsPage } from "./ResultsPage";

/** Pairings now live with each division's results on the combined listings. */
export function RoundsPage({ tournId }: { tournId: number }) {
  return <ResultsPage tournId={tournId} />;
}
