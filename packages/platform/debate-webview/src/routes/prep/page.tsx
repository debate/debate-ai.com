import { ResearchWorkspacePage } from "../research/page"

/**
 * Old `/practice/prep` address — the Prep Workspace merged into the Research
 * Workspace, whose `?section=` tab ids include the prep tabs, so this is the
 * Research Workspace itself (outside Next; the Next app redirects).
 */
export default function PrepPage() {
  return <ResearchWorkspacePage />
}
