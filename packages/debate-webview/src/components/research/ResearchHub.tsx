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

import { useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import {
  Award,
  CheckSquare,
  FolderTree,
  Gauge,
  Inbox,
  Library,
  MessageSquareText,
  PieChart,
  Presentation,
  Star,
  Trophy,
  TrendingUp,
  UserRound,
} from "lucide-react"
import {
  ArgumentLibraryPanel,
  CardScoringPanel,
  EvidenceLibraryPanel,
  RevisionIncentivesPanel,
  TopicCoverageDashboardPanel,
  deriveContributorIdFromSessionIdentity,
} from "@debate-ai/research-evidence"
import { ContributorAwardsPanel, DebaterLevelPanel, QuestStreaksPanel } from "@debate-ai/community"
import { SPRINT_SESSION_LINK_PARAM, TopicSprintPanel } from "@debate-ai/team-collaboration"
import { useSession } from "../../lib/hooks/useSession"
import { FavoriteReferencesPanel } from "./FavoriteReferencesPanel"
import { TaskInboxWithIdentity } from "./identity/TaskInboxWithIdentity"
import { ContributionLeaderboardWithIdentity } from "./identity/ContributionLeaderboardWithIdentity"
import { ContributionsFeedWithIdentity } from "./identity/ContributionsFeedWithIdentity"
import { ProgressUnlocksWithIdentity } from "./identity/ProgressUnlocksWithIdentity"
import { ResearchProgressWithIdentity } from "./identity/ResearchProgressWithIdentity"
import { DailyQuestsWithIdentity } from "./identity/DailyQuestsWithIdentity"
import { ReviewQueueWithIdentity } from "./identity/ReviewQueueWithIdentity"
import { SprintNotesWithIdentity } from "./identity/SprintNotesWithIdentity"
import { BrainstormBoardWithIdentity } from "./identity/BrainstormBoardWithIdentity"
import { GroupChallengesWithIdentity } from "./identity/GroupChallengesWithIdentity"
import { PrepRoomWithIdentity } from "./identity/PrepRoomWithIdentity"
import { DailyBestCardWithIdentity } from "./identity/DailyBestCardWithIdentity"
import type { TrackedArgument } from "@debate-ai/research-evidence/src/lib/topic-coverage"
import type { EvidenceLibraryEntry } from "@debate-ai/research-evidence/src/lib/shared-evidence-library"
import { listEvidenceLibraryEntries } from "@debate-ai/research-evidence/src/state/evidenceLibraryEntries"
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
  const [section, setSection] = useHubSection(RESEARCH_SECTIONS, SECTION_KEY, initialSection)
  const [contributorId, setContributorId] = useState("me")
  const [hasSetContributorId, setHasSetContributorId] = useState(false)
  const [topic, setTopic] = useState("")
  const [sampleVersion, setSampleVersion] = useState(0)
  const { user } = useSession()
  // `?sprintSession=<id>` (Settings → More saved work → Topic sprints → Manage)
  // lands the Topic Sprint panel on that scheduled session, switching the topic.
  const linkedSprintSessionId = useSearchParams()?.get(SPRINT_SESSION_LINK_PARAM) ?? null

  useEffect(() => {
    const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(CONTRIBUTOR_KEY)
    if (saved) {
      setContributorId(saved)
      setHasSetContributorId(true)
    }
  }, [])

  // Prefills from the real signed-in session (see TaskInboxWithIdentity.tsx
  // for the pattern this mirrors) — never overwrites a saved/typed value.
  useEffect(() => {
    if (hasSetContributorId) return
    const signedInContributorId = deriveContributorIdFromSessionIdentity(user)
    if (signedInContributorId) setContributorId(signedInContributorId)
  }, [user, hasSetContributorId])

  const updateContributorId = (value: string) => {
    setContributorId(value)
    setHasSetContributorId(true)
    if (typeof localStorage !== "undefined") localStorage.setItem(CONTRIBUTOR_KEY, value)
  }

  const { data: entries, refresh: refreshEntries } = useStoreSnapshot<EvidenceLibraryEntry[]>(listEvidenceLibraryEntries, [])

  // Only used to guess a sensible default topic below — the evidence
  // library's own argBlock/caseArea tagging, not a card corpus for scoring.
  const trackedArguments = useMemo<TrackedArgument[]>(() => {
    const seen = new Map<string, TrackedArgument>()
    for (const entry of entries) {
      if (!seen.has(entry.argBlock)) {
        seen.set(entry.argBlock, { argBlock: entry.argBlock, category: entry.caseArea })
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.argBlock.localeCompare(b.argBlock))
  }, [entries])

  const activeTopic = topic.trim() || trackedArguments[0]?.category || "Untagged"
  const active = RESEARCH_SECTIONS.find((entry) => entry.id === section) ?? RESEARCH_SECTIONS[0]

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

      <HubSectionPanel key={sampleVersion} id={section}>
        {section === "coverage" ? (
          <HubPanelAnchor anchor={ANCHORS["Topic Coverage Dashboard"]}>
            <TopicCoverageDashboardPanel />
          </HubPanelAnchor>
        ) : null}

        {section === "library" ? (
          <>
            <HubPanelAnchor anchor={ANCHORS["Argument Library"]}>
              <ArgumentLibraryPanel />
            </HubPanelAnchor>
            <HubPanelAnchor anchor={ANCHORS["Favorite References"]}>
              <FavoriteReferencesPanel />
            </HubPanelAnchor>
          </>
        ) : null}

        {section === "evidence" ? (
          <HubPanelAnchor anchor={ANCHORS["Evidence Library"]}>
            <EvidenceLibraryPanel />
          </HubPanelAnchor>
        ) : null}

        {section === "sprint" ? (
          <>
            <HubPanelAnchor anchor={ANCHORS["Collaboration Prep Room"]}>
              <PrepRoomWithIdentity />
            </HubPanelAnchor>
            <HubPanelAnchor anchor={ANCHORS["Topic Sprint"]}>
              <TopicSprintPanel
                topic={activeTopic}
                authorId={contributorId}
                linkedSessionId={linkedSprintSessionId}
                onShowTopic={setTopic}
              />
            </HubPanelAnchor>
            <HubPanelAnchor anchor={ANCHORS["Team Collaboration Mode"]}>
              <SprintNotesWithIdentity />
            </HubPanelAnchor>
            <HubPanelAnchor anchor={ANCHORS["Team Brainstorm Assist"]}>
              <BrainstormBoardWithIdentity />
            </HubPanelAnchor>
          </>
        ) : null}

        {section === "routing" ? (
          <HubPanelAnchor anchor={ANCHORS["Task Inbox"]}>
            <TaskInboxWithIdentity />
          </HubPanelAnchor>
        ) : null}

        {section === "progress" ? (
          <>
            <HubPanelAnchor anchor={ANCHORS["Progress"]}>
              <ProgressUnlocksWithIdentity />
            </HubPanelAnchor>
          </>
        ) : null}

        {section === "research-progress" ? (
          <HubPanelAnchor anchor={ANCHORS["Research Progress"]}>
            <ResearchProgressWithIdentity />
          </HubPanelAnchor>
        ) : null}

        {section === "quests" ? (
          <>
            <HubPanelAnchor anchor={ANCHORS["Daily Quests"]}>
              <DailyQuestsWithIdentity />
            </HubPanelAnchor>
            <HubPanelAnchor anchor={ANCHORS["Quest Streaks"]}>
              <QuestStreaksPanel />
            </HubPanelAnchor>
            <HubPanelAnchor anchor={ANCHORS["Group Challenges"]}>
              <GroupChallengesWithIdentity />
            </HubPanelAnchor>
          </>
        ) : null}

        {section === "rewards" ? (
          <>
            <HubPanelAnchor anchor={ANCHORS["Contributor Awards"]}>
              <ContributorAwardsPanel />
            </HubPanelAnchor>
            <HubPanelAnchor anchor={ANCHORS["Contributions Feed"]}>
              <ContributionsFeedWithIdentity />
            </HubPanelAnchor>
            <HubPanelAnchor anchor={ANCHORS["Daily Best Card"]}>
              <DailyBestCardWithIdentity />
            </HubPanelAnchor>
            <HubPanelAnchor anchor={ANCHORS["Revision Incentives"]}>
              <RevisionIncentivesPanel />
            </HubPanelAnchor>
          </>
        ) : null}

        {section === "leaderboard" ? (
          <HubPanelAnchor anchor={ANCHORS["Leaderboard"]}>
            <ContributionLeaderboardWithIdentity />
          </HubPanelAnchor>
        ) : null}

        {section === "review" ? (
          <HubPanelAnchor anchor={ANCHORS["Review Queue"]}>
            <ReviewQueueWithIdentity />
          </HubPanelAnchor>
        ) : null}

        {section === "scoring" ? (
          <HubPanelAnchor anchor={ANCHORS["LLM Card Scoring"]}>
            <CardScoringPanel />
          </HubPanelAnchor>
        ) : null}

        {section === "level" ? (
          <HubPanelAnchor anchor={ANCHORS["Debater Level"]}>
            <DebaterLevelPanel />
          </HubPanelAnchor>
        ) : null}
      </HubSectionPanel>
    </div>
  )
}
