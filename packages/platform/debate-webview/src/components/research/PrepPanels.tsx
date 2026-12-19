"use client"

/**
 * @fileoverview The Round Prep tabs of the Research Workspace (`/research`) —
 * the pre-round tools that used to be the Prep Workspace at `/practice/prep`.
 *
 * Pre-Round Briefings, Scout-to-Strategy, Opponent Team Profiles and Judge
 * Profiles were standalone pages and then one tabbed Prep Workspace. They
 * read each other's data — a briefing and the
 * strategy ranking both pull from the opponent and judge profiles — so they
 * stay side by side as one tab each, now under the "Round Prep" group of the
 * Research Workspace's tab strip. `/practice/prep` and the old per-tool
 * `/practice/*` routes redirect to the matching `/research?section=` tab
 * (`prep-section-ids.ts`). Prep Notes and Debater Stats are panels of the
 * Coach Workspace hub's Prep stage only (`components/coach/CoachHub.tsx`),
 * now under Teamwork's Coaching group.
 *
 * Each panel still owns its store; this file is navigation data plus the
 * panels each tab mounts ({@link PrepSectionPanels}).
 *
 * @module components/research/PrepPanels
 */

import { useSearchParams } from "next/navigation"
import { ClipboardList, Crosshair, Gavel, Users } from "lucide-react"
import { OpponentTeamProfilesPanel, PreRoundBriefingsPanel, StrategyPanel } from "@debate-ai/round"
import { JUDGE_PROFILE_LINK_PARAM, JUDGE_ROUND_LINK_PARAM, JudgeProfilesPanel } from "@debate-ai/speech-writer"
import type { PrepSectionId } from "./prep-section-ids"
import { panel, type HubSection } from "../hubs/hub-sections"

/** Label of the tab group the prep tabs sit under. */
export const GROUP_ROUND_PREP = "Round Prep"

/**
 * The prep tabs, in the order a team works through them before a round.
 */
export const PREP_SECTIONS: readonly HubSection<PrepSectionId>[] = [
  {
    id: "briefings",
    group: GROUP_ROUND_PREP,
    label: "Pre-Round Briefings",
    icon: ClipboardList,
    description: "One briefing per upcoming round: opponent scouting, judge tendencies, head-to-head record, and team prep notes.",
    guide: "training-tools",
    panels: [panel("Pre-Round Briefings")],
  },
  {
    id: "strategy",
    group: GROUP_ROUND_PREP,
    label: "Scout-to-Strategy",
    icon: Crosshair,
    description: "Turn the saved opponent and judge profiles into a ranked list of case options and a matchup risk level.",
    guide: "training-tools",
    panels: [panel("Scout-to-Strategy")],
  },
  {
    id: "opponents",
    group: GROUP_ROUND_PREP,
    label: "Opponent Team Profiles",
    icon: Users,
    description: "Records, Aff/Neg side tendencies, and the arguments and cases each scouted team runs most.",
    guide: "training-tools",
    panels: [panel("Opponent Team Profiles")],
  },
  {
    id: "judges",
    group: GROUP_ROUND_PREP,
    label: "Judge Profiles",
    icon: Gavel,
    description: "Side-vote bias, average speaker points, speed tolerance, and theory receptiveness for every saved judge.",
    guide: "training-tools",
    panels: [panel("Judge Profiles")],
  },
]

/** True when `id` is one of the {@link PREP_SECTIONS} tab ids. */
export function isPrepSectionId(id: string): id is PrepSectionId {
  return PREP_SECTIONS.some((entry) => entry.id === id)
}

/**
 * The panel one prep tab mounts. The Judge Profiles tab hands its
 * `?judge=<judgeId>` deep link to `JudgeProfilesPanel` as `linkedJudgeId`, and
 * its `?judgeRound=<roundId>` link as `linkedJudgeRoundId`
 * (`@debate-ai/speech-writer` doesn't read the URL itself); the other panels
 * read their own params.
 *
 * @param props.section - The prep tab to render.
 */
export function PrepSectionPanels({ section }: { section: PrepSectionId }) {
  const params = useSearchParams()
  return (
    <>
      {section === "briefings" ? <PreRoundBriefingsPanel /> : null}
      {section === "strategy" ? <StrategyPanel /> : null}
      {section === "opponents" ? <OpponentTeamProfilesPanel /> : null}
      {section === "judges" ? (
        <JudgeProfilesPanel
          linkedJudgeId={params?.get(JUDGE_PROFILE_LINK_PARAM)}
          linkedJudgeRoundId={params?.get(JUDGE_ROUND_LINK_PARAM)}
        />
      ) : null}
    </>
  )
}
