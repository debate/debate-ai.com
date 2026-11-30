"use client"

/**
 * @fileoverview The Research tabs of the Research Workspace (`/research`) —
 * every crowdsourcing panel `debate-research-evidence`, `debate-community`, and
 * `debate-team-collaboration` ship, one tab per stage of a squad's research
 * cycle.
 *
 * The workspace hub (`components/research/ResearchHub.tsx`) lists these tabs
 * in its tab strip beside the Round Prep tabs (`PrepPanels.tsx`), grouped by
 * the `group` each tab carries here. `/research/team`, plus the old
 * `/research/cards/*` routes Team Research replaced, redirect to the matching tab
 * (`research-section-ids.ts`).
 *
 * Each panel already reads (and writes) its own localStorage store, so this
 * is purely navigation data plus the shared state the research tabs need: the
 * contributor id and topic ({@link useResearchWorkspace}), the sample-data bar
 * and identity card that sit around the tab content, and the panels each tab
 * mounts ({@link ResearchSectionPanels}). The individual `/research/cards/*`
 * routes still mount the same panels one at a time.
 *
 * The {@link SampleDataBar} fills the evidence library, tracked arguments and
 * contributions stores with sample data built from real corpus cards (kept out
 * of the account sync); the panels are remounted after a load or clear so each
 * one re-reads its store.
 *
 * {@link TopicSprintPanel} renders the full `buildTopicSprint` composition and
 * reads real persisted state itself (`state/topicSprints.ts`'s
 * `readPersistedTopicSprintInputs`), so the hub only needs to give it a topic.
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
import { useStoreSnapshot } from "../../ui/panels/use-store-snapshot"
import { Input } from "../../ui/primitives/input"
import { LabeledField } from "../../ui/panels/panel-shell"
import { panel, type HubSection } from "../hubs/hub-sections"
import { SampleDataBar } from "../hubs/SampleDataBar"
import { HubPanelAnchor } from "../hubs/HubSectionNav"

/** localStorage key holding whoever is using this browser. */
const CONTRIBUTOR_KEY = "researchHubContributorId"

/** Tab group labels (the Round Prep tabs' group is in `PrepPanels.tsx`). */
const GROUP_RESEARCH = "Research"
const GROUP_TEAM = "Team Collaboration"
const GROUP_REWARDS = "Progress & Rewards"

/**
 * The research cycle, one tab per stage — see the Research collaboration guide.
 * Grouped by what the tab does: working the evidence, working it with the
 * squad, and tracking the squad's contributions.
 */
export const RESEARCH_SECTIONS: readonly HubSection<ResearchSectionId>[] = [
  {
    id: "coverage",
    group: GROUP_RESEARCH,
    label: "Coverage",
    icon: PieChart,
    description: "Start here: which arguments are well-covered, thin, or missing, so the squad knows where to work.",
    guide: "research-collaboration",
    panels: [panel("Topic Coverage Dashboard")],
  },
  {
    id: "library",
    group: GROUP_RESEARCH,
    label: "Library",
    icon: FolderTree,
    description: "Browse shared research by topic folder, case area, and tag-based collection, and the reference sources you starred in the docs.",
    guide: "research-collaboration",
    panels: [panel("Argument Library", "/research/cards/argument-library"), panel("Favorite References")],
  },
  {
    id: "evidence",
    group: GROUP_RESEARCH,
    label: "Evidence",
    icon: Library,
    description: "Search every shared cut card and reusable analytic block by keyword, citation, or argument.",
    guide: "research-collaboration",
    panels: [panel("Evidence Library", "/research/cards/library")],
  },
  {
    id: "review",
    group: GROUP_RESEARCH,
    label: "Review",
    icon: MessageSquareText,
    description: "Move submitted cards through peer review: comment, request changes, approve, publish.",
    guide: "research-collaboration",
    panels: [panel("Review Queue")],
  },
  {
    id: "scoring",
    group: GROUP_RESEARCH,
    label: "Scoring",
    icon: Gauge,
    description: "Score cards for relevance, clarity, uniqueness, evidence quality, and usability.",
    guide: "research-collaboration",
    panels: [panel("LLM Card Scoring", "/research/cards/scoring")],
  },
  {
    id: "sprint",
    group: GROUP_TEAM,
    label: "Sprint",
    icon: Presentation,
    description: "Work a topic together: the prep room, the sprint composition, live prep notes, and the brainstorm board.",
    guide: "research-collaboration",
    panels: [
      panel("Collaboration Prep Room"),
      panel("Topic Sprint"),
      panel("Team Collaboration Mode", "/research/cards/collaboration"),
      panel("Team Brainstorm Assist"),
    ],
  },
  {
    id: "routing",
    group: GROUP_TEAM,
    label: "Routing",
    icon: Inbox,
    description: "Research tasks routed to contributors by skill level, grouped by topic, with peer verification.",
    guide: "research-collaboration",
    panels: [panel("Task Inbox")],
  },
  {
    id: "quests",
    group: GROUP_TEAM,
    label: "Quests",
    icon: CheckSquare,
    description: "Daily team goals, quest streaks, and squad challenges that keep the sprint moving.",
    guide: "research-collaboration",
    panels: [
      panel("Daily Quests", "/research/cards/quests"),
      panel("Quest Streaks", "/research/cards/streaks"),
      panel("Group Challenges", "/research/cards/group-challenges"),
    ],
  },
  {
    id: "progress",
    group: GROUP_REWARDS,
    label: "Progress",
    icon: Award,
    description: "Each contributor's history, task completion rate, and unlock tier.",
    guide: "research-collaboration",
    panels: [panel("Progress", "/research/cards/progress")],
  },
  {
    id: "research-progress",
    group: GROUP_REWARDS,
    label: "Research Progress",
    icon: TrendingUp,
    description: "Each contributor's contribution history and per-topic task completion.",
    guide: "research-collaboration",
    panels: [panel("Research Progress", "/coaching/progress")],
  },
  {
    id: "rewards",
    group: GROUP_REWARDS,
    label: "Rewards",
    icon: Trophy,
    description: "Recognition for the work: the leaderboard, awards, the contributions feed, and revision rewards.",
    guide: "research-collaboration",
    panels: [
      panel("Contributor Awards", "/research/cards/awards"),
      panel("Contributions Feed"),
      panel("Daily Best Card", "/research/cards/best-card"),
      panel("Revision Incentives", "/research/cards/revisions"),
    ],
  },
  {
    id: "leaderboard",
    group: GROUP_REWARDS,
    label: "Leaderboard",
    icon: Trophy,
    description: "Rank contributors by helpfulness score, tier, badges, and quest streak.",
    guide: "research-collaboration",
    panels: [panel("Leaderboard", "/coaching/leaderboard")],
  },
  {
    id: "level",
    group: GROUP_REWARDS,
    label: "Debater Level",
    icon: Star,
    description: "Level up like a video game: earn XP for cutting cards, redoing rebuttals, and practice rounds.",
    guide: "research-collaboration",
    panels: [panel("Debater Level")],
  },
]

/** Anchor ids by panel label, for wrapping each mounted panel. */
const ANCHORS = Object.fromEntries(
  RESEARCH_SECTIONS.flatMap((section) => section.panels.map((item) => [item.label, item.anchor])),
) as Record<string, string>

/** True when `id` is one of the {@link RESEARCH_SECTIONS} tab ids. */
export function isResearchSectionId(id: string): id is ResearchSectionId {
  return RESEARCH_SECTIONS.some((entry) => entry.id === id)
}

/** What {@link useResearchWorkspace} hands the research tabs. */
export interface ResearchWorkspaceState {
  /** Whoever is using this browser; attributes submissions, tasks and quests. */
  contributorId: string
  hasSetContributorId: boolean
  updateContributorId: (value: string) => void
  /** Topic typed into the identity card, empty when none. */
  topic: string
  setTopic: (value: string) => void
  /** The topic the Sprint tab uses: the typed one, else the first tagged case area. */
  activeTopic: string
  /** `?sprintSession=` id from Settings → Manage, null when the URL names none. */
  linkedSprintSessionId: string | null
  /** Bumped after a sample-data load or clear, to remount the panels. */
  sampleVersion: number
  /** Call after the sample data changed. */
  handleSampleChange: () => void
}

/**
 * Shared state of the research tabs: the contributor id (saved in
 * localStorage, prefilled from the signed-in session), the Sprint topic and
 * the sample-data version.
 */
export function useResearchWorkspace(): ResearchWorkspaceState {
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

  return {
    contributorId,
    hasSetContributorId,
    updateContributorId,
    topic,
    setTopic,
    activeTopic,
    linkedSprintSessionId,
    sampleVersion,
    handleSampleChange: () => {
      setSampleVersion((v) => v + 1)
      refreshEntries()
    },
  }
}

/** The "Load sample data" bar above the tab strip, for the research tabs. */
export function ResearchSampleBar({ state }: { state: ResearchWorkspaceState }) {
  return <SampleDataBar workspace="research" onChange={state.handleSampleChange} />
}

/** The contributor id and topic card under the tab strip, for the research tabs. */
export function ResearchIdentityCard({ state }: { state: ResearchWorkspaceState }) {
  return (
    <section
      aria-label="Workspace identity"
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-card-foreground shadow-sm sm:flex-row sm:items-start"
    >
      <span
        aria-hidden="true"
        className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground sm:flex"
      >
        <UserRound className="h-5 w-5" />
      </span>
      <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
        <LabeledField
          label="Your contributor id"
          hint={
            state.hasSetContributorId
              ? "Every panel below attributes submissions, tasks, and quests to this id."
              : "Prefilled from your signed-in account, if any — edit it to use a different id."
          }
        >
          <Input value={state.contributorId} onChange={(e) => state.updateContributorId(e.target.value)} />
        </LabeledField>
        <LabeledField label="Topic" hint="Scopes the Sprint section's composition; defaults to the first tagged case area.">
          <Input value={state.topic} placeholder={state.activeTopic} onChange={(e) => state.setTopic(e.target.value)} />
        </LabeledField>
      </div>
    </section>
  )
}

/** Props for {@link ResearchSectionPanels}. */
export interface ResearchSectionPanelsProps {
  /** The research tab to render. */
  section: ResearchSectionId
  /** State from {@link useResearchWorkspace}. */
  state: ResearchWorkspaceState
  /** Saved topic sprint session (`?sprintSession=`) the Sprint tab opens on. */
  linkedSprintSessionId?: string | null
}

/**
 * The panels one research tab mounts, each wrapped in its anchor.
 *
 * @param props - See {@link ResearchSectionPanelsProps}.
 */
export function ResearchSectionPanels({ section, state, linkedSprintSessionId = null }: ResearchSectionPanelsProps) {
  const { activeTopic, contributorId } = state
  return (
    <>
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
              onShowTopic={state.setTopic}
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
        <HubPanelAnchor anchor={ANCHORS["Progress"]}>
          <ProgressUnlocksWithIdentity />
        </HubPanelAnchor>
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
    </>
  )
}
