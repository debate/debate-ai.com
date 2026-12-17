import { CoachingPage } from "../coach/page"

/**
 * Old `/practice/prep-notes` address: Prep Notes is a panel of the Coach
 * Workspace's Prep stage now, not a Research Workspace tab (outside Next; the
 * Next app redirects to `/research?section=workspace&stage=prep`).
 */
export default function Page() {
  return <CoachingPage initialSection="workspace" />
}
