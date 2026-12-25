"use client"

/**
 * @fileoverview Practice Debates — Online Challenges, Practice Drills,
 * Practice Partners, Topic Sign-ups, Judge Sign-ups and Topics on one tabbed
 * page at `/practice/debates`. Topic Sign-ups stays at
 * `?section=topics&topic=…` (every listed resolution links there). Topics
 * (`?section=statistics`) is the Topics & Statistics catalog; `/topics`
 * still renders that same catalog on its own.
 *
 * The three used to be separate pages in a Practice section of their own.
 * They are all "practice against someone", so they now sit side by side as
 * one tab each. The old `/practice/challenges`, `/practice/drills` and
 * `/practice/partners` addresses redirect to their tab
 * (`?section=challenges|drills|partners`); a `#judge` fragment on the old
 * partners link survives the redirect.
 *
 * Navigation only, on the same tab strip and `?section=` URL sync as News
 * (`components/news/NewsAndForums.tsx`).
 *
 * Online Challenges, Practice Drills, Practice Partners, Topic Sign-ups and
 * Judge Sign-ups skip the per-section intro card (title, blurb, guide and
 * panel chips) so each board starts immediately. The Topics tab still shows
 * that card.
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
import { HubSectionIntro, HubSectionNav, HubSectionPanel, useHubSection } from "../hubs/HubSectionNav"
import { practiceDebatesHref, PRACTICE_DEBATES_HREF, type PracticeDebatesSectionId } from "./practice-debates-sections"

/** localStorage key remembering the last open tab. */
const SECTION_KEY = "practiceDebatesSection"

/** The page's tabs, in sidebar order. Also the `?section=` values. */
export const PRACTICE_DEBATES_SECTIONS: readonly HubSection<PracticeDebatesSectionId>[] = [
  {
    id: "challenges",
    label: "Online Challenges",
    icon: Award,
    description:
      "Challenge another player or the AI to a written debate on any resolution, in any format, and earn XP, win-streak boosts and trophies.",
    guide: "practice-tools",
    panels: [panel("Online Challenges")],
  },
  {
    id: "drills",
    label: "Practice Drills",
    icon: Dumbbell,
    description:
      "Rebuttal Redos your judges assign after each round (earn fiat points), Rebuttal Playlists of the greatest rounds — redo the Aff or Neg rebuttal paired with another student or the AI — plus overview, frontline, cross-ex and collapse drills from each round's flow.",
    guide: "training-tools",
    panels: [panel("Rebuttal Redos"), panel("Rebuttal Playlists"), panel("Practice Drills")],
  },
  {
    id: "partners",
    label: "Practice Partners",
    icon: Handshake,
    description:
      "Challenge other debaters to a virtual practice round, or volunteer to debate, judge or coach.",
    guide: "practice-tools",
    panels: [panel("Practice Partners")],
  },
  {
    id: "topics",
    label: "Topic Sign-ups",
    icon: Users,
    description:
      "Sign up to debate any past resolution or philosophical topic, find partners and start a research squad for it, and add new research for everyone debating it.",
    guide: "practice-tools",
    panels: [panel("Topic Sign-ups")],
  },
  {
    id: "judges",
    label: "Judge Sign-ups",
    icon: Scale,
    description:
      "Sign up to judge tournaments on upcoming circuit weekends, answer hire requests, and hire judges for your own tournament from the Judge Pool.",
    guide: "practice-tools",
    panels: [panel("Judge Pool")],
  },
  {
    id: "statistics",
    label: "Topics",
    icon: BarChart3,
    description:
      "Every season's debate resolutions and research areas, plus the topic poll. Click a resolution to sign up to debate it.",
    guide: "practice-tools",
    panels: [panel("Topics", "/topics")],
  },
]

/** Props for {@link PracticeDebates}. */
export interface PracticeDebatesProps {
  /** Tab to open when the URL names none (an old route's tab, outside Next). */
  initialSection?: PracticeDebatesSectionId
}

/**
 * Tabbed page over Online Challenges, Practice Drills, Practice Partners,
 * Topic Sign-ups, Judge Sign-ups and Topics.
 *
 * @param props - See {@link PracticeDebatesProps}.
 */
export function PracticeDebates({ initialSection }: PracticeDebatesProps) {
  const [section, setSection] = useHubSection(PRACTICE_DEBATES_SECTIONS, SECTION_KEY, initialSection)
  const active = PRACTICE_DEBATES_SECTIONS.find((entry) => entry.id === section) ?? PRACTICE_DEBATES_SECTIONS[0]

  // Older hire notifications link to the Practice Partners tab with a
  // `#judge-pool` fragment; the Judge Pool now has its own tab, so open it.
  useEffect(() => {
    if (window.location.hash === "#judge-pool") setSection("judges")
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="flex flex-col gap-4">
      <HubSectionNav
        sections={PRACTICE_DEBATES_SECTIONS}
        active={section}
        onChange={setSection}
        label="Practice debates"
        showPanelCounts={false}
      />
      {section === "statistics" ? <HubSectionIntro section={active} /> : null}
      <HubSectionPanel id={section}>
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
