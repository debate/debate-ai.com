import { ResearchWorkspacePage } from "../research/page"

/** Old `/practice/prep-notes` address: now the Research Workspace's "notes" tab (outside Next; the Next app redirects). */
export default function Page() {
  return <ResearchWorkspacePage initialSection="notes" />
}
