import { Suspense } from "react"
import { ExtensionFeatures, ExtensionInstallLink } from "../../components/research/ExtensionPromo"
import { ResearchHub, type ResearchWorkspaceSectionId } from "../../components/research/ResearchHub"
import { ToolPage, ToolPageHeader } from "../../components/tools/ToolPageHeader"

/**
 * `/research` — the Research Workspace, with the old Prep Workspace's tabs
 * under its "Round Prep" group. Outside Next the old Team Research routes
 * (`/research/team`, the `/research/cards/*` tools it replaced and
 * `/practice/level`) and the old prep routes (`/practice/prep`,
 * `/practice/briefings`, …) mount this too, each opening on its matching tab
 * (the Next app redirects them to `?section=` instead).
 */
export function ResearchWorkspacePage({ initialSection }: { initialSection?: ResearchWorkspaceSectionId }) {
  return (
    <ToolPage>
      <ToolPageHeader
        href="/research"
        backHref="/research/cards"
        backLabel="shared cards"
        guide="research-collaboration"
        actions={<ExtensionInstallLink />}
      >
        <ExtensionFeatures />
      </ToolPageHeader>
      <Suspense>
        <ResearchHub initialSection={initialSection} />
      </Suspense>
    </ToolPage>
  )
}

export default function ResearchPage() {
  return <ResearchWorkspacePage />
}
