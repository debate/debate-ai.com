import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vite-plus/test"

const session = vi.hoisted(() => ({ user: null as { id?: string } | null }))

vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => ({ user: session.user }) }))

vi.mock("@debate-ai/research-evidence", () => {
  const panel = (name: string) => (props: Record<string, unknown>) => (
    <div data-panel={name} data-id={String(props.signedInContributorId)} data-contributor={String(props.contributorId)} />
  )
  return {
    deriveContributorIdFromSessionIdentity: (user: { id?: string } | null) => user?.id ?? "",
    ContributionsFeedPanel: panel("ContributionsFeedPanel"),
    ReviewQueuePanel: panel("ReviewQueuePanel"),
  }
})

vi.mock("@debate-ai/community", () => {
  const panel = (name: string) => (props: Record<string, unknown>) => (
    <div data-panel={name} data-id={String(props.signedInContributorId)} data-contributor={String(props.contributorId)} />
  )
  return {
    ContributionLeaderboardPanel: panel("ContributionLeaderboardPanel"),
    ContributorProfilePanel: panel("ContributorProfilePanel"),
    DailyQuestsPanel: panel("DailyQuestsPanel"),
    ProgressUnlocksPanel: panel("ProgressUnlocksPanel"),
    QuestStreaksPanel: panel("QuestStreaksPanel"),
  }
})

vi.mock("@debate-ai/team-collaboration", () => {
  const panel = (name: string) => (props: Record<string, unknown>) => (
    <div
      data-panel={name}
      data-id={String(props.signedInContributorId)}
      data-contributor={String(props.contributorId)}
      data-round-href={typeof props.roundNoteHref === "function" ? props.roundNoteHref("Quarters / Aff") : undefined}
    />
  )
  return {
    BrainstormBoardPanel: panel("BrainstormBoardPanel"),
    GroupChallengesPanel: panel("GroupChallengesPanel"),
    PrepNotesPanel: panel("PrepNotesPanel"),
    PrepRoomPanel: panel("PrepRoomPanel"),
    ResearchProgressPanel: panel("ResearchProgressPanel"),
    SprintNotesPanel: panel("SprintNotesPanel"),
    TaskInboxPanel: panel("TaskInboxPanel"),
  }
})

import { BrainstormBoardWithIdentity } from "../../../src/components/research/identity/BrainstormBoardWithIdentity"
import { ContributionLeaderboardWithIdentity } from "../../../src/components/research/identity/ContributionLeaderboardWithIdentity"
import { ContributionsFeedWithIdentity } from "../../../src/components/research/identity/ContributionsFeedWithIdentity"
import { ContributorProfileWithIdentity } from "../../../src/components/research/identity/ContributorProfileWithIdentity"
import { DailyQuestsWithIdentity } from "../../../src/components/research/identity/DailyQuestsWithIdentity"
import { GroupChallengesWithIdentity } from "../../../src/components/research/identity/GroupChallengesWithIdentity"
import { PrepNotesWithIdentity } from "../../../src/components/research/identity/PrepNotesWithIdentity"
import { PrepRoomWithIdentity } from "../../../src/components/research/identity/PrepRoomWithIdentity"
import { ProgressUnlocksWithIdentity } from "../../../src/components/research/identity/ProgressUnlocksWithIdentity"
import { QuestStreaksWithIdentity } from "../../../src/components/research/identity/QuestStreaksWithIdentity"
import { ResearchProgressWithIdentity } from "../../../src/components/research/identity/ResearchProgressWithIdentity"
import { ReviewQueueWithIdentity } from "../../../src/components/research/identity/ReviewQueueWithIdentity"
import { SprintNotesWithIdentity } from "../../../src/components/research/identity/SprintNotesWithIdentity"
import { TaskInboxWithIdentity } from "../../../src/components/research/identity/TaskInboxWithIdentity"

const wrappers: Array<[string, () => React.ReactElement, string]> = [
  ["BrainstormBoardPanel", () => <BrainstormBoardWithIdentity />, "BrainstormBoardPanel"],
  ["ContributionLeaderboardPanel", () => <ContributionLeaderboardWithIdentity />, "ContributionLeaderboardPanel"],
  ["ContributionsFeedPanel", () => <ContributionsFeedWithIdentity />, "ContributionsFeedPanel"],
  ["DailyQuestsPanel", () => <DailyQuestsWithIdentity />, "DailyQuestsPanel"],
  ["GroupChallengesPanel", () => <GroupChallengesWithIdentity />, "GroupChallengesPanel"],
  ["PrepNotesPanel", () => <PrepNotesWithIdentity />, "PrepNotesPanel"],
  ["PrepRoomPanel", () => <PrepRoomWithIdentity />, "PrepRoomPanel"],
  ["ProgressUnlocksPanel", () => <ProgressUnlocksWithIdentity />, "ProgressUnlocksPanel"],
  ["QuestStreaksPanel", () => <QuestStreaksWithIdentity />, "QuestStreaksPanel"],
  ["ResearchProgressPanel", () => <ResearchProgressWithIdentity />, "ResearchProgressPanel"],
  ["ReviewQueuePanel", () => <ReviewQueueWithIdentity />, "ReviewQueuePanel"],
  ["SprintNotesPanel", () => <SprintNotesWithIdentity />, "SprintNotesPanel"],
  ["TaskInboxPanel", () => <TaskInboxWithIdentity />, "TaskInboxPanel"],
  ["ContributorProfilePanel", () => <ContributorProfileWithIdentity contributorId="c-9" />, "ContributorProfilePanel"],
]

describe("research identity wrappers", () => {
  for (const [name, render, panel] of wrappers) {
    it(`${name} leaves the contributor id unset for a guest`, () => {
      session.user = null
      const html = renderToStaticMarkup(render())
      expect(html).toContain(`data-panel="${panel}"`)
      expect(html).toContain('data-id="undefined"')
    })

    it(`${name} passes the signed-in contributor id`, () => {
      session.user = { id: "user-7" }
      const html = renderToStaticMarkup(render())
      expect(html).toContain(`data-panel="${panel}"`)
      expect(html).toContain('data-id="user-7"')
    })
  }

  it("ContributorProfileWithIdentity forwards the profile being viewed", () => {
    session.user = null
    expect(renderToStaticMarkup(<ContributorProfileWithIdentity contributorId="c-9" />)).toContain('data-contributor="c-9"')
  })

  it("PrepNotesWithIdentity links round-wide notes to their flow summary", () => {
    session.user = null
    expect(renderToStaticMarkup(<PrepNotesWithIdentity />)).toContain(
      'data-round-href="/summaries?round=Quarters%20%2F%20Aff"',
    )
  })
})
