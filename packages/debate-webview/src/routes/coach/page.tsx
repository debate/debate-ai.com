import { Suspense } from "react"
import { ResearchHub } from "../../components/research/ResearchHub"
import type { CoachingSectionId } from "../../components/research/coaching-section-ids"
import { ToolPage, ToolPageHeader } from "../../components/tools/ToolPageHeader"

/**
 * `/coaching` — legacy address for Prep Tools' Coaching tabs. The Next app
 * redirects here to `/research`; outside Next this page mounts the same hub
 * so old `/coaching?section=` links and the webview router stay green.
 */
export function CoachingPage({ initialSection }: { initialSection?: CoachingSectionId }) {
  return (
    <ToolPage>
      <ToolPageHeader href="/research" backHref="/debate" backLabel="round workspace" guide="training-tools" />
      <Suspense>
        <ResearchHub initialSection={initialSection} />
      </Suspense>
    </ToolPage>
  )
}

export default function CoachPage() {
  return <CoachingPage />
}
