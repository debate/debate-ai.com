"use client"

/**
 * @fileoverview The Round Prep tabs of the Research Workspace (`/research`) —
 * the pre-round tools that used to be the Prep Workspace at `/practice/prep`.
 *
 * Pre-Round Briefings, Scout-to-Strategy, Opponent Team Profiles, Judge
 * Profiles, Prep Notes and Debater Stats were five standalone pages and then
 * one tabbed Prep Workspace. They read each other's data — a briefing and the
 * strategy ranking both pull from the opponent and judge profiles — so they
 * stay side by side as one tab each, now under the "Round Prep" group of the
 * Research Workspace's tab strip. `/practice/prep` and the five old
 * `/practice/*` routes redirect to the matching `/research?section=` tab
 * (`prep-section-ids.ts`).
 *
 * Each panel still owns its store; this file is navigation data plus the
 * panels each tab mounts ({@link PrepSectionPanels}).
 *
 * @module components/research/PrepPanels
 */

import { BarChart3, ClipboardList, Crosshair, Gavel, NotebookPen, Users } from "lucide-react"
import { DebaterStatsPanel, OpponentTeamProfilesPanel, PreRoundBriefingsPanel, StrategyPanel } from "@debate-ai/round"
import { JudgeProfilesPanel } from "@debate-ai/speech-writer"
import { PrepNotesWithIdentity } from "./identity/PrepNotesWithIdentity"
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
  {
    id: "notes",
    group: GROUP_ROUND_PREP,
    label: "Prep Notes",
    icon: NotebookPen,
    description: "Live prep notes across every flow, needs-follow-up first, with handoff to a teammate.",
    guide: "training-tools",
    panels: [panel("Prep Notes")],
  },
  {
    id: "stats",
    group: GROUP_ROUND_PREP,
    label: "Debater Stats",
    icon: BarChart3,
    description: "Win rate, Aff/Neg split, division and argument breakdowns and recent form from the rounds you've logged.",
    guide: "training-tools",
    panels: [panel("Debater Stats")],
  },
]

/** True when `id` is one of the {@link PREP_SECTIONS} tab ids. */
export function isPrepSectionId(id: string): id is PrepSectionId {
  return PREP_SECTIONS.some((entry) => entry.id === id)
}

/**
 * The panel one prep tab mounts.
 *
 * @param props.section - The prep tab to render.
 */
export function PrepSectionPanels({ section }: { section: PrepSectionId }) {
  return (
    <>
      {section === "briefings" ? <PreRoundBriefingsPanel /> : null}
      {section === "strategy" ? <StrategyPanel /> : null}
      {section === "opponents" ? <OpponentTeamProfilesPanel /> : null}
      {section === "judges" ? <JudgeProfilesPanel /> : null}
      {section === "notes" ? <PrepNotesWithIdentity /> : null}
      {section === "stats" ? <DebaterStatsPanel /> : null}
    </>
  )
}
