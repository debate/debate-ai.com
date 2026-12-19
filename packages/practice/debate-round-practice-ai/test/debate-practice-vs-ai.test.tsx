// @vitest-environment jsdom
/**
 * @fileoverview The route-level screen: setup wizard → round → back, resume of
 * an in-progress round after a reload, and the `?debate=` history deep link.
 * The three child screens are stubbed so this covers only the hand-offs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { click, mount, type Mounted } from "./helpers/mount"

const started = {
  debateId: "d-1",
  botName: "Yoda",
  botLevel: "Legends",
  topic: "Pineapple",
  stance: "for",
  phaseTimings: [{ name: "Opening Statements", time: 60 }],
}

const room = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }))
const wizard = vi.hoisted(() => ({ props: null as null | Record<string, any> }))
const history = vi.hoisted(() => ({ props: null as null | Record<string, any> }))

vi.mock("../src/ui/DebateRoom", () => ({
  DebateRoom: (props: Record<string, any>) => {
    room.props = props
    return <button data-testid="room" onClick={() => props.onExit()}>room {props.debateId}</button>
  },
}))
vi.mock("../src/ui/PracticeSetupWizard", () => ({
  PracticeSetupWizard: (props: Record<string, any>) => {
    wizard.props = props
    return (
      <div data-testid="wizard">
        <button data-testid="start" onClick={() => props.onStart(started)} />
        <button data-testid="view-history" onClick={() => props.onViewHistory()} />
      </div>
    )
  },
  CaseBriefView: (props: Record<string, any>) => <div data-testid="brief">{props.brief.summary}|{props.stance}|{props.botName}</div>,
}))
vi.mock("../src/ui/RoundPlanView", () => ({
  RoundPlanView: (props: Record<string, any>) => <div data-testid="plan">{props.botName}</div>,
}))
vi.mock("../src/ui/DebateHistory", () => ({
  DebateHistory: (props: Record<string, any>) => {
    history.props = props
    return <button data-testid="history" onClick={() => props.onBack()}>history {String(props.initialExpandedId)}</button>
  },
}))

const { DebatePracticeVsAi } = await import("../src/ui/DebatePracticeVsAi")

let mounted: Mounted | null = null
const q = (id: string) => mounted!.container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null

beforeEach(() => {
  localStorage.clear()
  window.history.replaceState({}, "", "/practice/versus-ai")
  room.props = wizard.props = history.props = null
})

afterEach(async () => {
  await mounted?.unmount()
  mounted = null
})

describe("DebatePracticeVsAi", () => {
  it("shows the setup wizard first and passes the host's endpoints through", async () => {
    mounted = await mount(<DebatePracticeVsAi apiBaseUrl="/api/x" searchUrl="/s" />)
    expect(q("wizard")).not.toBeNull()
    expect(wizard.props).toMatchObject({ apiBaseUrl: "/api/x", searchUrl: "/s" })
    expect(q("room")).toBeNull()
  })

  it("starts a round: saves it for resume, tells the host, and mounts the room with the user's identity", async () => {
    const onStartDebate = vi.fn()
    mounted = await mount(
      <DebatePracticeVsAi
        userId="ada"
        userDisplayName="Ada"
        userBio="bio"
        userRating={1500}
        userAvatar="a.png"
        apiBaseUrl="/api/x"
        coachSkills={[]}
        onStartDebate={onStartDebate}
      />,
    )
    await click(q("start")!)
    expect(onStartDebate).toHaveBeenCalledWith(started)
    expect(JSON.parse(localStorage.getItem("practiceVsAiActiveRound_ada")!)).toEqual(started)
    expect(q("room")?.textContent).toBe("room d-1")
    expect(room.props).toMatchObject({
      userId: "ada",
      userDisplayName: "Ada",
      userBio: "bio",
      userRating: 1500,
      userAvatar: "a.png",
      apiBaseUrl: "/api/x",
      topic: "Pineapple",
      stance: "for",
      botName: "Yoda",
    })
    expect(q("brief")).toBeNull()
  })

  it("starts without an onStartDebate callback", async () => {
    mounted = await mount(<DebatePracticeVsAi />)
    await click(q("start")!)
    expect(localStorage.getItem("practiceVsAiActiveRound_guest")).not.toBeNull()
    expect(q("room")).not.toBeNull()
  })

  it("exiting the round clears the saved round and returns to the wizard", async () => {
    mounted = await mount(<DebatePracticeVsAi userId="ada" />)
    await click(q("start")!)
    await click(q("room")!)
    expect(localStorage.getItem("practiceVsAiActiveRound_ada")).toBeNull()
    expect(q("wizard")).not.toBeNull()
    expect(q("room")).toBeNull()
  })

  it("resumes a saved round on mount, with the prep brief and plan above it", async () => {
    const brief = { summary: "Clash", yourArguments: [], opponentArguments: [], generated: true }
    localStorage.setItem(
      "practiceVsAiActiveRound_ada",
      JSON.stringify({ ...started, brief, plan: { evidence: "with", userArguments: [], botArguments: [] }, cards: [], cases: [] }),
    )
    mounted = await mount(<DebatePracticeVsAi userId="ada" />)
    expect(q("wizard")).toBeNull()
    expect(q("brief")?.textContent).toBe("Clash|for|Yoda")
    expect(q("plan")?.textContent).toBe("Yoda")
    expect(room.props?.plan).toEqual({ evidence: "with", userArguments: [], botArguments: [] })
    expect(mounted.container.querySelector("summary")?.textContent).toContain("Prep brief")
  })

  it("resumes a round with a brief but no plan without the plan view", async () => {
    const brief = { summary: "Clash", yourArguments: [], opponentArguments: [], generated: false }
    localStorage.setItem("practiceVsAiActiveRound_guest", JSON.stringify({ ...started, brief }))
    mounted = await mount(<DebatePracticeVsAi />)
    expect(q("brief")).not.toBeNull()
    expect(q("plan")).toBeNull()
  })

  it("ignores another user's saved round", async () => {
    localStorage.setItem("practiceVsAiActiveRound_bob", JSON.stringify(started))
    mounted = await mount(<DebatePracticeVsAi userId="ada" />)
    expect(q("wizard")).not.toBeNull()
  })

  it("opens and closes Debate History from the wizard", async () => {
    mounted = await mount(<DebatePracticeVsAi apiBaseUrl="/api/x" />)
    await click(q("view-history")!)
    expect(q("wizard")).toBeNull()
    expect(history.props).toMatchObject({ apiBaseUrl: "/api/x", initialExpandedId: null })
    await click(q("history")!)
    expect(q("wizard")).not.toBeNull()
  })

  it("opens History expanded on the ?debate= link", async () => {
    window.history.replaceState({}, "", "/practice/versus-ai?debate=r_42")
    mounted = await mount(<DebatePracticeVsAi />)
    expect(q("history")?.textContent).toBe("history r_42")
    expect(q("wizard")).toBeNull()
  })

  it("ignores a malformed ?debate= link, and prefers the historyDebateId prop over the URL", async () => {
    window.history.replaceState({}, "", "/practice/versus-ai?debate=../etc")
    mounted = await mount(<DebatePracticeVsAi />)
    expect(q("wizard")).not.toBeNull()
    await mounted.unmount()

    window.history.replaceState({}, "", "/practice/versus-ai?debate=url_id")
    mounted = await mount(<DebatePracticeVsAi historyDebateId="prop_id" />)
    expect(q("history")?.textContent).toBe("history prop_id")
  })
})
