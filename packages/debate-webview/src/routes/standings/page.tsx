/**
 * @fileoverview Tournament results at `/coaching/standings`: the log of
 * results behind team standings (`saved_tournament_results` when signed in)
 * and the standings it ranks. Settings → Saved to your account links each
 * synced result here as `?result=<id>`, which the panel highlights.
 */
import { Suspense } from "react"
import { ToolPage, ToolPageHeader } from "../../components/tools/ToolPageHeader"
import { LinkedTournamentResultsPanel } from "./LinkedTournamentResultsPanel"

export default function TournamentResultsPage() {
  return (
    <ToolPage>
      <ToolPageHeader href="/coaching/standings" backHref="/coaching" backLabel="coaching" guide="training-tools" />
      <Suspense>
        <LinkedTournamentResultsPanel />
      </Suspense>
    </ToolPage>
  )
}
