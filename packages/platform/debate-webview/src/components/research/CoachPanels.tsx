"use client"

/**
 * @fileoverview The Coaching tabs of Teamwork (`/research`) — the coach
 * tools that used to be the Coaching page at `/coaching`.
 *
 * Section metadata lives in {@link ./coaching-sections.ts}; this file mounts
 * the panels each tab shows ({@link CoachingSectionPanels}).
 *
 * @module components/research/CoachPanels
 */

import { useSearchParams } from "next/navigation"
import { CoachingSessionsPanel, RoundToolsCrossLinks } from "@debate-ai/practice-rounds"
import { PredictionMarketsPanel } from "@debate-ai/predictions/ui"
import { CoachingProgramsPanel, TeamCalendarPanel } from "@debate-ai/team-collaboration"
import { COACH_MATERIAL_LINK_PARAM, CoachMaterialsPanel } from "@debate-ai/speech-writer"
import { CoachingProgramRosterAnalyticsWithDrills } from "../../routes/coaching-programs/CoachingProgramRosterAnalyticsWithDrills"
import { CoachHub } from "../coach/CoachHub"
import { DebateInstitutePanel } from "../coach/DebateInstitutePanel"
import MobileSetupPage from "../../routes/coaching/laptopless/page"
import { StickerShopPanel } from "./StickerShopPanel"
import { coachingHref, type CoachingSectionId } from "./coaching-section-ids"
import { preferredCoachingSection } from "./coaching-preferred-section"
import {
  COACHING_SECTIONS,
  GROUP_COACHING,
  isCoachingSectionId,
} from "./coaching-sections"

export {
  COACHING_SECTIONS,
  GROUP_COACHING,
  coachingHref,
  isCoachingSectionId,
  preferredCoachingSection,
}
export type { CoachingSectionId }

/**
 * The panel one coaching tab mounts.
 *
 * @param props.section - The coaching tab to render.
 */
export function CoachingSectionPanels({ section }: { section: CoachingSectionId }) {
  const params = useSearchParams()
  return (
    <>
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
      {section === "stickers" ? <StickerShopPanel /> : null}
    </>
  )
}
