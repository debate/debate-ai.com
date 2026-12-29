// @vitest-environment jsdom
/**
 * @fileoverview `SpeechHeaderBar` orchestration: which speech/timer it hands to
 * the timer, controlled vs local timer state, navigation and view toggles, the
 * recording-aware timer hiding, and the speech-timer-tick broadcast. The
 * heavyweight children (timer, recorder, menus, dialogs) are replaced with
 * probes that expose the props the bar passes them; the flow store and
 * settings are the real ones.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { createElement } from "react"

const timerProps: { current: any } = { current: null }
const menuProps: { current: any[] } = { current: [] }
const playerProps: { current: any } = { current: null }
const wordStatsProps: { current: any } = { current: null }
const wordStatsResult = {
  stats: { total: 0 },
  spoken: 0,
  signposts: [],
  plainText: "",
  link: null as any,
  sourceLabel: "Flow speech doc",
  error: null as string | null,
}

vi.mock("@debate-ai/timer/src/timers/SpeechTimer", () => ({
  SpeechTimer: (props: any) => {
    timerProps.current = props
    return createElement("div", { "data-testid": "timer" }, `timer:${props.speeches[props.resetTimeIndex]?.name}`)
  },
}))
vi.mock("@debate-ai/timer/src/timers/SpeechWordStats", () => ({
  SpeechWordStats: (props: any) => {
    wordStatsProps.current = props
    return createElement("div", { "data-testid": "wordstats" }, props.sourceLabel)
  },
}))
vi.mock("@debate-ai/timer/src/recorder/SpeechRecordingPlayer", () => ({
  SpeechRecordingPlayer: (props: any) => {
    playerProps.current = props
    return createElement("div", { "data-testid": "player" })
  },
  SpeechRecordingMenu: (props: any) => {
    menuProps.current.push(props)
    return createElement("div", { "data-testid": "menu" }, props.triggerLabel ?? "menu")
  },
}))
vi.mock("../src/controls/ViewModeSelector", () => ({
  ViewModeSelector: (props: any) =>
    createElement("button", { "data-testid": "viewmode", onClick: () => props.onChange("edit") }, props.value),
}))
vi.mock("../src/controls/SpeechDocLinkPicker", () => ({
  SpeechDocLinkPicker: () => createElement("div", { "data-testid": "picker" }),
}))
vi.mock("../src/hooks/useSpeechWordStats", () => ({ useSpeechWordStats: () => wordStatsResult }))
vi.mock("../src/dialogs/AiOutcomeResponsesDialog", () => ({
  useAiOutcomeResponsesAction: () => ({ action: { key: "ai" }, dialog: createElement("div", { "data-testid": "ai-dialog" }) }),
}))
vi.mock("../src/dialogs/YouTubeSpeechDialog", () => ({
  useYouTubeSpeechAction: () => ({ action: { key: "yt" }, dialog: createElement("div", { "data-testid": "yt-dialog" }) }),
}))

import { SpeechHeaderBar } from "../src/layout/SpeechHeaderBar"
import { ClarityRequestProvider } from "../src/hooks/useClarityRequests"
import { useFlowStore } from "../src/state/store"
import { settings } from "../src/state/settings"
import { cleanup, click, mount, run } from "./dom-helpers"

const POLICY = 2

beforeEach(() => {
  localStorage.clear()
  timerProps.current = null
  menuProps.current = []
  playerProps.current = null
  wordStatsResult.error = null
  wordStatsResult.link = null
  settings.data.debateStyle.value = POLICY
  useFlowStore.setState({ flows: [], rounds: [], selected: 0 } as never)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const find = (container: HTMLElement, id: string) => container.querySelector(`[data-testid="${id}"]`)

describe("SpeechHeaderBar timer wiring", () => {
  it("passes the matching speech (case-insensitive) and its default length to the timer", async () => {
    const m = await mount(createElement(SpeechHeaderBar, { speechName: "2ac" }))
    expect(find(m.container, "timer")?.textContent).toBe("timer:2AC")
    expect(timerProps.current.time).toBe(8 * 60 * 1000)
    expect(timerProps.current.state).toEqual({ name: "paused" })
  })

  it("falls back to the first speech for an unknown name", async () => {
    const m = await mount(createElement(SpeechHeaderBar, { speechName: "Nonsense" }))
    expect(find(m.container, "timer")?.textContent).toBe("timer:1AC")
  })

  it("keeps local timer state: edits show up, and the speech menu resets and switches to cross-x", async () => {
    await mount(createElement(SpeechHeaderBar, { speechName: "1AC" }))
    await run(() => timerProps.current.onTimeChange(123_000))
    expect(timerProps.current.time).toBe(123_000)
    await run(() => timerProps.current.onStateChange({ name: "running", startTime: 5 }))
    expect(timerProps.current.state).toEqual({ name: "running", startTime: 5 })

    await run(() => menuProps.current.at(-1).onResetSpeechTime())
    expect(timerProps.current.time).toBe(8 * 60 * 1000)
    expect(timerProps.current.state).toEqual({ name: "paused" })

    await run(() => menuProps.current.at(-1).onSwitchToCrossX())
    expect(timerProps.current.time).toBe(180_000)
    await run(() => menuProps.current.at(-1).onResetSpeechTime())
    expect(timerProps.current.time).toBe(180_000)
  })

  it("reports changes to the parent in controlled mode instead of keeping its own", async () => {
    const onControlledTimeChange = vi.fn()
    const onControlledResetTimeChange = vi.fn()
    const onControlledTimerRunStateChange = vi.fn()
    await mount(
      createElement(SpeechHeaderBar, {
        speechName: "1AC",
        controlledTime: 42_000,
        controlledResetTime: 99_000,
        controlledTimerRunState: { name: "done" },
        onControlledTimeChange,
        onControlledResetTimeChange,
        onControlledTimerRunStateChange,
      }),
    )
    expect(timerProps.current.time).toBe(42_000)
    expect(timerProps.current.state).toEqual({ name: "done" })
    await run(() => timerProps.current.onTimeChange(1))
    expect(onControlledTimeChange).toHaveBeenCalledWith(1)
    await run(() => menuProps.current.at(-1).onSwitchToCrossX())
    expect(onControlledTimeChange).toHaveBeenLastCalledWith(180_000)
    expect(onControlledResetTimeChange).toHaveBeenCalledWith(180_000)
    expect(onControlledTimerRunStateChange).toHaveBeenLastCalledWith({ name: "paused" })
    await run(() => menuProps.current.at(-1).onResetSpeechTime())
    expect(onControlledTimeChange).toHaveBeenLastCalledWith(99_000)
  })

  it("defaults controlled values to the speech length and a paused timer", async () => {
    await mount(
      createElement(SpeechHeaderBar, {
        speechName: "1AC",
        onControlledTimeChange: vi.fn(),
        onControlledTimerRunStateChange: vi.fn(),
      }),
    )
    expect(timerProps.current.time).toBe(8 * 60 * 1000)
    expect(timerProps.current.state).toEqual({ name: "paused" })
  })

  it("hides the timer once it is done and a near-full recording exists", async () => {
    localStorage.setItem("debate-recording-1AC", JSON.stringify({ durationSeconds: 8 * 60 * 0.7 }))
    const done = await mount(
      createElement(SpeechHeaderBar, {
        speechName: "1AC",
        controlledTime: 0,
        controlledTimerRunState: { name: "done" },
        onControlledTimeChange: vi.fn(),
        onControlledTimerRunStateChange: vi.fn(),
      }),
    )
    expect(find(done.container, "timer")).toBeNull()
    cleanup()

    localStorage.setItem("debate-recording-1AC", JSON.stringify({ durationSeconds: 30 }))
    const short = await mount(
      createElement(SpeechHeaderBar, {
        speechName: "1AC",
        controlledTime: 0,
        controlledTimerRunState: { name: "done" },
        onControlledTimeChange: vi.fn(),
        onControlledTimerRunStateChange: vi.fn(),
      }),
    )
    expect(find(short.container, "timer")).not.toBeNull()
  })

  it("keeps the timer while it is still running even with a long recording", async () => {
    localStorage.setItem("debate-recording-1AC", JSON.stringify({ durationSeconds: 8 * 60 }))
    const m = await mount(createElement(SpeechHeaderBar, { speechName: "1AC" }))
    expect(find(m.container, "timer")).not.toBeNull()
  })
})

describe("SpeechHeaderBar controls", () => {
  it("renders navigation only when handlers exist and respects disabled state", async () => {
    const onNavigatePrev = vi.fn()
    const onNavigateNext = vi.fn()
    const m = await mount(
      createElement(SpeechHeaderBar, {
        speechName: "1AC",
        onNavigatePrev,
        onNavigateNext,
        canNavigatePrev: false,
        canNavigateNext: true,
      }),
    )
    const [prev, next] = Array.from(m.container.querySelectorAll("button"))
    expect(prev.disabled).toBe(true)
    expect(next.disabled).toBe(false)
    await click(next)
    expect(onNavigateNext).toHaveBeenCalledTimes(1)
    expect(onNavigatePrev).not.toHaveBeenCalled()
  })

  it("renders the mobile menu and quote/view toggles when their handlers are supplied", async () => {
    const onMobileMenuClick = vi.fn()
    const onQuoteViewToggle = vi.fn()
    const onViewModeChange = vi.fn()
    const m = await mount(
      createElement(SpeechHeaderBar, { speechName: "1AC", onMobileMenuClick, onQuoteViewToggle, onViewModeChange, quoteView: true }),
    )
    await click(m.container.querySelector('[aria-label="Open menu"]'))
    expect(onMobileMenuClick).toHaveBeenCalledTimes(1)
    await click(m.container.querySelector('[title="Disable Quote View"]'))
    expect(onQuoteViewToggle).toHaveBeenCalledTimes(1)
    await click(find(m.container, "viewmode"))
    expect(onViewModeChange).toHaveBeenCalledWith("edit")
  })

  it("labels the quote toggle for enabling when quote view is off", async () => {
    const m = await mount(
      createElement(SpeechHeaderBar, { speechName: "1AC", onQuoteViewToggle: vi.fn(), onViewModeChange: vi.fn() }),
    )
    expect(m.container.querySelector('[title="Enable Quote View"]')).not.toBeNull()
  })

  it("shows the recording menu inline by default, below on request, and not at all when hidden", async () => {
    const inline = await mount(createElement(SpeechHeaderBar, { speechName: "1AC" }))
    expect(inline.container.querySelectorAll('[data-testid="menu"]')).toHaveLength(1)
    expect(find(inline.container, "ai-dialog")).not.toBeNull()
    cleanup()

    const below = await mount(createElement(SpeechHeaderBar, { speechName: "1AC", recordingMenuPlacement: "below" }))
    expect(find(below.container, "menu")?.textContent).toBe("Mic & recording")
    cleanup()

    const hidden = await mount(createElement(SpeechHeaderBar, { speechName: "1AC", showRecordingMenu: false }))
    expect(find(hidden.container, "menu")).toBeNull()
    expect(find(hidden.container, "ai-dialog")).toBeNull()
    expect(find(hidden.container, "yt-dialog")).toBeNull()
  })

  it("adds the clarity-request action only inside a ClarityRequestContext", async () => {
    await mount(createElement(SpeechHeaderBar, { speechName: "1AC" }))
    expect(menuProps.current.at(-1).actions.map((a: any) => a.key)).toEqual(["ai"])
    cleanup()
    const request = vi.fn()
    await mount(createElement(ClarityRequestProvider, { value: request }, createElement(SpeechHeaderBar, { speechName: "1AC" })))
    const actions = menuProps.current.at(-1).actions
    expect(actions.map((a: any) => a.key)).toEqual(["clarity-request", "ai"])
    actions[0].onSelect()
    expect(request).toHaveBeenCalledWith("1AC")
  })

  it("lets a parent share mic and recording state, otherwise keeps it locally", async () => {
    await mount(createElement(SpeechHeaderBar, { speechName: "1AC" }))
    expect(timerProps.current.recordingEnabled).toBe(true)
    await run(() => timerProps.current.onRecordingEnabledChange(false))
    expect(timerProps.current.recordingEnabled).toBe(false)
    await run(() => timerProps.current.onMicDeviceIdChange("mic-1"))
    expect(timerProps.current.micDeviceId).toBe("mic-1")
    cleanup()

    const onMicDeviceChange = vi.fn()
    const onRecordingEnabledChange = vi.fn()
    await mount(
      createElement(SpeechHeaderBar, {
        speechName: "1AC",
        micDeviceId: "ext-mic",
        recordingEnabled: undefined,
        onMicDeviceChange,
        onRecordingEnabledChange,
      }),
    )
    expect(timerProps.current.micDeviceId).toBe("ext-mic")
    expect(timerProps.current.recordingEnabled).toBe(true)
    timerProps.current.onMicDeviceIdChange("x")
    expect(onMicDeviceChange).toHaveBeenCalledWith("x")
  })

  it("shows a word-stats error in place of the source label and exposes recording delete only when one exists", async () => {
    wordStatsResult.error = "Linked document 1 could not be loaded (500)."
    await mount(createElement(SpeechHeaderBar, { speechName: "1AC" }))
    expect(wordStatsProps.current.sourceLabel).toBe("Linked document 1 could not be loaded (500).")
    expect(menuProps.current.at(-1).onDeleteRecording).toBeUndefined()
    expect(menuProps.current.at(-1).recordingKey).toBeUndefined()
    cleanup()

    localStorage.setItem("debate-recording-1AC", JSON.stringify({ durationSeconds: 5 }))
    await mount(createElement(SpeechHeaderBar, { speechName: "1AC" }))
    expect(menuProps.current.at(-1).recordingKey).toBe("debate-recording-1AC")
    await run(() => menuProps.current.at(-1).onDeleteRecording("debate-recording-1AC"))
    expect(localStorage.getItem("debate-recording-1AC")).toBeNull()
  })

  it("swaps the top bar for a recording progress track while a recording plays", async () => {
    const m = await mount(createElement(SpeechHeaderBar, { speechName: "1AC" }))
    expect(m.container.querySelector("[aria-hidden='true'].rounded-full")).not.toBeNull()
    await run(() => playerProps.current.onPlayingChange(true))
    expect(m.container.querySelector("[aria-hidden='true'].rounded-full")).toBeNull()
    expect(m.container.querySelector(".cursor-pointer")).not.toBeNull()
  })
})

describe("SpeechHeaderBar speech-timer-tick broadcast", () => {
  it("broadcasts a disabled tick whenever sync is off", async () => {
    const ticks: any[] = []
    window.addEventListener("speech-timer-tick", (e) => ticks.push((e as CustomEvent).detail))
    await mount(createElement(SpeechHeaderBar, { speechName: "1AC" }))
    expect(ticks.at(-1)).toEqual({ speechName: "1AC", elapsedMs: 0, totalMs: 8 * 60 * 1000, syncEnabled: false })
  })
})

describe("SpeechHeaderBar round being recorded", () => {
  it("tells the timer which round the flow belongs to, and nothing when it has none", async () => {
    useFlowStore.setState({ rounds: [{ id: 7, debaters: { aff: [], neg: [] } }], flows: [{ id: 1, roundId: 7, index: 0 }], selected: 0 } as never)
    await mount(createElement(SpeechHeaderBar, { speechName: "1AC" }))
    expect(timerProps.current.roundId).toBe("7")
    cleanup()

    useFlowStore.setState({ rounds: [], flows: [{ id: 1, index: 0 }], selected: 0 } as never)
    await mount(createElement(SpeechHeaderBar, { speechName: "1AC" }))
    expect(timerProps.current.roundId).toBeUndefined()
  })
})

describe("SpeechHeaderBar speaker lookup", () => {
  it("renders for a flow attached to a round with debaters on both sides", async () => {
    const round = { id: 7, debaters: { aff: ["a1@x.com", "a2@x.com"], neg: ["n1@x.com", "n2@x.com"] } }
    useFlowStore.setState({ rounds: [round], flows: [{ id: 1, roundId: 7, index: 0 }], selected: 0 } as never)
    for (const name of ["1AC", "2AC", "1NC", "2NC", "CX"]) {
      const m = await mount(createElement(SpeechHeaderBar, { speechName: name }))
      expect(m.container.textContent).toContain(name === "CX" ? "timer:" : name)
      cleanup()
    }
  })
})
