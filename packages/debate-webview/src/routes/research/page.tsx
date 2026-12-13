import { Suspense } from "react"
import { ResearchHub, type ResearchWorkspaceSectionId } from "../../components/research/ResearchHub"
import { RecordToolVisit } from "../../components/tools/favorites/RecordToolVisit"

/**
 * `/research` — the Research Workspace, with the old Prep Workspace's tabs
 * under its "Round Prep" group. Outside Next the old Team Research routes
 * (`/research/team`, the `/research/cards/*` tools it replaced and
 * `/practice/level`) and the old prep routes (`/practice/prep`,
 * `/practice/briefings`, …) mount this too, each opening on its matching tab
 * (the Next app redirects them to `?section=` instead).
 *
 * Intentionally omits the shared tool chrome (back link, Chrome extension
 * install button, Docs, favorite star) so the Prep Tools section tabs are
 * the first content on the page — same pattern as `/news` and `/rank`. A tab
 * that is a `/tools` catalog entry (`?section=programs`) carries its own star
 * in its intro card instead (`ResearchHub`).
 */
export function ResearchWorkspacePage({ initialSection }: { initialSection?: ResearchWorkspaceSectionId }) {
  return (
    <div className="min-h-screen bg-background p-3 pb-24 sm:p-6 sm:pb-24">
      <div className="mx-auto flex max-w-7xl flex-col gap-4">
        <RecordToolVisit href="/research" />
        <Suspense>
          <ResearchHub initialSection={initialSection} />
        </Suspense>
      </div>
    </div>
  )
}

export default function ResearchPage() {
  return <ResearchWorkspacePage />
}
