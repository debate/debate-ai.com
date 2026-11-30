import { ResearchWorkspacePage } from "../research/page"

/** Old `/practice/briefings` address: now the Research Workspace's "briefings" tab (outside Next; the Next app redirects). */
export default function Page() {
  return <ResearchWorkspacePage initialSection="briefings" />
}
