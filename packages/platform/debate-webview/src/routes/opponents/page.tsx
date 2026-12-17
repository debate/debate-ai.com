import { ResearchWorkspacePage } from "../research/page"

/** Old `/practice/opponents` address: now the Research Workspace's "opponents" tab (outside Next; the Next app redirects). */
export default function Page() {
  return <ResearchWorkspacePage initialSection="opponents" />
}
