import ResearchAgentEmbed from "../../doc/ResearchAgentEmbed"

/**
 * `/research/agents` — the quick-search research agents (the same workspace as
 * `/research/docs`: research chat plus the REASON docs editor), opened inside
 * the app's own sidebar instead of taking over the screen.
 *
 * `/research/docs` is a dock destination that hosts its own sidebar and so
 * skips the generic tool sidebar; this route is a Research tool row like any
 * other, so the main sidebar stays on screen beside the agents and the agents'
 * own files/tabs sidebar sits inside the page.
 */
export default function ResearchAgentsPage() {
  return (
    <div className="relative h-screen">
      <ResearchAgentEmbed embedded />
    </div>
  )
}
