"use client"

/**
 * @fileoverview Research Workspace — one tabbed app surface over every
 * crowdsourcing panel and every pre-round prep panel, at `/research`.
 *
 * Tabs are split into labelled groups so a long strip reads as a few sets:
 *
 * - **Research** — working the evidence (`ResearchPanels.tsx`): coverage,
 *   library, evidence, review, scoring.
 * - **Round Prep** — getting ready for a round (`PrepPanels.tsx`): Pre-Round
 *   Briefings, Scout-to-Strategy, Opponent Team Profiles, Judge Profiles, Prep
 *   Notes and Debater Stats. These were the Prep Workspace (`/practice/prep`);
 *   it and its five old standalone routes redirect to the matching tab.
 * - **Team Collaboration** and **Progress & Rewards** — working the evidence
 *   with the squad and tracking the squad's contributions.
 *
 * Each panel already reads (and writes) its own localStorage store, so this is
 * purely navigation: the tab strip, the sample-data bar and identity card that
 * wrap the research tabs, and `?section=` URL sync
 * (`components/hubs/HubSectionNav.tsx`).
 *
 * Team Research (`/research/team`) and the old `/research/cards/*` routes also
 * redirect to a tab here (`research-section-ids.ts`).
 */

import { useSearchParams } from "next/navigation"
import { SPRINT_SESSION_LINK_PARAM } from "@debate-ai/team-collaboration"
import {
  ResearchIdentityCard,
  ResearchSampleBar,
  ResearchSectionPanels,
  RESEARCH_SECTIONS,
  isResearchSectionId,
  useResearchWorkspace,
} from "./ResearchPanels"
import { PREP_SECTIONS, PrepSectionPanels, isPrepSectionId } from "./PrepPanels"
import type { ResearchSectionId } from "./research-section-ids"
import type { PrepSectionId } from "./prep-section-ids"
import type { HubSection } from "../hubs/hub-sections"
import { HubSectionIntro, HubSectionNav, HubSectionPanel, useHubSection } from "../hubs/HubSectionNav"

/** localStorage key remembering the last open section. */
const SECTION_KEY = "researchHubSection"

/** Every tab of the workspace: its `?section=` URL value. */
export type ResearchWorkspaceSectionId = ResearchSectionId | PrepSectionId

/**
 * The workspace's tabs, in strip order. Round Prep sits right after the
 * evidence tabs it draws on, ahead of the team tabs.
 */
export const RESEARCH_WORKSPACE_SECTIONS: readonly HubSection<ResearchWorkspaceSectionId>[] = [
  ...RESEARCH_SECTIONS.filter((section) => section.group === RESEARCH_SECTIONS[0].group),
  ...PREP_SECTIONS,
  ...RESEARCH_SECTIONS.filter((section) => section.group !== RESEARCH_SECTIONS[0].group),
]

/** Props for {@link ResearchHub}. */
export interface ResearchHubProps {
  /** Tab to open when the URL names none (an old route's tab, outside Next). */
  initialSection?: ResearchWorkspaceSectionId
}

/**
 * Tabbed hub over the research and round-prep panels.
 *
 * @param props - See {@link ResearchHubProps}.
 * @returns The research hub element.
 */
export function ResearchHub({ initialSection }: ResearchHubProps = {}) {
  const [section, setSection] = useHubSection(RESEARCH_WORKSPACE_SECTIONS, SECTION_KEY, initialSection)
  const research = useResearchWorkspace()
  // `?sprintSession=<id>` (Settings → More saved work → Topic sprints → Manage)
  // lands the Topic Sprint panel on that scheduled session, switching the topic.
  const linkedSprintSessionId = useSearchParams()?.get(SPRINT_SESSION_LINK_PARAM) ?? null

  const active = RESEARCH_WORKSPACE_SECTIONS.find((entry) => entry.id === section) ?? RESEARCH_WORKSPACE_SECTIONS[0]
  const researchSection = isResearchSectionId(active.id) ? active.id : null
  const prepSection = isPrepSectionId(active.id) ? active.id : null

  return (
    <div className="flex flex-col gap-4">
      <HubSectionNav
        sections={RESEARCH_WORKSPACE_SECTIONS}
        active={active.id}
        onChange={setSection}
        label="Research sections"
        showPanelCounts={false}
        sticky={false}
        grouped
      />
      {researchSection ? <ResearchSampleBar state={research} /> : null}
      {researchSection ? <ResearchIdentityCard state={research} /> : null}
      <HubSectionIntro section={active} />

      <HubSectionPanel key={researchSection ? research.sampleVersion : active.id} id={active.id}>
        {researchSection ? (
          <ResearchSectionPanels section={researchSection} state={research} linkedSprintSessionId={linkedSprintSessionId} />
        ) : null}
        {prepSection ? <PrepSectionPanels section={prepSection} /> : null}
      </HubSectionPanel>
    </div>
  )
}
