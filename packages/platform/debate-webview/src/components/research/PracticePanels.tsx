"use client"

/**
 * @fileoverview The Practice tab of Teamwork (`/research`) — the practice
 * panels that used to sit on the Coach Workspace's Practice stage.
 *
 * Section metadata lives in {@link ./practice-sections.ts}; this file mounts
 * the panels the tab shows ({@link PracticeSectionPanels}).
 *
 * @module components/research/PracticePanels
 */

import { useEffect, useRef } from "react"
import {
  AiVersusRoundPanel,
  JudgeDecisionPanel,
  PracticePartnersPanel,
  PracticeRoundSimulatorPanel,
  WordCountRoundsPanel,
} from "@debate-ai/practice-rounds"
import { NewsStreamPanel } from "@debate-ai/community"
import { GroupLessonsPanel } from "@debate-ai/team-collaboration"
import { coachingSessionNews } from "@debate-ai/practice-rounds/src/state/coachingSessions"
import { HubPanelAnchor } from "../hubs/HubSectionNav"
import { PRACTICE_SECTIONS } from "./practice-sections"
import type { PracticeSectionId } from "./practice-section-ids"

export { PRACTICE_SECTIONS, GROUP_PRACTICE, isPracticeSectionId } from "./practice-sections"
export { practiceHref, type PracticeSectionId } from "./practice-section-ids"

/** Anchor ids by panel label, so hashes such as `#panel-practice-vs-ai` still land. */
const ANCHORS = Object.fromEntries(
  PRACTICE_SECTIONS.flatMap((section) => section.panels.map((item) => [item.label, item.anchor])),
) as Record<string, string>

/**
 * The panels the Practice tab mounts.
 *
 * @param props.section - The practice tab to render.
 */
export function PracticeSectionPanels({ section }: { section: PracticeSectionId }) {
  const rootRef = useRef<HTMLDivElement>(null)
  // Native fragment scroll runs before these panels mount. The panels above
  // the hash target also keep growing after the first paint, so a single
  // scrollIntoView lands short. Re-scroll while this column's height settles,
  // and stop if the reader scrolls themselves.
  useEffect(() => {
    if (section !== "practice") return
    const root = rootRef.current
    if (!root) return
    let userMoved = false
    const markUser = () => {
      userMoved = true
    }
    const scroller = document.querySelector("[data-app-scroller]")
    scroller?.addEventListener("wheel", markUser, { passive: true })
    scroller?.addEventListener("touchstart", markUser, { passive: true })
    scroller?.addEventListener("pointerdown", markUser)
    const scrollToHash = () => {
      if (userMoved) return
      const id = window.location.hash.replace(/^#/, "")
      if (!id) return
      document.getElementById(id)?.scrollIntoView({ block: "start" })
    }
    scrollToHash()
    const observer = new ResizeObserver(() => scrollToHash())
    observer.observe(root)
    const settle = window.setTimeout(() => observer.disconnect(), 2500)
    return () => {
      observer.disconnect()
      window.clearTimeout(settle)
      scroller?.removeEventListener("wheel", markUser)
      scroller?.removeEventListener("touchstart", markUser)
      scroller?.removeEventListener("pointerdown", markUser)
    }
  }, [section])
  if (section !== "practice") return null
  return (
    <div ref={rootRef} className="flex flex-col gap-4">
      <HubPanelAnchor anchor={ANCHORS["Group Lessons"]}>
        <GroupLessonsPanel />
      </HubPanelAnchor>
      <HubPanelAnchor anchor={ANCHORS["Practice Partners"]}>
        <PracticePartnersPanel />
      </HubPanelAnchor>
      <HubPanelAnchor anchor={ANCHORS["Practice Round Simulator"]}>
        <PracticeRoundSimulatorPanel />
      </HubPanelAnchor>
      <HubPanelAnchor anchor={ANCHORS["Practice vs AI"]}>
        <AiVersusRoundPanel />
      </HubPanelAnchor>
      <HubPanelAnchor anchor={ANCHORS["Word-Count Speeches"]}>
        <WordCountRoundsPanel />
      </HubPanelAnchor>
      <HubPanelAnchor anchor={ANCHORS["AI Judge Decision"]}>
        <JudgeDecisionPanel />
      </HubPanelAnchor>
      <HubPanelAnchor anchor={ANCHORS["Forums"]}>
        <NewsStreamPanel extraItems={coachingSessionNews()} />
      </HubPanelAnchor>
    </div>
  )
}
