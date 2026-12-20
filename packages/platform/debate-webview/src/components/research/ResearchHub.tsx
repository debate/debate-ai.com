"use client"

/**
 * @fileoverview Teamwork — one sectioned app surface over every crowdsourcing
 * panel, every pre-round prep panel, every coaching panel, and the practice
 * panels, at `/research`.
 *
 * Section navigation lives in the left chrome like the Videos library tree
 * (`TeamworkSidebarNav` in `AppSidebarShell`), not an in-page tab strip:
 *
 * - **Team & Research** — squad research work (`ResearchPanels.tsx`): Sprint,
 *   Routing, Quests, Research Coverage, Review, Scoring, References (the
 *   Favorite References starred from the docs; a personal list, so it skips
 *   the sample-data bar and contributor identity card).
 * - **Round Prep** — getting ready for a round (`PrepPanels.tsx`): Pre-Round
 *   Briefings, Scout-to-Strategy, Opponent Team Profiles and Judge Profiles.
 *   These were the Prep Workspace (`/practice/prep`); it and its old
 *   standalone routes redirect to the matching section.
 * - **Coaching** — coach tools that used to be the Coaching page
 *   (`/coaching`): Coach Workspace, AI Coach Mode, Coaching Programs, Team
 *   Calendar, Coach Materials, Prediction Markets, Laptop-less Debating,
 *   Debate Institute.
 * - **Practice** — practice rounds that used to be the Coach Workspace's
 *   Practice stage: partners, simulator, AI rounds, word-count speeches, AI
 *   judge decision, and Forums.
 * - **Progress & Rewards** — Progress, Research Progress, Rewards,
 *   Leaderboard, Debater Level.
 *
 * Below `md` the shell column is gone (drawer only), so this page also mounts
 * `TeamworkSidebarNav` in a `md:hidden` block — same idea as the Videos
 * pages' in-content mobile quick links.
 *
 * A section that is itself a `/tools` catalog entry (Debater Level, AI Coach
 * Mode, Laptop-less Debating, Coaching Programs, Team Calendar, Coach
 * Materials) is recorded under the command palette's Recent when opened —
 * from the sidebar, a link, or the URL (`research-section-tool.ts`). Stars and
 * section intro chrome stay out of the page: the sidebar already names each
 * section, and the palette is where those catalog tools are favorited.
 *
 * Each panel already reads (and writes) its own localStorage store, so this is
 * content chrome: the sample-data bar and identity card that wrap the research
 * sections, plus `?section=` URL sync (`components/hubs/HubSectionNav.tsx`).
 *
 * Team Research (`/research/team`), the old `/research/cards/*` routes, and
 * `/coaching` also redirect to a section here.
 */

import { useEffect } from "react"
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
import { CoachingSectionPanels } from "./CoachPanels"
import { COACHING_SECTIONS, isCoachingSectionId } from "./coaching-sections"
import { preferredCoachingSection } from "./coaching-preferred-section"
import { PracticeSectionPanels } from "./PracticePanels"
import { PRACTICE_SECTIONS, isPracticeSectionId } from "./practice-sections"
import { isLegacyPracticeStageLink, preferredPracticeSection } from "./practice-preferred-section"
import type { ResearchSectionId } from "./research-section-ids"
import type { PrepSectionId } from "./prep-section-ids"
import type { CoachingSectionId } from "./coaching-section-ids"
import type { PracticeSectionId } from "./practice-section-ids"
import type { HubSection } from "../hubs/hub-sections"
import { HubSectionPanel, useHubSection } from "../hubs/HubSectionNav"
import { TeamworkSidebarNav } from "../layout/app-sidebar/TeamworkSidebarNav"
import { researchSectionTool } from "./research-section-tool"
import { useRecordToolVisit } from "../../lib/hooks/useRecentTools"

/** localStorage key remembering the last open section. */
const SECTION_KEY = "researchHubSection"

/** Former Coaching page key — migrated once into {@link SECTION_KEY}. */
const LEGACY_COACHING_SECTION_KEY = "coachingSection"

/** Ids of tabs that no longer exist; old links and remembered tabs naming one open the default tab. */
const REMOVED_SECTION_IDS: readonly string[] = ["library", "evidence"]

/** Every tab of the workspace: its `?section=` URL value. */
export type ResearchWorkspaceSectionId = ResearchSectionId | PrepSectionId | CoachingSectionId | PracticeSectionId

/**
 * The workspace's sections, in sidebar order. Round Prep sits right after the
 * Team & Research rows it draws on; Coaching follows Round Prep; Practice
 * follows Coaching; rewards close.
 */
export const RESEARCH_WORKSPACE_SECTIONS: readonly HubSection<ResearchWorkspaceSectionId>[] = [
  ...RESEARCH_SECTIONS.filter((section) => section.group === RESEARCH_SECTIONS[0].group),
  ...PREP_SECTIONS,
  ...COACHING_SECTIONS,
  ...PRACTICE_SECTIONS,
  ...RESEARCH_SECTIONS.filter((section) => section.group !== RESEARCH_SECTIONS[0].group),
]

/** Props for {@link ResearchHub}. */
export interface ResearchHubProps {
  /** Section to open when the URL names none (an old route's section, outside Next). */
  initialSection?: ResearchWorkspaceSectionId
}

/**
 * Sectioned hub over the research, round-prep, and coaching panels.
 *
 * @param props - See {@link ResearchHubProps}.
 * @returns The research hub element.
 */
export function ResearchHub({ initialSection }: ResearchHubProps = {}) {
  const searchParams = useSearchParams()
  const urlSection = searchParams?.get("section") ?? null
  const practicePreferred = preferredPracticeSection(searchParams)
  const coachingPreferred = preferredCoachingSection(
    searchParams,
    initialSection && isCoachingSectionId(initialSection) ? initialSection : undefined,
  )
  const preferred = practicePreferred ?? coachingPreferred ?? initialSection

  const [section, setSection] = useHubSection(RESEARCH_WORKSPACE_SECTIONS, SECTION_KEY, preferred)
  const research = useResearchWorkspace()

  // A removed tab id in the URL or in storage opens the default tab, and the
  // stale value is overwritten so it stops resurfacing. Also fold the former
  // Coaching page's remembered tab into this hub once.
  useEffect(() => {
    let remembered: string | null = null
    let legacyCoaching: string | null = null
    try {
      remembered = localStorage.getItem(SECTION_KEY)
      legacyCoaching = localStorage.getItem(LEGACY_COACHING_SECTION_KEY)
      if (!remembered && legacyCoaching && isCoachingSectionId(legacyCoaching)) {
        localStorage.setItem(SECTION_KEY, legacyCoaching)
        remembered = legacyCoaching
        if (!urlSection && !preferred) setSection(legacyCoaching)
      }
      if (legacyCoaching != null) localStorage.removeItem(LEGACY_COACHING_SECTION_KEY)
    } catch {
      // Blocked storage: only the URL can name a removed tab.
    }
    const stale =
      (urlSection !== null && REMOVED_SECTION_IDS.includes(urlSection)) ||
      (remembered !== null && REMOVED_SECTION_IDS.includes(remembered))
    if (stale) setSection(RESEARCH_WORKSPACE_SECTIONS[0].id)
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Old Coach Workspace Practice-stage links (`?section=workspace&stage=practice`)
  // still name the hub tab. Rewrite them onto the Practice tab so the sidebar
  // highlight and remembered section match the panels that now live there.
  useEffect(() => {
    if (!isLegacyPracticeStageLink(searchParams)) return
    const params = new URLSearchParams(searchParams?.toString() ?? "")
    params.set("section", "practice")
    params.delete("stage")
    const query = params.toString()
    const next = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`
    window.history.replaceState({}, "", next)
    setSection("practice")
  }, [searchParams, setSection])
  // `?sprintSession=<id>` (Settings → More saved work → Topic sprints → Manage)
  // lands the Topic Sprint panel on that scheduled session, switching the topic.
  const linkedSprintSessionId = searchParams?.get(SPRINT_SESSION_LINK_PARAM) ?? null

  const legacyPractice = isLegacyPracticeStageLink(searchParams)
  const activeId = legacyPractice ? "practice" : section
  const active = RESEARCH_WORKSPACE_SECTIONS.find((entry) => entry.id === activeId) ?? RESEARCH_WORKSPACE_SECTIONS[0]
  const researchSection = isResearchSectionId(active.id) ? active.id : null
  const prepSection = isPrepSectionId(active.id) ? active.id : null
  const coachingSection = isCoachingSectionId(active.id) ? active.id : null
  const practiceSection = isPracticeSectionId(active.id) ? active.id : null
  // Catalog sections (`/research?section=programs`, …) still record under Recent
  // when they become the open section. No intro card / star here — that
  // duplicated the sidebar labels and the command-palette favorites.
  const sectionTool = researchSectionTool(active.id)
  useRecordToolVisit(sectionTool?.href)

  return (
    <div className="flex flex-col gap-4">
      {/* Desktop nav is `TeamworkSidebarNav` in `AppSidebarShell`; below md that
          column is not drawn, so mirror Videos and keep the section list here. */}
      <div className="md:hidden">
        <TeamworkSidebarNav />
      </div>
      {researchSection && researchSection !== "references" ? <ResearchSampleBar state={research} /> : null}
      {researchSection && researchSection !== "references" ? <ResearchIdentityCard state={research} /> : null}

      <HubSectionPanel key={researchSection ? research.sampleVersion : active.id} id={active.id}>
        {researchSection ? (
          <ResearchSectionPanels section={researchSection} state={research} linkedSprintSessionId={linkedSprintSessionId} />
        ) : null}
        {prepSection ? <PrepSectionPanels section={prepSection} /> : null}
        {coachingSection ? <CoachingSectionPanels section={coachingSection} /> : null}
        {practiceSection ? <PracticeSectionPanels section={practiceSection} /> : null}
      </HubSectionPanel>
    </div>
  )
}
