// @vitest-environment jsdom
/**
 * @fileoverview `LiveRoundGroup`: the sidebar's round node — title fallbacks,
 * the "on air" marker, prep timers pausing each other, which speech gets the
 * full header bar, "You" highlighting for the viewer's speeches, per-speech
 * grading and collapsing. The header bar, prep timers and grade dialog are
 * probes; the flow store, word-stats hook and my-speeches rules are real.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { createElement } from "react"

const prepProps: any[] = []
const headerProps: { current: any } = { current: null }
const gradeDialogProps: { current: any } = { current: null }
const judgeGradeDialogProps: { current: any } = { current: null }

vi.mock("@debate-ai/timer/src/timers/PrepTimer", () => ({
  PrepTimer: (props: any) => {
    prepProps.push(props)
    return createElement("div", { "data-testid": `prep-${props.color}` }, `prep ${props.color} ${props.time}`)
  },
}))
vi.mock("../src/layout/SpeechHeaderBar", () => ({
  SpeechHeaderBar: (props: any) => {
    headerProps.current = props
    return createElement("div", { "data-testid": "header-bar" }, `bar:${props.speechName}`)
  },
}))
vi.mock("../src/dialogs/SpeechGradeDialog", () => ({
  SpeechGradeDialog: (props: any) => {
    gradeDialogProps.current = props
    return createElement("div", { "data-testid": "grade-dialog" }, `grading ${props.speechName}`)
  },
}))
vi.mock("../src/dialogs/JudgeGradeDialog", () => ({
  JudgeGradeDialog: (props: any) => {
    judgeGradeDialogProps.current = props
    return createElement("div", { "data-testid": "judge-grade-dialog" }, `grading judge ${props.judgeLabel}`)
  },
}))
vi.mock("../src/hooks/useSpeechWordStats", () => ({
  useSpeechWordStats: () => ({ stats: { total: 0 }, spoken: 0, signposts: [], plainText: "" }),
}))
vi.mock("@debate-ai/timer/src/timers/SpeechWordStats", () => ({
  SpeechWordStats: ({ speechName }: any) => createElement("span", { "data-testid": "stats" }, `stats ${speechName}`),
}))
vi.mock("../src/layout/SpeechSignpostButton", () => ({ SpeechSignpostButton: () => null }))
vi.mock("../src/layout/SpeechFallacyHintsButton", () => ({ SpeechFallacyHintsButton: () => null }))

import { LiveRoundGroup } from "../src/layout/LiveRoundGroup"
import { useFlowStore } from "../src/state/store"
import type { Round } from "../src/types/flow"
import { buttonByText, cleanup, click, mount, run } from "./dom-helpers"

const style = {
  timerSpeeches: [
    { name: "1AC", time: 8, secondary: false, speaker: "1A" },
    { name: "CX", time: 3, secondary: false, speaker: "1A" },
    { name: "1NC", time: 8, secondary: true, speaker: "1N" },
    { name: "2AC", time: 8, secondary: false, speaker: "2A" },
  ],
} as never

const round = (over: Partial<Round> = {}) =>
  ({
    id: 5,
    debaters: { aff: ["a1@x.com", "a2@x.com"], neg: ["n1@x.com", "n2@x.com"] },
    ...over,
  }) as unknown as Round

const timerState = (stateName: string) => ({ time: 100, resetTime: 200, state: { name: stateName } }) as never

function props(over: Record<string, unknown> = {}) {
  return {
    round: round(),
    isMobile: false,
    debateStyle: style,
    getSpeechTimerState: vi.fn(() => ({ time: 111, resetTime: 222, state: { name: "paused" } })),
    setSpeechTimerState: vi.fn(),
    setSpeechState: vi.fn(),
    prepState: null,
    setPrepState: vi.fn(),
    prepSecondaryState: null,
    setPrepSecondaryState: vi.fn(),
    selectedSpeech: "1AC",
    ...over,
  } as any
}

beforeEach(() => {
  prepProps.length = 0
  headerProps.current = null
  gradeDialogProps.current = null
  judgeGradeDialogProps.current = null
  useFlowStore.setState({ flows: [], rounds: [], selected: 0 } as never)
})
afterEach(cleanup)

describe("LiveRoundGroup header", () => {
  it("titles the round by title, then tournament and level, then a generic label", async () => {
    const titled = await mount(createElement(LiveRoundGroup, props({ round: round({ title: "Finals" }) })))
    expect(titled.container.textContent).toContain("Finals")
    cleanup()
    const parts = await mount(
      createElement(LiveRoundGroup, props({ round: round({ tournamentName: "Glenbrooks", roundLevel: "Octos" } as never) })),
    )
    expect(parts.container.textContent).toContain("Glenbrooks - Octos")
    cleanup()
    const plain = await mount(createElement(LiveRoundGroup, props()))
    expect(plain.container.textContent).toContain("Round")
    expect(plain.container.textContent).not.toContain("Live Round")
    cleanup()
    const live = await mount(createElement(LiveRoundGroup, props({ isLive: true })))
    expect(live.container.textContent).toContain("Live Round")
    expect(live.container.querySelector(".text-red-500")).not.toBeNull()
  })

  it("collapses and expands the round", async () => {
    const m = await mount(createElement(LiveRoundGroup, props()))
    const toggle = m.container.querySelector("button[aria-expanded]") as HTMLButtonElement
    expect(toggle.getAttribute("aria-expanded")).toBe("true")
    expect(m.container.querySelector('[data-testid="header-bar"]')).not.toBeNull()
    await click(toggle)
    expect(toggle.getAttribute("aria-expanded")).toBe("false")
    expect(m.container.querySelector('[data-testid="header-bar"]')).toBeNull()
  })
})

describe("LiveRoundGroup speeches", () => {
  it("gives only the selected speech (case-insensitively) the header bar, and lists the others without CX", async () => {
    const m = await mount(createElement(LiveRoundGroup, props({ selectedSpeech: "1nc" })))
    expect(m.container.querySelectorAll('[data-testid="header-bar"]')).toHaveLength(1)
    expect(headerProps.current.speechName).toBe("1NC")
    const text = m.container.textContent!
    expect(text).toContain("1AC")
    expect(text).toContain("2AC")
    expect(text).not.toContain("CX")
    expect(headerProps.current.controlledTime).toBe(111)
    expect(headerProps.current.controlledResetTime).toBe(222)
    expect(headerProps.current.recordingMenuPlacement).toBe("below")
  })

  it("routes header bar changes into the speech's timer state and forwards navigation props", async () => {
    const p = props({ canNavigatePrev: true, onNavigateNext: vi.fn(), micDeviceId: "mic" })
    await mount(createElement(LiveRoundGroup, p))
    headerProps.current.onControlledTimeChange(5)
    headerProps.current.onControlledResetTimeChange(9)
    headerProps.current.onControlledTimerRunStateChange({ name: "done" })
    expect(p.setSpeechTimerState).toHaveBeenCalledWith("1AC", { time: 5 })
    expect(p.setSpeechTimerState).toHaveBeenCalledWith("1AC", { resetTime: 9 })
    expect(p.setSpeechTimerState).toHaveBeenCalledWith("1AC", { state: { name: "done" } })
    expect(headerProps.current.canNavigatePrev).toBe(true)
    expect(headerProps.current.onNavigateNext).toBe(p.onNavigateNext)
    expect(headerProps.current.micDeviceId).toBe("mic")
  })

  it("makes another speech active when its row is clicked", async () => {
    const onSelectSpeech = vi.fn()
    const m = await mount(createElement(LiveRoundGroup, props({ onSelectSpeech })))
    await click(m.container.querySelector('[title="Make 2AC the active speech"]'))
    expect(onSelectSpeech).toHaveBeenCalledWith("2AC")
  })

  it("renders non-selectable rows when there is no select handler", async () => {
    const m = await mount(createElement(LiveRoundGroup, props()))
    expect(m.container.querySelector('[title^="Make "]')).toBeNull()
    expect(m.container.textContent).toContain("stats 2AC")
  })

  it("renders the view controls above the speech list", async () => {
    const m = await mount(
      createElement(LiveRoundGroup, props({ viewControls: createElement("div", { "data-testid": "vc" }, "view") })),
    )
    expect(m.container.querySelector('[data-testid="vc"]')).not.toBeNull()
  })
})

describe("LiveRoundGroup viewer highlighting", () => {
  it("tags the speeches the viewer gives and explains the tag", async () => {
    const m = await mount(createElement(LiveRoundGroup, props({ viewerEmails: ["A1@x.com"], selectedSpeech: "1NC" })))
    expect(m.container.textContent).toContain("Your speeches are tagged")
    const mine = Array.from(m.container.querySelectorAll("[data-mine]")).map((el) => el.textContent)
    expect(mine).toHaveLength(1)
    expect(mine[0]).toContain("1AC")
    expect(mine[0]).toContain("You")
  })

  it("marks the selected speech as the viewer's own", async () => {
    const m = await mount(createElement(LiveRoundGroup, props({ viewerEmails: ["n1@x.com"], selectedSpeech: "1NC" })))
    expect(m.container.textContent).toContain("Your speech")
    expect(m.container.querySelector(".border-amber-400")).not.toBeNull()
  })

  it("shows no highlighting for a viewer who is not a debater", async () => {
    const m = await mount(createElement(LiveRoundGroup, props({ viewerEmails: ["judge@x.com"] })))
    expect(m.container.textContent).not.toContain("Your speeches are tagged")
    expect(m.container.querySelector("[data-mine]")).toBeNull()
  })
})

describe("LiveRoundGroup prep timers", () => {
  it("renders prep timers only for the states provided", async () => {
    const none = await mount(createElement(LiveRoundGroup, props()))
    expect(none.container.querySelector('[data-testid^="prep-"]')).toBeNull()
    cleanup()
    const aff = await mount(createElement(LiveRoundGroup, props({ prepState: timerState("paused") })))
    expect(aff.container.querySelector('[data-testid="prep-blue"]')).not.toBeNull()
    expect(aff.container.querySelector('[data-testid="prep-red"]')).toBeNull()
    cleanup()
    const both = await mount(
      createElement(LiveRoundGroup, props({ prepState: timerState("paused"), prepSecondaryState: timerState("paused"), isMobile: true })),
    )
    expect(both.container.querySelector('[data-testid="prep-red"]')).not.toBeNull()
    expect(prepProps.at(-1).hideControlsByDefault).toBe(true)
  })

  const apply = (updater: unknown, prev: unknown) => (typeof updater === "function" ? (updater as (p: unknown) => unknown)(prev) : updater)

  it("running aff prep pauses the speech clock and the neg prep, but only those that are running", async () => {
    const p = props({ prepState: timerState("paused"), prepSecondaryState: timerState("paused") })
    await mount(createElement(LiveRoundGroup, p))
    const aff = prepProps.find((x) => x.color === "blue")
    aff.onTimeChange(77)
    expect(apply(p.setPrepState.mock.calls[0][0], timerState("paused"))).toMatchObject({ time: 77 })
    expect(apply(p.setPrepState.mock.calls[0][0], null)).toBeNull()

    p.setPrepState.mockClear()
    aff.onStateChange({ name: "running", startTime: 1 })
    expect(apply(p.setPrepState.mock.calls[0][0], timerState("paused"))).toMatchObject({ state: { name: "running", startTime: 1 } })
    const speechUpdater = p.setSpeechState.mock.calls[0][0]
    expect(apply(speechUpdater, { state: { name: "running" }, time: 1 })).toMatchObject({ state: { name: "paused" } })
    const idleSpeech = { state: { name: "paused" } }
    expect(apply(speechUpdater, idleSpeech)).toBe(idleSpeech)
    const negUpdater = p.setPrepSecondaryState.mock.calls[0][0]
    expect(apply(negUpdater, timerState("running"))).toMatchObject({ state: { name: "paused" } })
    const idleNeg = timerState("paused")
    expect(apply(negUpdater, idleNeg)).toBe(idleNeg)
    expect(apply(negUpdater, null)).toBeNull()
  })

  it("pausing a prep timer does not touch the others", async () => {
    const p = props({ prepState: timerState("running"), prepSecondaryState: timerState("running") })
    await mount(createElement(LiveRoundGroup, p))
    prepProps.find((x) => x.color === "red").onStateChange({ name: "paused" })
    expect(p.setSpeechState).not.toHaveBeenCalled()
    expect(p.setPrepState).not.toHaveBeenCalled()
  })

  it("running neg prep pauses the speech clock and a running aff prep", async () => {
    const p = props({ prepState: timerState("running"), prepSecondaryState: timerState("paused") })
    await mount(createElement(LiveRoundGroup, p))
    const neg = prepProps.find((x) => x.color === "red")
    neg.onTimeChange(5)
    expect(apply(p.setPrepSecondaryState.mock.calls[0][0], timerState("paused"))).toMatchObject({ time: 5 })
    neg.onStateChange({ name: "running", startTime: 2 })
    expect(apply(p.setSpeechState.mock.calls[0][0], { state: { name: "running" } })).toMatchObject({ state: { name: "paused" } })
    const affUpdater = p.setPrepState.mock.calls[0][0]
    expect(apply(affUpdater, timerState("running"))).toMatchObject({ state: { name: "paused" } })
    expect(apply(affUpdater, null)).toBeNull()
  })
})

describe("LiveRoundGroup grading", () => {
  it("opens the grade dialog for a speech with the speaker's email as label", async () => {
    const m = await mount(createElement(LiveRoundGroup, props({ onSelectSpeech: vi.fn() })))
    await click(m.container.querySelector('[aria-label="Grade 2AC (a2@x.com)"]'))
    expect(gradeDialogProps.current.speechName).toBe("2AC")
    expect(gradeDialogProps.current.speakerLabel).toBe("a2@x.com")
    expect(m.container.querySelector('[data-testid="grade-dialog"]')).not.toBeNull()
    await run(() => gradeDialogProps.current.onOpenChange(false))
    expect(m.container.querySelector('[data-testid="grade-dialog"]')).toBeNull()
  })

  it("labels a speech with no seated speaker plainly and shows the saved total once graded", async () => {
    useFlowStore.setState({
      rounds: [
        {
          ...round({ debaters: { aff: [], neg: [] } } as never),
          speechGrades: { "2AC": { scores: { organization: 5, evidence: 4, analysis: 3, clash: 2, presentation: 1 }, updatedAt: 1 } },
        },
      ],
    } as never)
    const m = await mount(createElement(LiveRoundGroup, props({ round: round({ debaters: { aff: [], neg: [] } } as never) })))
    expect(m.container.querySelector('[aria-label="Grade 1AC"]')).not.toBeNull()
    const graded = m.container.querySelector('[aria-label="Grade 2AC"]')!
    expect(graded.textContent).toContain("14.0/20")
    expect(buttonByText("14.0/20", m.container)).toBeTruthy()
  })
})

describe("LiveRoundGroup judge grading", () => {
  it("lists each judge and opens the judge grade dialog", async () => {
    const withJudges = round({ judges: ["judy@x.com", "", "Pat Lee"] } as never)
    useFlowStore.setState({ rounds: [withJudges] } as never)
    const m = await mount(createElement(LiveRoundGroup, props({ round: withJudges })))
    expect(m.container.querySelector('[data-testid="round-judges"]')!.textContent).toContain("judy")
    expect(m.container.textContent).toContain("Pat Lee")
    await click(m.container.querySelector('[aria-label="Grade judge judy"]'))
    expect(judgeGradeDialogProps.current.judgeKey).toBe("judy@x.com")
    expect(judgeGradeDialogProps.current.judgeLabel).toBe("judy")
    expect(m.container.querySelector('[data-testid="judge-grade-dialog"]')).not.toBeNull()
    await run(() => judgeGradeDialogProps.current.onOpenChange(false))
    expect(m.container.querySelector('[data-testid="judge-grade-dialog"]')).toBeNull()
  })

  it("shows the three scores, the /15 total and the band once a judge is graded", async () => {
    const graded = round({
      judges: ["judy@x.com"],
      judgeGrades: { "judy@x.com": { scores: { flowing: 5, decision: 3, feedback: 2 }, updatedAt: 1 } },
    } as never)
    useFlowStore.setState({ rounds: [graded] } as never)
    const m = await mount(createElement(LiveRoundGroup, props({ round: graded })))
    expect(m.container.textContent).toContain("Flowing 5 · Decision 3 · Feedback 2")
    expect(m.container.querySelector('[aria-label="Grade judge judy"]')!.textContent).toContain("10/15")
    expect(m.container.querySelector('[aria-label="Grade judge judy"]')!.textContent).toContain("Competent")
  })

  it("keeps the speech grade buttons when judges are listed", async () => {
    const withJudges = round({ judges: ["judy@x.com"] } as never)
    useFlowStore.setState({ rounds: [withJudges] } as never)
    const m = await mount(createElement(LiveRoundGroup, props({ round: withJudges })))
    expect(m.container.querySelector('[aria-label="Grade 1AC (a1@x.com)"]')).not.toBeNull()
    expect(m.container.querySelector('[aria-label="Grade judge judy"]')).not.toBeNull()
  })
})
