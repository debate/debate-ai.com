import { ResearchWorkspacePage } from "../research/page"

/** Old `/practice/judges` address: now the Research Workspace's "judges" tab (outside Next; the Next app redirects). */
export default function Page() {
  return <ResearchWorkspacePage initialSection="judges" />
}
