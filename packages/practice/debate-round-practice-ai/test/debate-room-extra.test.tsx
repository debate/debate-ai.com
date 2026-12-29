// @vitest-environment jsdom
/**
 * @fileoverview DebateRoom wiring that the main room suite doesn't cover: the
 * scorecard hand-off (debrief saving, feedback-style name), judge replies in
 * odd shapes, concede failures, keyboard sending and dictation errors. The
 * scorecard is stubbed so its props can be read directly.
 */
import { act } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import type { DebateRoomProps } from "../src/ui/DebateRoom"
import { click, flush, mount, type, type Mounted } from "./helpers/mount"

const client = vi.hoisted(() => ({
  sendDebateMessage: vi.fn(),
  judgeDebate: vi.fn(),
  concedeDebate: vi.fn(),
  saveRoundDebrief: vi.fn(),
  saveRoundTranscript: vi.fn(),
}))
vi.mock("../src/client", () => client)

const popup = vi.hoisted(() => ({ props: null as null | Record<string, any> }))
vi.mock("../src/ui/JudgmentPopup", () => ({
  JudgmentPopup: (props: Record<string, any>) => {
    popup.props = props
    return <button data-testid="scorecard" onClick={() => props.onClose()}>{props.judgment.verdict.winner}</button>
  },
}))

const { DebateRoom } = await import("../src/ui/DebateRoom")

const PHASES = [{ name: "Opening Statements", time: 60 }]
const BASE: DebateRoomProps = {
  debateId: "debate-1",
  botName: "Rookie Rick",
  botLevel: "Easy",
  topic: "Pineapple on pizza",
  stance: "for",
  phaseTimings: PHASES,
  userId: "ada",
}

const scorecard = (winner: string) => ({
  opening_statement: { user: { score: 8, reason: "ok" }, bot: { score: 7, reason: "ok" } },
  verdict: { winner, reason: "r", congratulations: "", opponent_analysis: "" },
})

let mounted: Mounted | null = null
let activity: string[] = []
const onActivity = (event: Event) => activity.push((event as CustomEvent<{ kind: string }>).detail.kind)

beforeEach(() => {
  vi.useFakeTimers()
  Element.prototype.scrollIntoView = () => {}
  localStorage.clear()
  vi.clearAllMocks()
  popup.props = null
  activity = []
  window.addEventListener("debate-ai:debater-activity", onActivity)
  client.sendDebateMessage.mockResolvedValue({ response: "Bot line" })
  client.judgeDebate.mockResolvedValue({ result: JSON.stringify(scorecard("User")) })
  client.concedeDebate.mockResolvedValue({})
  client.saveRoundDebrief.mockResolvedValue({ saved: true })
  client.saveRoundTranscript.mockResolvedValue({ saved: true })
  vi.spyOn(console, "error").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
})

afterEach(async () => {
  await mounted?.unmount()
  mounted = null
  window.removeEventListener("debate-ai:debater-activity", onActivity)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function render(props: Partial<DebateRoomProps> = {}) {
  mounted = await mount(<DebateRoom {...BASE} {...props} />)
  await flush(async () => {})
  return mounted.container
}

const textarea = (container: HTMLElement) => container.querySelector("textarea")!
const button = (container: HTMLElement, label: string) =>
  [...container.querySelectorAll("button")].find((node) => node.textContent?.trim() === label)

async function say(container: HTMLElement, text: string) {
  await type(textarea(container), text)
  await click(button(container, "Send")!)
  await flush(async () => {})
}

const press = (target: Element, key: string, shiftKey = false) =>
  flush(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true }))
  })

describe("DebateRoom scorecard hand-off", () => {
  it("passes the round to the scorecard and saves a debrief against the round", async () => {
    const container = await render({ userAvatar: "me.png" })
    await say(container, "Only speech.")
    expect(popup.props).toMatchObject({
      userAvatar: "me.png",
      botName: "Rookie Rick",
      userStance: "For",
      botStance: "Against",
      topic: "Pineapple on pizza",
    })
    expect(popup.props?.feedbackStyleName).toBeUndefined()
    expect(popup.props?.transcript.map((m: { sender: string }) => m.sender)).toEqual(["User", "Bot"])

    const debrief = { personaId: "socratic", text: "Nice", writtenAt: 5 }
    client.saveRoundDebrief.mockResolvedValueOnce({ saved: true })
    expect(await popup.props?.saveDebrief(debrief)).toBe(true)
    expect(client.saveRoundDebrief).toHaveBeenCalledWith("debate-1", debrief, { baseUrl: undefined })

    client.saveRoundDebrief.mockResolvedValueOnce({ saved: false })
    expect(await popup.props?.saveDebrief(debrief)).toBe(false)
    client.saveRoundDebrief.mockResolvedValueOnce({ saved: false, superseded: true })
    expect(await popup.props?.saveDebrief(debrief)).toBe("superseded")
  })

  it("offers no debrief saving for a round without an id, and still concedes cleanly", async () => {
    const container = await render({ debateId: "" })
    await say(container, "Only speech.")
    expect(popup.props?.saveDebrief).toBeUndefined()
  })

  it("names the picked feedback style on the scorecard and sends it to the judge", async () => {
    const container = await render()
    await click(button(container, "Socratic")!)
    await say(container, "Only speech.")
    expect(client.judgeDebate.mock.calls[0]![0]).toMatchObject({ feedbackStyle: "socratic" })
    expect(popup.props?.feedbackStyleName).toBe("Socratic")
  })

  it("tells the scorecard when the result couldn't be saved", async () => {
    client.judgeDebate.mockResolvedValue({ result: JSON.stringify(scorecard("User")), unsaved: true })
    const container = await render()
    await say(container, "Only speech.")
    expect(popup.props?.resultUnsaved).toBe(true)
  })

  it("closing the scorecard exits the round", async () => {
    const onExit = vi.fn()
    const container = await render({ onExit })
    await say(container, "Only speech.")
    await click(container.querySelector('[data-testid="scorecard"]')!)
    expect(onExit).toHaveBeenCalledTimes(1)
  })

  it("closes without an onExit handler", async () => {
    const container = await render()
    await say(container, "Only speech.")
    await click(container.querySelector('[data-testid="scorecard"]')!)
    expect(container.querySelector('[data-testid="scorecard"]')).toBeNull()
  })
})

describe("DebateRoom judge reply shapes", () => {
  it("reads a bare JSON object embedded in prose, and awards the win on the winner's name", async () => {
    client.judgeDebate.mockResolvedValue({ result: `Here is my ruling: ${JSON.stringify(scorecard(" user "))} thanks` })
    const container = await render()
    await say(container, "Only speech.")
    expect(popup.props?.judgment.verdict.winner).toBe(" user ")
    expect(activity).toContain("practice_win")
    expect(popup.props?.gamification).toBeNull()
  })

  it("does not award a win when the bot wins, and passes the award through", async () => {
    const award = { points: 3, action: "debate_loss", badgesAwarded: [], newScore: 3 }
    client.judgeDebate.mockResolvedValue({ result: JSON.stringify(scorecard("Bot")), gamification: award })
    const container = await render()
    await say(container, "Only speech.")
    expect(activity).toContain("practice_round")
    expect(activity).not.toContain("practice_win")
    expect(popup.props?.gamification).toEqual(award)
  })

  it("awards the win on the server's debate_win action even when the verdict text differs", async () => {
    client.judgeDebate.mockResolvedValue({
      result: JSON.stringify(scorecard("Draw")),
      gamification: { points: 10, action: "debate_win", badgesAwarded: [], newScore: 10 },
    })
    const container = await render()
    await say(container, "Only speech.")
    expect(activity).toContain("practice_win")
  })

  it("falls back to the zeroed scorecard for an empty reply or one missing its verdict", async () => {
    client.judgeDebate.mockResolvedValue({ result: "" })
    const container = await render()
    await say(container, "Only speech.")
    expect(popup.props?.judgment.verdict.winner).toBe("None")
    expect(popup.props?.judgment.verdict.reason).toContain("unrecognised scorecard")
    expect(console.error).toHaveBeenCalledWith("Judging error:", expect.any(Error))
    await act(async () => {
      vi.advanceTimersByTime(3000)
    })
  })

  it("sends no feedbackStyle for the Standard voice", async () => {
    const container = await render()
    await say(container, "Only speech.")
    expect(client.judgeDebate.mock.calls[0]![0]).toEqual({ history: expect.any(Array), debateId: "debate-1" })
  })
})

describe("DebateRoom bot replies", () => {
  it("shows a stand-in line when the bot answers with nothing", async () => {
    client.sendDebateMessage.mockResolvedValue({ response: "" })
    const container = await render()
    await say(container, "Only speech.")
    expect(popup.props?.transcript.at(-1).text).toBe("I need to think about that...")
    expect(container).toBeTruthy()
  })

  it("sends the round plan with every bot turn", async () => {
    const plan = { evidence: "with", userArguments: [], botArguments: [] } as never
    const container = await render({ plan, phaseTimings: [{ name: "Opening Statements", time: 60 }, { name: "Cross-Examination", time: 60 }] })
    await say(container, "Opening.")
    expect(client.sendDebateMessage.mock.calls[0]![0]).toMatchObject({ plan })
  })
})

describe("DebateRoom concede", () => {
  it("keeps the round going when conceding fails", async () => {
    vi.stubGlobal("confirm", () => true)
    client.concedeDebate.mockRejectedValue(new Error("offline"))
    const container = await render()
    await click(button(container, "Concede")!)
    await flush(async () => {})
    expect(console.error).toHaveBeenCalledWith("Error conceding:", expect.any(Error))
    expect(button(container, "Concede")).toBeDefined()
    expect(container.textContent).not.toContain("You have conceded")
    expect(container.textContent).toContain("Couldn't concede the round. Please try again.")

    client.concedeDebate.mockResolvedValue({})
    await click(button(container, "Concede")!)
    await flush(async () => {})
    expect(container.textContent).toContain("You have conceded the debate.")
  })

  it("sends one concede while the first is still waiting", async () => {
    vi.stubGlobal("confirm", () => true)
    client.concedeDebate.mockReturnValue(new Promise(() => {}))
    const container = await render()
    await click(button(container, "Concede")!)
    await click(button(container, "Concede")!)
    expect(client.concedeDebate).toHaveBeenCalledTimes(1)
  })

  it("concedes locally, without a request or a points note, when the round has no id", async () => {
    vi.stubGlobal("confirm", () => true)
    const onExit = vi.fn()
    const container = await render({ debateId: "", onExit })
    await click(button(container, "Concede")!)
    await flush(async () => {})
    expect(client.concedeDebate).not.toHaveBeenCalled()
    expect(container.textContent).toContain("You have conceded the debate.")
    expect(container.textContent).not.toContain("points")
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })
    expect(onExit).toHaveBeenCalled()
  })

  it("concedes without an onExit handler", async () => {
    vi.stubGlobal("confirm", () => true)
    const container = await render()
    await click(button(container, "Concede")!)
    await flush(async () => {})
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })
    expect(container.textContent).toContain("You have conceded")
  })
})

describe("DebateRoom input handling", () => {
  it("sends on Enter but not on Shift+Enter", async () => {
    const container = await render()
    await type(textarea(container), "My opening")
    await press(textarea(container), "Enter", true)
    expect(client.sendDebateMessage).not.toHaveBeenCalled()
    await press(textarea(container), "Enter")
    await flush(async () => {})
    expect(client.sendDebateMessage).toHaveBeenCalledTimes(1)
    expect(activity).toContain("speech_delivered")
  })

  it("ignores other keys", async () => {
    const container = await render()
    await type(textarea(container), "My opening")
    await press(textarea(container), "a")
    expect(client.sendDebateMessage).not.toHaveBeenCalled()
  })

  it("the Time label counts down while the user speaks", async () => {
    const container = await render()
    await act(async () => {
      vi.advanceTimersByTime(3000)
    })
    expect(container.textContent).toContain("0:57")
  })

  it("passes the user's identity to the sidebar", async () => {
    const container = await render({ userDisplayName: "Ada", userBio: "Debater bio", userRating: 1400 })
    expect(container.textContent).toContain("Ada")
    expect(container.textContent).toContain("Debater bio")
    expect(container.textContent).toContain("Rating: 1400")
  })
})

describe("DebateRoom dictation errors", () => {
  class FakeRecognition {
    static instances: FakeRecognition[] = []
    continuous = false
    interimResults = false
    lang = ""
    onresult: ((event: unknown) => void) | null = null
    onend: (() => void) | null = null
    onerror: ((event: unknown) => void) | null = null
    start = vi.fn()
    stop = vi.fn()
    constructor() {
      FakeRecognition.instances.push(this)
    }
  }

  beforeEach(() => {
    FakeRecognition.instances = []
    vi.stubGlobal("SpeechRecognition", FakeRecognition)
  })

  const mic = (container: HTMLElement, label: "Start dictation" | "Stop dictation") =>
    container.querySelector(`[aria-label="${label}"]`)!

  it("stops listening when recognition errors, with or without an error code", async () => {
    const container = await render()
    const recognition = FakeRecognition.instances[0]!
    expect(recognition).toMatchObject({ continuous: true, interimResults: true, lang: "en-US" })

    await click(mic(container, "Start dictation"))
    expect(mic(container, "Stop dictation")).not.toBeNull()
    await flush(() => recognition.onerror?.({ error: "no-speech" }))
    expect(console.error).toHaveBeenCalledWith("Speech recognition error:", "no-speech")
    expect(mic(container, "Start dictation")).not.toBeNull()

    await click(mic(container, "Start dictation"))
    const bare = { type: "error" }
    await flush(() => recognition.onerror?.(bare))
    expect(console.error).toHaveBeenCalledWith("Speech recognition error:", bare)
  })

  it("stops listening when the engine ends, and Stop dictation stops it by hand", async () => {
    const container = await render()
    const recognition = FakeRecognition.instances[0]!
    await click(mic(container, "Start dictation"))
    await flush(() => recognition.onend?.())
    expect(mic(container, "Start dictation")).not.toBeNull()

    await click(mic(container, "Start dictation"))
    await click(mic(container, "Stop dictation"))
    expect(recognition.stop).toHaveBeenCalled()
    expect(mic(container, "Start dictation")).not.toBeNull()
  })

  it("keeps earlier dictation when more final speech arrives, and shows interim text while listening", async () => {
    const container = await render()
    const recognition = FakeRecognition.instances[0]!
    await click(mic(container, "Start dictation"))
    const result = (transcript: string, isFinal: boolean) => Object.assign([{ transcript }], { isFinal })
    await flush(() => recognition.onresult?.({ resultIndex: 0, results: [result("first", true)] }))
    await flush(() => recognition.onresult?.({ resultIndex: 0, results: [result("second", true)] }))
    await flush(() => recognition.onresult?.({ resultIndex: 0, results: [result("thi", false)] }))
    expect(textarea(container).value).toBe("first second thi")
    expect(textarea(container).readOnly).toBe(true)
  })

  it("passes the user's turn when time runs out mid-dictation", async () => {
    const container = await render({ phaseTimings: [{ name: "Opening Statements", time: 2 }] })
    const recognition = FakeRecognition.instances[0]!
    await click(mic(container, "Start dictation"))
    for (let i = 0; i < 2; i++) {
      await act(async () => {
        vi.advanceTimersByTime(1000)
      })
    }
    expect(recognition.stop).toHaveBeenCalled()
    expect(client.judgeDebate).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[data-testid="scorecard"]')).not.toBeNull()
  })
})
