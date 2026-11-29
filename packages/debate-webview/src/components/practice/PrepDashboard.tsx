"use client"

/**
 * @fileoverview Prep Dashboard — the research tools and the pre-round prep
 * tools on one tabbed page at `/practice/prep`.
 *
 * Two pages were merged into this one: the Research Workspace (`/research`,
 * whose tabs come first, under the Research, Team Collaboration and
 * Progress & Rewards groups) and the Prep Workspace (this route's own tabs,
 * last, under the Prep group). `/research` and `/research/team` redirect here
 * with the same `?section=` tab id; tab ids do not collide, and each tab
 * keeps its panels, stores and standalone links.
 *
 * Pre-Round Briefings, Scout-to-Strategy, Opponent Team Profiles, Judge
 * Profiles and Prep Notes used to be five separate pages
 * (`/practice/briefings`, `/practice/strategy`, `/practice/opponents`,
 * `/practice/judges`, `/practice/prep-notes`). They read each other's data —
 * a briefing and the strategy ranking both pull from the opponent and judge
 * profiles — so they sit side by side as one tab each. Those old addresses
 * redirect here with `?section=` set to the matching tab.
 *
 * Practice Drills and Practice Partners were tabs here for a while; they now
 * have their own pages (`/practice/drills`, `/practice/partners`) under the
 * sidebar's Practice section, beside Online Challenges, and the Next app
 * redirects their old `?section=drills` / `?section=partners` tab links there.
 *
 * Each panel still owns its store; this file is navigation, built on the same
 * tab strip and `?section=` URL sync as the Coach hub
 * (`components/hubs/HubSectionNav.tsx`), plus the research tabs' shared state
 * (`research/ResearchPanels.tsx`).
 *
 * @module components/practice/PrepDashboard
 */

import { BarChart3, ClipboardList, Crosshair, Gavel, NotebookPen, Users } from "lucide-react"
import { DebaterStatsPanel, OpponentTeamProfilesPanel, PreRoundBriefingsPanel, StrategyPanel } from "@debate-ai/round"
import { JudgeProfilesPanel } from "@debate-ai/speech-writer"
import { PrepNotesWithIdentity } from "../research/identity/PrepNotesWithIdentity"
import {
  RESEARCH_SECTIONS,
  ResearchIdentityCard,
  ResearchSampleBar,
  ResearchSectionPanels,
  isResearchSectionId,
  useResearchWorkspace,
} from "../research/ResearchPanels"
import type { ResearchSectionId } from "../research/research-section-ids"
import { panel, type HubSection } from "../hubs/hub-sections"
import { HubSectionIntro, HubSectionNav, HubSectionPanel, useHubSection } from "../hubs/HubSectionNav"

/** localStorage key remembering the last open tab. */
const SECTION_KEY = "prepWorkspaceSection"

/** One tab per prep tool. Also the `?section=` values the old prep routes redirect to. */
export type PrepWorkspaceSectionId = "briefings" | "strategy" | "opponents" | "judges" | "notes" | "stats"

/** Every tab of the dashboard: the research tabs, then the prep tabs. */
export type PrepDashboardSectionId = ResearchSectionId | PrepWorkspaceSectionId

/** Label of the group the prep tabs sit under. */
const GROUP_PREP = "Prep"

/**
 * The prep tabs, in the order a team works through them before a round. They
 * close the dashboard's tab list, after the research tabs.
 */
const PREP_SECTIONS: readonly HubSection<PrepWorkspaceSectionId>[] = [
  {
    id: "briefings",
    group: GROUP_PREP,
    label: "Pre-Round Briefings",
    icon: ClipboardList,
    description: "One briefing per upcoming round: opponent scouting, judge tendencies, head-to-head record, and team prep notes.",
    guide: "training-tools",
    panels: [panel("Pre-Round Briefings")],
  },
  {
    id: "strategy",
    group: GROUP_PREP,
    label: "Scout-to-Strategy",
    icon: Crosshair,
    description: "Turn the saved opponent and judge profiles into a ranked list of case options and a matchup risk level.",
    guide: "training-tools",
    panels: [panel("Scout-to-Strategy")],
  },
  {
    id: "opponents",
    group: GROUP_PREP,
    label: "Opponent Team Profiles",
    icon: Users,
    description: "Records, Aff/Neg side tendencies, and the arguments and cases each scouted team runs most.",
    guide: "training-tools",
    panels: [panel("Opponent Team Profiles")],
  },
  {
    id: "judges",
    group: GROUP_PREP,
    label: "Judge Profiles",
    icon: Gavel,
    description: "Side-vote bias, average speaker points, speed tolerance, and theory receptiveness for every saved judge.",
    guide: "training-tools",
    panels: [panel("Judge Profiles")],
  },
  {
    id: "notes",
    group: GROUP_PREP,
    label: "Prep Notes",
    icon: NotebookPen,
    description: "Live prep notes across every flow, needs-follow-up first, with handoff to a teammate.",
    guide: "training-tools",
    panels: [panel("Prep Notes")],
  },
  {
    id: "stats",
    group: GROUP_PREP,
    label: "Debater Stats",
    icon: BarChart3,
    description: "Win rate, Aff/Neg split, division and argument breakdowns and recent form from the rounds you've logged.",
    guide: "training-tools",
    panels: [panel("Debater Stats")],
  },
]

/**
 * The dashboard's tabs: the Research Workspace's tabs first, in their groups,
 * then the Prep group.
 */
export const PREP_DASHBOARD_SECTIONS: readonly HubSection<PrepDashboardSectionId>[] = [
  ...RESEARCH_SECTIONS,
  ...PREP_SECTIONS,
]

/**
 * The Prep Dashboard URL for one tab — where each old standalone route now
 * points.
 *
 * @param section - The tab to open.
 */
export function prepDashboardHref(section: PrepDashboardSectionId): string {
  return `/practice/prep?section=${section}`
}

/** Props for {@link PrepDashboard}. */
export interface PrepDashboardProps {
  /** Tab to open when the URL names none (an old route's tab, outside Next). */
  initialSection?: PrepDashboardSectionId
}

/**
 * Tabbed page over the research and prep tools.
 *
 * @param props - See {@link PrepDashboardProps}.
 */
export function PrepDashboard({ initialSection }: PrepDashboardProps) {
  const [section, setSection] = useHubSection(PREP_DASHBOARD_SECTIONS, SECTION_KEY, initialSection)
  const research = useResearchWorkspace()
  const active = PREP_DASHBOARD_SECTIONS.find((entry) => entry.id === section) ?? PREP_DASHBOARD_SECTIONS[0]
  const researchSection = isResearchSectionId(active.id) ? active.id : null

  return (
    <div className="flex flex-col gap-4">
      <HubSectionNav
        sections={PREP_DASHBOARD_SECTIONS}
        active={active.id}
        onChange={setSection}
        label="Prep Dashboard sections"
        showPanelCounts={false}
        sticky={false}
      />
      {researchSection ? <ResearchSampleBar state={research} /> : null}
      {researchSection ? <ResearchIdentityCard state={research} /> : null}
      <HubSectionIntro section={active} />
      <HubSectionPanel key={researchSection ? research.sampleVersion : "prep"} id={active.id}>
        {researchSection ? <ResearchSectionPanels section={researchSection} state={research} /> : null}
        {active.id === "briefings" ? <PreRoundBriefingsPanel /> : null}
        {active.id === "strategy" ? <StrategyPanel /> : null}
        {active.id === "opponents" ? <OpponentTeamProfilesPanel /> : null}
        {active.id === "judges" ? <JudgeProfilesPanel /> : null}
        {active.id === "notes" ? <PrepNotesWithIdentity /> : null}
        {active.id === "stats" ? <DebaterStatsPanel /> : null}
      </HubSectionPanel>
    </div>
  )
}

export default PrepDashboard
