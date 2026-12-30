import { Suspense } from "react"
import { PracticeDebates } from "../../components/practice/PracticeDebates"
import type { PracticeDebatesSectionId } from "../../components/practice/practice-debates-sections"
import { RecordToolVisit } from "../../components/tools/favorites/RecordToolVisit"

/**
 * `/practice/debates` — Practice: Online Challenges, Practice Drills,
 * Practice Partners, Topic Sign-ups, Judge Sign-ups and Topics, then the
 * Practice section (Group Lessons, Practice Partners, Practice Round
 * Simulator, Practice vs AI, Word-Count Speeches, AI Judge Decision, Forums)
 * after Topics, navigated from `PracticeSidebarNav`. Outside Next the old
 * `/practice/challenges`, `/practice/drills` and `/practice/partners` routes
 * mount this too, opening on their section (the Next app redirects them to
 * `?section=` instead).
 *
 * Intentionally omits the shared tool chrome (back link, Download, Docs,
 * favorite star) so the active board is the first thing on the page — same
 * pattern as `/research`, `/news`, and `/rank`. The visit is still recorded
 * under Recent; starring is done from the command palette.
 */
export function PracticeDebatesPage({ initialSection }: { initialSection?: PracticeDebatesSectionId }) {
  return (
    <div className="min-h-screen bg-background p-3 pb-24 sm:p-6 sm:pb-24">
      <div className="mx-auto flex max-w-7xl flex-col gap-4">
        <RecordToolVisit href="/practice/debates" />
        <Suspense>
          <PracticeDebates initialSection={initialSection} />
        </Suspense>
      </div>
    </div>
  )
}

export default function PracticeDebatesRoute() {
  return <PracticeDebatesPage />
}
