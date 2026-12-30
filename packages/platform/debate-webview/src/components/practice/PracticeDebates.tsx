"use client"

/**
 * @fileoverview Practice — the Practice section (Group Lessons, Practice
 * Partners, Practice Round Simulator, Practice vs AI, Word-Count Speeches,
 * AI Judge Decision, Forums) plus Online Challenges, Practice Drills,
 * Practice Partners, Topic Sign-ups, Judge Sign-ups and Topics on one
 * sectioned page at `/practice/debates`.
 *
 * Section navigation lives in the left chrome like Teamwork and the Videos
 * library tree (`PracticeSidebarNav` in `AppSidebarShell`), not an in-page
 * tab strip:
 *
 * - **Practice Debates** — Online Challenges, Practice Drills, Practice
 *   Partners, Topic Sign-ups (`?section=topics&topic=…`), Judge Sign-ups, and
 *   Topics (`?section=statistics`, also standalone at `/topics`).
 * - **Practice** — Practice (`PracticePanels.tsx`: Group Lessons, Practice
 *   Partners, Practice Round Simulator, Practice vs AI, Word-Count Speeches,
 *   AI Judge Decision, Forums), moved here from Teamwork's sidebar and listed
 *   immediately after Topics.
 *
 * Below `md` the shell column is gone (drawer only), so this page also mounts
 * `PracticeSidebarNav` in a `md:hidden` block — same pattern as `ResearchHub`.
 *
 * Practice, Online Challenges, Practice Drills, Practice Partners, Topic
 * Sign-ups and Judge Sign-ups skip the per-section intro card (title, blurb,
 * guide and panel chips) so each board starts immediately. The Topics section
 * still shows that card.
 *
 * @module components/practice/PracticeDebates
 */

import { useEffect } from "react"
import { Award, BarChart3, Dumbbell, Handshake, Scale, Users } from "lucide-react"
import {
  ChallengesPanel,
  DrillSetsPanel,
  JudgePoolPanel,
  PracticePartnersPanel,
  RebuttalPlaylistsPanel,
  RebuttalRedosPanel,
  RoundToolsCrossLinks,
  TopicSignupsPanel,
} from "@debate-ai/practice-rounds"
import { TopicsExperience } from "@debate-ai/videos"
import { panel, type HubSection } from "../hubs/hub-sections"
import { HubSectionIntro, HubSectionPanel, useHubSection } from "../hubs/HubSectionNav"
import { PracticeSidebarNav } from "../layout/app-sidebar/PracticeSidebarNav"
import { PracticeSectionPanels } from "./PracticePanels"
import { GROUP_PRACTICE_DEBATES, PRACTICE_SECTIONS } from "./practice-sections"
import { practiceDebatesHref, PRACTICE_DEBATES_HREF, type PracticeDebatesSectionId } from "./practice-debates-sections"

/** localStorage key remembering the last open section. */
const SECTION_KEY = "practiceDebatesSection"

/** The page's sections, in sidebar order. Also the `?section=` values. */
export const PRACTICE_DEBATES_SECTIONS: readonly HubSection<PracticeDebatesSectionId>[] = [
  {
    id: "challenges",
    group: GROUP_PRACTICE_DEBATES,
    label: "Online Challenges",
    icon: Award,
    description:
      "Challenge another player or the AI to a written debate on any resolution, in any format, and earn XP, win-streak boosts and trophies.",
    guide: "practice-tools",
    panels: [panel("Online Challenges")],
  },
  {
    id: "drills",
    group: GROUP_PRACTICE_DEBATES,
    label: "Practice Drills",
    icon: Dumbbell,
    description:
      "Rebuttal Redos your judges assign after each round (earn fiat points), Rebuttal Playlists of the greatest rounds — redo the Aff or Neg rebuttal paired with another student or the AI — plus overview, frontline, cross-ex and collapse drills from each round's flow.",
    guide: "training-tools",
    panels: [panel("Rebuttal Redos"), panel("Rebuttal Playlists"), panel("Practice Drills")],
  },
  {
    id: "partners",
    group: GROUP_PRACTICE_DEBATES,
    label: "Practice Partners",
    icon: Handshake,
    description:
      "Challenge other debaters to a virtual practice round, or volunteer to debate, judge or coach.",
    guide: "practice-tools",
    panels: [panel("Practice Partners")],
  },
  {
    id: "topics",
    group: GROUP_PRACTICE_DEBATES,
    label: "Topic Sign-ups",
    icon: Users,
    description:
      "Sign up to debate any past resolution or philosophical topic, find partners and start a research squad for it, and add new research for everyone debating it.",
    guide: "practice-tools",
    panels: [panel("Topic Sign-ups")],
  },
  {
    id: "judges",
    group: GROUP_PRACTICE_DEBATES,
    label: "Judge Sign-ups",
    icon: Scale,
    description:
      "Sign up to judge tournaments on upcoming circuit weekends, answer hire requests, and hire judges for your own tournament from the Judge Pool.",
    guide: "practice-tools",
    panels: [panel("Judge Pool")],
  },
  {
    id: "statistics",
    group: GROUP_PRACTICE_DEBATES,
    label: "Topics",
    icon: BarChart3,
    description:
      "Every season's debate resolutions and research areas, plus the topic poll. Click a resolution to sign up to debate it.",
    guide: "practice-tools",
    panels: [panel("Topics", "/topics")],
  },
  ...PRACTICE_SECTIONS,
]

/** Props for {@link PracticeDebates}. */
export interface PracticeDebatesProps {
  /** Section to open when the URL names none (an old route's section, outside Next). */
  initialSection?: PracticeDebatesSectionId
}

/**
 * Sectioned page over Practice Debates (Online Challenges, Practice Drills,
 * Practice Partners, Topic Sign-ups, Judge Sign-ups and Topics) and Practice
 * (Group Lessons, Practice Partners, Practice Round Simulator, Practice vs AI,
 * Word-Count Speeches, AI Judge Decision, Forums), listed after Topics.
 *
 * @param props - See {@link PracticeDebatesProps}.
 */
export function PracticeDebates({ initialSection }: PracticeDebatesProps) {
  const [section, setSection] = useHubSection(PRACTICE_DEBATES_SECTIONS, SECTION_KEY, initialSection)
  const active = PRACTICE_DEBATES_SECTIONS.find((entry) => entry.id === section) ?? PRACTICE_DEBATES_SECTIONS[0]

  // Older hire notifications link to the Practice Partners tab with a
  // `#judge-pool` fragment; the Judge Pool now has its own section, so open it.
  useEffect(() => {
    if (window.location.hash === "#judge-pool") setSection("judges")
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="flex flex-col gap-4">
      {/* Desktop nav is `PracticeSidebarNav` in `AppSidebarShell`; below md that
          column is not drawn, so mirror Teamwork and keep the section list here. */}
      <div className="md:hidden">
        <PracticeSidebarNav fallbackActiveId={section} />
      </div>
      {section === "statistics" ? <HubSectionIntro section={active} /> : null}
      <HubSectionPanel id={section}>
        {section === "practice" ? <PracticeSectionPanels section="practice" /> : null}
        {section === "challenges" ? <ChallengesPanel /> : null}
        {section === "drills" ? (
          <div className="flex flex-col gap-4">
            <RoundToolsCrossLinks currentHref={practiceDebatesHref("drills")} />
            <RebuttalRedosPanel />
            <RebuttalPlaylistsPanel />
            <DrillSetsPanel />
          </div>
        ) : null}
        {section === "partners" ? <PracticePartnersPanel /> : null}
        {section === "topics" ? <TopicSignupsPanel /> : null}
        {section === "judges" ? <JudgePoolPanel /> : null}
        {section === "statistics" ? <TopicsExperience /> : null}
      </HubSectionPanel>
    </div>
  )
}

export { PRACTICE_DEBATES_HREF }
export default PracticeDebates
