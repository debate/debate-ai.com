"use client"

/**
 * @fileoverview Coaching — the coach's tools on one tabbed page at
 * `/coaching`.
 *
 * The Coach Workspace, AI Coach Mode, Coaching Programs, the Team Calendar,
 * Coach Materials, Prediction Markets and the Laptop-less Debating guide used
 * to be separate pages and sidebar entries (`/coaching`, `/coaching/ai-coach`,
 * `/coaching/programs`, `/coaching/calendar`, `/coaching/materials`,
 * `/practice/predictions`, `/coaching/laptopless`). They now sit side by side
 * as one tab each; the old addresses redirect here with `?section=` set to the
 * matching tab (Prediction Markets also keeps `/practice/predictions`).
 *
 * The Coach Workspace tab is {@link CoachHub}, which keeps its own stage
 * strip (Flow, Coaching, Prep, Scouting, Practice) under `?stage=`. Links
 * from before this page had tabs put the stage in `?section=`
 * (`/coaching?section=practice`); those open the Coach Workspace tab on that
 * stage, as do `?stage=` links that name no tab.
 *
 * A coach material deep link (`?material=<id>`) is read by both tabs that
 * mount Coach Materials: this page's Materials tab and the Coach Workspace's
 * Coaching stage. Without a `?section=` it opens the Materials tab.
 *
 * AI Coach Mode is also one of the round-tool cross-links ("Tools for this round"
 * (`FLOW_TOOL_LINKS` in `debate-round`), so its tab carries the same
 * **Other round tools** row as Argument Tree Outline and Practice Drills,
 * keyed by {@link coachingHref}`("ai-coach")` so the row leaves AI Coach Mode
 * itself out.
 *
 * Each panel still owns its store; this file is only navigation, built on
 * the same tab strip and `?section=` URL sync as the Research Workspace
 * (`components/hubs/HubSectionNav.tsx`).
 *
 * @module components/coach/CoachingWorkspace
 */

import { useSearchParams } from "next/navigation"
import { Bot, CalendarCheck, CalendarDays, Coins, FolderOpen, Presentation, Smartphone, Users } from "lucide-react"
import { CoachingSessionsPanel, RoundToolsCrossLinks } from "@debate-ai/practice-rounds"
import { PredictionMarketsPanel } from "@debate-ai/predictions/ui"
import { CoachingProgramsPanel, TeamCalendarPanel } from "@debate-ai/team-collaboration"
import { COACH_MATERIAL_LINK_PARAM, CoachMaterialsPanel } from "@debate-ai/speech-writer"
import { panel, type HubSection } from "../hubs/hub-sections"
import { HubSectionIntro, HubSectionNav, HubSectionPanel, useHubSection } from "../hubs/HubSectionNav"
import { CoachingProgramRosterAnalyticsWithDrills } from "../../routes/coaching-programs/CoachingProgramRosterAnalyticsWithDrills"
import { COACH_STAGE_PARAM, CoachHub, isCoachStageId } from "./CoachHub"
import { DebateInstitutePanel } from "./DebateInstitutePanel"
import MobileSetupPage from "../../routes/coaching/laptopless/page"

/** localStorage key remembering the last open tab. */
const SECTION_KEY = "coachingSection"

/** One tab per tool. Also the `?section=` values the old routes redirect to. */
export type CoachingSectionId =
  | "workspace"
  | "ai-coach"
  | "programs"
  | "calendar"
  | "materials"
  | "predictions"
  | "laptopless"
  | "institute"

/** Coaching's tabs, Coach Workspace first. */
export const COACHING_SECTIONS: readonly HubSection<CoachingSectionId>[] = [
  {
    id: "workspace",
    label: "Coach Workspace",
    icon: Presentation,
    description: "Every round and coaching panel, grouped by the stage of a round: flow, coaching, prep, scouting, and practice.",
    guide: "training-tools",
    panels: [panel("Coach Workspace")],
  },
  {
    id: "ai-coach",
    label: "AI Coach Mode",
    icon: Bot,
    description: "Extension, refutation, collapse, and weighing prompts generated from each round's flow.",
    guide: "training-tools",
    panels: [panel("AI Coach Mode")],
  },
  {
    id: "programs",
    label: "Coaching Programs",
    icon: CalendarCheck,
    description: "Group coaching spaces scoped to a squad roster, with roster analytics and drill reviews.",
    guide: "training-tools",
    panels: [panel("Coaching Programs")],
  },
  {
    id: "calendar",
    label: "Team Calendar",
    icon: CalendarDays,
    description: "Schedule research tasks, assignments, deadlines, and group-only virtual tournaments for each group you coach.",
    guide: "training-tools",
    panels: [panel("Team Calendar")],
  },
  {
    id: "materials",
    label: "Coach Materials",
    icon: FolderOpen,
    description: "Upload grounding materials for the team coach AI and preview which ones answer a question.",
    guide: "training-tools",
    panels: [panel("Coach Materials")],
  },
  {
    id: "predictions",
    label: "Prediction Markets",
    icon: Coins,
    description: "Bet play-money points on who wins a debate, who wins a tournament, and whose team rating goes up.",
    guide: "practice-tools",
    panels: [panel("Prediction Markets", "/practice/predictions")],
  },
  {
    id: "laptopless",
    label: "Laptop-less Debating",
    icon: Smartphone,
    description: "Round-day setup for debating off just a phone: the recommended gear and a step-by-step prep, flow, and speaking guide.",
    guide: "training-tools",
    panels: [panel("Laptop-less Debating")],
  },
  {
    id: "institute",
    label: "Debate Institute",
    icon: Users,
    description: "Run your own debate camp online: daily instruction videos, live video chats, squad assignments, research tasks, and custom tournaments — all on your schedule.",
    guide: "training-tools",
    panels: [panel("Debate Institute")],
  },
]

/**
 * The Coaching URL for one tab — where each old standalone route now points.
 *
 * @param section - The tab to open.
 */
export function coachingHref(section: CoachingSectionId): string {
  return section === "workspace" ? "/coaching" : `/coaching?section=${section}`
}

/**
 * The tab a URL without `?section=` should open, ahead of the remembered one.
 *
 * - A pre-tabs stage link (`/coaching?section=practice`) or a `?stage=` link
 *   (`/coaching?stage=coaching`) names a Coach Workspace stage, so it opens
 *   the Coach Workspace tab.
 * - A coach material deep link (`?material=<id>`, see
 *   `buildCoachMaterialOpenHref`) with neither opens Coach Materials, so the
 *   link lands on the material wherever the page was last left.
 * - Otherwise the route's own tab (`initialSection`), if any.
 *
 * A valid `?section=` tab still wins over all of these (`useHubSection`).
 *
 * @param params - The page's query string.
 * @param initialSection - The route's tab, when it has one.
 */
export function preferredCoachingSection(
  params: Pick<URLSearchParams, "get"> | null | undefined,
  initialSection?: CoachingSectionId,
): CoachingSectionId | undefined {
  if (isCoachStageId(params?.get("section")) || isCoachStageId(params?.get(COACH_STAGE_PARAM))) return "workspace"
  if (params?.get(COACH_MATERIAL_LINK_PARAM)?.trim()) return "materials"
  return initialSection
}

/** Props for {@link CoachingWorkspace}. */
export interface CoachingWorkspaceProps {
  /** Tab to open when the URL names none (the old route's tab, outside Next). */
  initialSection?: CoachingSectionId
}

/**
 * Tabbed page over the coaching tools.
 *
 * @param props - See {@link CoachingWorkspaceProps}.
 */
export function CoachingWorkspace({ initialSection }: CoachingWorkspaceProps) {
  const params = useSearchParams()
  // Stage links open the Coach Workspace tab and material links Coach
  // Materials; see `preferredCoachingSection`.
  const [section, setSection] = useHubSection(
    COACHING_SECTIONS,
    SECTION_KEY,
    preferredCoachingSection(params, initialSection),
  )
  const active = COACHING_SECTIONS.find((entry) => entry.id === section) ?? COACHING_SECTIONS[0]

  return (
    <div className="flex flex-col gap-4">
      <HubSectionNav
        sections={COACHING_SECTIONS}
        active={section}
        onChange={setSection}
        label="Coaching sections"
        showPanelCounts={false}
      />
      {section === "workspace" ? null : <HubSectionIntro section={active} />}
      <HubSectionPanel id={section}>
        {section === "workspace" ? <CoachHub /> : null}
        {section === "ai-coach" ? (
          <>
            <RoundToolsCrossLinks currentHref={coachingHref("ai-coach")} />
            <CoachingSessionsPanel />
          </>
        ) : null}
        {section === "programs" ? (
          <>
            <CoachingProgramsPanel />
            <div className="border-t border-border pt-6">
              <CoachingProgramRosterAnalyticsWithDrills />
            </div>
          </>
        ) : null}
        {section === "calendar" ? <TeamCalendarPanel /> : null}
        {section === "materials" ? (
          <CoachMaterialsPanel linkedMaterialId={params?.get(COACH_MATERIAL_LINK_PARAM)} />
        ) : null}
        {section === "predictions" ? <PredictionMarketsPanel /> : null}
        {section === "laptopless" ? <MobileSetupPage embedded /> : null}
        {section === "institute" ? <DebateInstitutePanel /> : null}
      </HubSectionPanel>
    </div>
  )
}

export default CoachingWorkspace
