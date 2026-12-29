// @vitest-environment jsdom
/**
 * @fileoverview Interaction tests for `FlowHistoryDialog` — the round/flow
 * browser with its three tabs (Rounds, Saved to account, History).
 *
 * Runs against the real `useFlowStore` (rounds come from `localStorage`
 * through `getRounds()`, flows from the store), with only the network
 * clients (`saved-flows-client`, `saved-rounds-client`) mocked, so each test
 * asserts what actually lands in the store / on screen after a click.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { act, createElement } from "react"

import type { Flow, Round } from "../src/types/flow"
import { useFlowStore } from "../src/state/store"
import { cleanup, mount, click, typeInto, flush, buttonByText, byTitle, allByTitle, bodyText } from "./dom-helpers"

const flowsClient = vi.hoisted(() => ({
  listSavedFlows: vi.fn(),
  fetchSavedFlow: vi.fn(),
  saveFlowToAccount: vi.fn(),
  deleteSavedFlow: vi.fn(),
}))
const roundsClient = vi.hoisted(() => ({
  listSavedRounds: vi.fn(),
  listSavedRoundsUsingFlow: vi.fn(),
  fetchSavedRound: vi.fn(),
  saveRoundToAccount: vi.fn(),
  deleteSavedRound: vi.fn(),
}))

vi.mock("../src/round/saved-flows-client", () => flowsClient)
vi.mock("../src/round/saved-rounds-client", () => roundsClient)
vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => createElement("img", { src: props.src as string, alt: props.alt as string }),
}))
vi.mock("../src/dialogs/JudgeGradeDialog", () => ({
  JudgeGradeDialog: (props: { judgeLabel: string }) =>
    createElement("div", { "data-testid": "judge-grade-dialog" }, `grading judge ${props.judgeLabel}`),
}))

import { FlowHistoryDialog } from "../src/dialogs/FlowHistoryDialog"
import { createFlowAutoSaver } from "../src/state/flowAutoSave"
import {
  getFlowAccountStatus,
  getRoundAccountStatus,
  getRoundAccountUpdatedAt,
  recordFlowSavedToAccount,
  recordRoundSavedToAccount,
  resetFlowAccountStatus,
} from "../src/state/flowAccountStatus"

/** Picks an option in a controlled `<select>` the way React's onChange expects. */
function byLabel(label: string): HTMLElement {
  const el = [...document.querySelectorAll<HTMLElement>("[aria-label]")].find((e) => e.getAttribute("aria-label") === label)
  if (!el) throw new Error(`No element labelled ${label}`)
  return el
}

async function changeSelect(select: HTMLSelectElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!
    setter.call(select, value)
    select.dispatchEvent(new Event("change", { bubbles: true }))
  })
  await flush()
}

const NOW = 1_760_000_000_000
const ISO = new Date(NOW).toISOString()

function makeFlow(id: number, content: string, extra: Partial<Flow> = {}): Flow {
  return {
    content,
    level: 0,
    columns: ["1AC", "1NC"],
    invert: false,
    focus: false,
    index: 0,
    lastFocus: [],
    children: [],
    id,
    ...extra,
  }
}

function makeRound(id: number, extra: Partial<Round> = {}): Round {
  return {
    id,
    tournamentName: "Glenbrooks",
    roundLevel: "Octafinals",
    debaters: { aff: ["alice@x.com", "bob@x.com"], neg: ["carol@x.com", ""] },
    schools: { aff: ["Lynbrook", "Lynbrook"], neg: ["Monta Vista", ""] },
    judges: ["judy@x.com", ""],
    flowIds: [],
    timestamp: NOW,
    status: "completed",
    ...extra,
  }
}

function seed(flows: Flow[], rounds: Round[]) {
  localStorage.setItem("rounds", JSON.stringify(rounds))
  useFlowStore.setState({ flows, selected: 0, rounds })
}

async function renderDialog(props: Partial<Parameters<typeof FlowHistoryDialog>[0]> = {}) {
  const onOpenChange = vi.fn()
  const onEditRound = vi.fn()
  const onCreateRound = vi.fn()
  const onFlowOpened = vi.fn()
  await mount(
    createElement(FlowHistoryDialog, {
      open: true,
      onOpenChange,
      onEditRound,
      onCreateRound,
      onFlowOpened,
      ...props,
    }),
  )
  await flush()
  return { onOpenChange, onEditRound, onCreateRound, onFlowOpened }
}

beforeEach(() => {
  localStorage.clear()
  useFlowStore.setState({ flows: [], selected: 0, rounds: [] })
  for (const fn of [...Object.values(flowsClient), ...Object.values(roundsClient)]) fn.mockReset()
  flowsClient.listSavedFlows.mockResolvedValue([])
  roundsClient.listSavedRounds.mockResolvedValue([])
})

afterEach(() => {
  cleanup()
  resetFlowAccountStatus()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("FlowHistoryDialog — Rounds tab", () => {
  it("shows the empty state when no rounds are recorded", async () => {
    await renderDialog()
    expect(bodyText()).toContain("Debate Round History")
    expect(bodyText()).toContain("No rounds recorded")
    expect(buttonByText("Save all rounds")).toBeUndefined()
  })

  it("lists rounds newest first with formatted debaters, schools, judges and flow chips", async () => {
    const flows = [makeFlow(1, "AC"), makeFlow(2, "", { speechNumber: 3 })]
    seed(flows, [
      makeRound(10, { tournamentName: "Older", timestamp: NOW - 1000, flowIds: [1, 2] }),
      makeRound(11, { tournamentName: "Newer", timestamp: NOW }),
    ])
    await renderDialog()
    const text = bodyText()
    expect(text.indexOf("Newer")).toBeLessThan(text.indexOf("Older"))
    expect(text).toContain("alice (Lynbrook), bob (Lynbrook)")
    expect(text).toContain("carol (Monta Vista)")
    expect(text).toContain("judy")
    expect(text).toContain("Speech 3")
    expect(byTitle("Open AC")).not.toBeNull()
  })

  it("lets a debater grade each judge on a round without loading the round", async () => {
    seed([], [
      makeRound(11, {
        judges: ["judy@x.com", "pat@x.com"],
        judgeGrades: { "judy@x.com": { scores: { flowing: 5, decision: 4, feedback: 2 }, updatedAt: 1 } },
      }),
    ])
    await renderDialog()
    expect(bodyText()).toContain("judy")
    expect(bodyText()).toContain("pat")
    expect(bodyText()).toContain("Flowing 5 · Decision 4 · Feedback 2")
    expect(bodyText()).toContain("11/15")
    expect(bodyText()).toContain("Strong")
    const gradeJudy = [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Grade judge judy")
    expect(gradeJudy).toBeTruthy()
    await click(gradeJudy)
    expect(document.querySelector('[data-testid="judge-grade-dialog"]')!.textContent).toContain("grading judge judy")
    expect(bodyText()).toContain("Debate Round History")
  })

  it("filters rounds by tournament, debater, judge and flow name, case-insensitively", async () => {
    seed([makeFlow(1, "Kritik flow")], [
      makeRound(10, { tournamentName: "Glenbrooks", flowIds: [1] }),
      makeRound(11, {
        tournamentName: "TOC",
        roundLevel: "Finals",
        debaters: { aff: ["zed@x.com", ""], neg: ["yan@x.com", ""] },
        schools: undefined,
        judges: ["quinn@x.com"],
      }),
    ])
    await renderDialog()
    const search = document.querySelector('input[placeholder^="Search rounds"]')!

    await typeInto(search, "glen")
    expect(bodyText()).toContain("Glenbrooks")
    expect(bodyText()).not.toContain("TOC")

    await typeInto(search, "QUINN")
    expect(bodyText()).toContain("TOC")
    expect(bodyText()).not.toContain("Glenbrooks")

    await typeInto(search, "finals")
    expect(bodyText()).toContain("TOC")

    await typeInto(search, "zed")
    expect(bodyText()).toContain("TOC")

    await typeInto(search, "kritik")
    expect(bodyText()).toContain("Glenbrooks")
    expect(bodyText()).not.toContain("TOC")

    await typeInto(search, "no-such-thing")
    expect(bodyText()).toContain("No rounds recorded")
  })

  it("clicking a round archives every other flow, selects the round's first flow and closes", async () => {
    seed([makeFlow(1, "Other"), makeFlow(2, "Mine A"), makeFlow(3, "Mine B")], [makeRound(10, { flowIds: [2, 3] })])
    const { onOpenChange, onFlowOpened } = await renderDialog()
    await click(document.querySelector(".cursor-pointer"))
    const { flows, selected } = useFlowStore.getState()
    expect(flows.map((f) => f.archived)).toEqual([true, false, false])
    expect(selected).toBe(1)
    expect(onFlowOpened).toHaveBeenCalled()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("clicking a round with no local flows archives everything but stays open", async () => {
    seed([makeFlow(1, "Other")], [makeRound(10, { flowIds: [99] })])
    const { onOpenChange } = await renderDialog()
    await click(document.querySelector(".cursor-pointer"))
    expect(useFlowStore.getState().flows[0].archived).toBe(true)
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it("opens a single flow chip without loading the whole round", async () => {
    seed([makeFlow(1, "Other"), makeFlow(2, "Chip")], [makeRound(10, { flowIds: [2] })])
    const { onOpenChange, onFlowOpened } = await renderDialog()
    await click(byTitle("Open Chip"))
    expect(useFlowStore.getState().selected).toBe(1)
    expect(useFlowStore.getState().flows[0].archived).toBeUndefined()
    expect(onFlowOpened).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("edit and create buttons hand off to the callbacks and close", async () => {
    seed([], [makeRound(10)])
    const { onOpenChange, onEditRound, onCreateRound } = await renderDialog()
    await click(byTitle("Edit round details"))
    expect(onEditRound).toHaveBeenCalledWith(10)
    await click(buttonByText("Create New Round"))
    expect(onCreateRound).toHaveBeenCalled()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("deletes a local round only after confirmation", async () => {
    seed([], [makeRound(10, { tournamentName: "Doomed" })])
    const confirmSpy = vi.fn(() => false)
    vi.stubGlobal("confirm", confirmSpy)
    await renderDialog()

    await click(byTitle("Delete this round from this browser"))
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('"Doomed — Octafinals"'))
    expect(bodyText()).toContain("Doomed")

    confirmSpy.mockReturnValue(true)
    await click(byTitle("Delete this round from this browser"))
    expect(bodyText()).not.toContain("Doomed")
    expect(JSON.parse(localStorage.getItem("rounds") ?? "[]")).toEqual([])
  })

  it("uses the bare round level in the delete prompt when there is no tournament name", async () => {
    seed([], [makeRound(10, { tournamentName: "" })])
    const confirmSpy = vi.fn(() => false)
    vi.stubGlobal("confirm", confirmSpy)
    await renderDialog()
    await click(byTitle("Delete this round from this browser"))
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('"Octafinals"'))
  })

  it("saves a single flow chip and shows the saved state", async () => {
    seed([makeFlow(2, "Chip")], [makeRound(10, { flowIds: [2] })])
    flowsClient.saveFlowToAccount.mockResolvedValue({ conflict: false, summary: { clientId: 2, label: "Chip", updatedAt: ISO } })
    await renderDialog()
    await click(byTitle("Save this flow to your account"))
    expect(flowsClient.saveFlowToAccount).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }), {
      baseUpdatedAt: null,
      force: false,
    })
    expect(byTitle("Saved to your account")).not.toBeNull()
  })

  it("marks a flow chip conflicting, then force-saves it on the next click", async () => {
    seed([makeFlow(2, "Chip")], [makeRound(10, { flowIds: [2] })])
    flowsClient.saveFlowToAccount.mockResolvedValueOnce({ conflict: true, current: { clientId: 2, label: "Chip", updatedAt: ISO } })
    await renderDialog()
    await click(byTitle("Save this flow to your account"))
    const conflictTitle = "Saved from elsewhere since you last loaded it — click again to overwrite"
    const conflictChip = allByTitle(conflictTitle).find((el) => el.tagName === "BUTTON" && el.closest("span"))
    expect(conflictChip).toBeDefined()

    flowsClient.saveFlowToAccount.mockResolvedValueOnce({ conflict: false, summary: { clientId: 2, label: "Chip", updatedAt: ISO } })
    await click(conflictChip)
    expect(flowsClient.saveFlowToAccount).toHaveBeenLastCalledWith(expect.objectContaining({ id: 2 }), {
      baseUpdatedAt: null,
      force: true,
    })
  })

  it("shows an error icon when a flow save throws", async () => {
    seed([makeFlow(2, "Chip")], [makeRound(10, { flowIds: [2] })])
    flowsClient.saveFlowToAccount.mockRejectedValue(new Error("boom"))
    await renderDialog()
    await click(byTitle("Save this flow to your account"))
    expect(document.querySelector("span .text-destructive")).not.toBeNull()
  })

  it("saves a round together with its local flows", async () => {
    seed([makeFlow(2, "Chip")], [makeRound(10, { flowIds: [2] })])
    flowsClient.saveFlowToAccount.mockResolvedValue({ conflict: false, summary: { clientId: 2, label: "Chip", updatedAt: ISO } })
    roundsClient.saveRoundToAccount.mockResolvedValue({ conflict: false, summary: { clientId: 10, label: "R", updatedAt: ISO } })
    await renderDialog()
    await click(byTitle("Save this round (and its flows) to your account"))
    expect(flowsClient.saveFlowToAccount).toHaveBeenCalledTimes(1)
    expect(roundsClient.saveRoundToAccount).toHaveBeenCalledWith(expect.objectContaining({ id: 10 }), {
      baseUpdatedAt: null,
      force: false,
    })
    expect(allByTitle("Saved to your account").length).toBe(2)
  })

  it("flags a round conflict, force-saves on retry, and reports a thrown save as an error", async () => {
    seed([], [makeRound(10)])
    roundsClient.saveRoundToAccount.mockResolvedValueOnce({ conflict: true, current: { clientId: 10, label: "R", updatedAt: ISO } })
    await renderDialog()
    await click(byTitle("Save this round (and its flows) to your account"))
    const conflictTitle = "Saved from elsewhere since you last loaded it — click again to overwrite"
    expect(byTitle(conflictTitle)).not.toBeNull()

    roundsClient.saveRoundToAccount.mockRejectedValueOnce(new Error("down"))
    await click(byTitle(conflictTitle))
    expect(roundsClient.saveRoundToAccount).toHaveBeenLastCalledWith(expect.objectContaining({ id: 10 }), {
      baseUpdatedAt: null,
      force: true,
    })
    expect(document.querySelector("button .text-destructive")).not.toBeNull()
  })

  it("'Save all rounds' saves each shared flow once, reports the count, and skips clean items next time", async () => {
    seed([makeFlow(1, "A"), makeFlow(2, "B")], [makeRound(10, { flowIds: [1, 2] }), makeRound(11, { flowIds: [2] })])
    flowsClient.saveFlowToAccount.mockImplementation(async (flow: Flow) => ({
      conflict: false,
      summary: { clientId: flow.id, label: flow.content, updatedAt: ISO },
    }))
    roundsClient.saveRoundToAccount.mockImplementation(async (round: Round) => ({
      conflict: false,
      summary: { clientId: round.id, label: "R", updatedAt: ISO },
    }))
    await renderDialog()
    await click(buttonByText("Save all rounds"))
    await flush()
    expect(flowsClient.saveFlowToAccount).toHaveBeenCalledTimes(2)
    expect(roundsClient.saveRoundToAccount).toHaveBeenCalledTimes(2)
    expect(bodyText()).toContain("Saved 2 rounds.")

    await click(buttonByText("Save all rounds"))
    await flush()
    // Nothing changed since the first pass, so nothing is PUT again.
    expect(flowsClient.saveFlowToAccount).toHaveBeenCalledTimes(2)
    expect(roundsClient.saveRoundToAccount).toHaveBeenCalledTimes(2)
    expect(bodyText()).toContain("Saved 2 rounds.")
  })

  it("'Save all rounds' counts conflicts and errors as failures", async () => {
    seed([], [makeRound(10), makeRound(11), makeRound(12)])
    roundsClient.saveRoundToAccount.mockImplementation(async (round: Round) => {
      if (round.id === 10) return { conflict: true, current: { clientId: 10, label: "R", updatedAt: ISO } }
      if (round.id === 11) throw new Error("nope")
      return { conflict: false, summary: { clientId: round.id, label: "R", updatedAt: ISO } }
    })
    await renderDialog()
    await click(buttonByText("Save all rounds"))
    await flush()
    expect(bodyText()).toContain("Saved 1, 2 failed.")
  })

  it("'Save flows not in a round' saves only unreferenced flows and summarises", async () => {
    seed([makeFlow(1, "In round"), makeFlow(2, "Loose"), makeFlow(3, "Loose 2")], [makeRound(10, { flowIds: [1] })])
    flowsClient.saveFlowToAccount.mockImplementation(async (flow: Flow) =>
      flow.id === 3
        ? { conflict: true, current: { clientId: 3, label: "x", updatedAt: ISO } }
        : { conflict: false, summary: { clientId: flow.id, label: flow.content, updatedAt: ISO } },
    )
    await renderDialog()
    const btn = buttonByText("Save flows not in a round")!
    expect(btn.textContent).toContain("(2)")
    await click(btn)
    await flush()
    expect(flowsClient.saveFlowToAccount.mock.calls.map((c) => (c[0] as Flow).id).sort()).toEqual([2, 3])
    expect(bodyText()).toContain("Saved 1, 1 failed.")
  })

  it("'Save flows not in a round' skips already-saved flows and reports a full success", async () => {
    seed([makeFlow(2, "Loose")], [])
    flowsClient.saveFlowToAccount.mockResolvedValue({ conflict: false, summary: { clientId: 2, label: "Loose", updatedAt: ISO } })
    await renderDialog()
    await click(buttonByText("Save flows not in a round"))
    await flush()
    expect(bodyText()).toContain("Saved 1 flow.")
    await click(buttonByText("Save flows not in a round"))
    await flush()
    expect(flowsClient.saveFlowToAccount).toHaveBeenCalledTimes(1)
    expect(bodyText()).toContain("Saved 1 flow.")
  })

  it("'Save flows not in a round' reports a thrown save as failed", async () => {
    seed([makeFlow(2, "Loose")], [])
    flowsClient.saveFlowToAccount.mockRejectedValue(new Error("x"))
    await renderDialog()
    await click(buttonByText("Save flows not in a round"))
    await flush()
    expect(bodyText()).toContain("Saved 0, 1 failed.")
  })
})

describe("FlowHistoryDialog — Saved to account tab", () => {
  it("shows the signed-out message when the account lists resolve to null", async () => {
    flowsClient.listSavedFlows.mockResolvedValue(null)
    roundsClient.listSavedRounds.mockResolvedValue(null)
    await renderDialog()
    await click(buttonByText("Saved to account"))
    expect(bodyText()).toContain("Sign in to save flows to your account")
  })

  it("shows load errors for flows and rounds", async () => {
    flowsClient.listSavedFlows.mockRejectedValue(new Error("Flows exploded"))
    roundsClient.listSavedRounds.mockRejectedValue("not an error")
    await renderDialog()
    await click(buttonByText("Saved to account"))
    expect(bodyText()).toContain("Flows exploded")
  })

  it("shows the round list error under a loaded flow list, and the generic flow message for non-Errors", async () => {
    flowsClient.listSavedFlows.mockResolvedValue([])
    roundsClient.listSavedRounds.mockRejectedValue(new Error("Rounds exploded"))
    await renderDialog()
    await click(buttonByText("Saved to account"))
    expect(bodyText()).toContain("No flows saved to your account yet")
    expect(bodyText()).toContain("Rounds exploded")
    cleanup()

    flowsClient.listSavedFlows.mockRejectedValue("weird")
    await renderDialog()
    await click(buttonByText("Saved to account"))
    expect(bodyText()).toContain("Failed to load your saved flows.")
  })

  it("lists saved flows (badging ones saved via a local round) and saved rounds", async () => {
    seed([], [makeRound(10, { flowIds: [5] })])
    flowsClient.listSavedFlows.mockResolvedValue([
      { clientId: 5, label: "Round flow", updatedAt: ISO },
      { clientId: 6, label: "Loose flow", updatedAt: ISO },
    ])
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 10, label: "Saved round", updatedAt: ISO }])
    await renderDialog()
    await click(buttonByText("Saved to account"))
    const text = bodyText()
    expect(text).toContain("Round flow")
    expect(text).toContain("Loose flow")
    expect(text).toContain("Saved round")
    expect(document.querySelectorAll('[title^="Saved as part of"]').length).toBe(1)
  })

  it("filters saved flows and rounds by the search box, matching a flow's local round too", async () => {
    seed([], [makeRound(10, { tournamentName: "Glenbrooks", flowIds: [5] })])
    flowsClient.listSavedFlows.mockResolvedValue([
      { clientId: 5, label: "Round flow", updatedAt: ISO },
      { clientId: 6, label: "Loose flow", updatedAt: ISO },
    ])
    roundsClient.listSavedRounds.mockResolvedValue([
      { clientId: 10, label: "Glenbrooks Octafinals", updatedAt: ISO },
      { clientId: 11, label: "Harvard Doubles", updatedAt: ISO },
    ])
    await renderDialog()
    await click(buttonByText("Saved to account"))
    const search = document.querySelector('input[aria-label="Search saved flows and rounds"]')
    expect(search).not.toBeNull()

    await typeInto(search, "glenbrooks")
    let text = bodyText()
    expect(text).toContain("Round flow")
    expect(text).not.toContain("Loose flow")
    expect(text).toContain("Glenbrooks Octafinals")
    expect(text).not.toContain("Harvard Doubles")

    await typeInto(search, "loose")
    text = bodyText()
    expect(text).toContain("Loose flow")
    expect(text).not.toContain("Round flow")
    expect(text).toContain('No saved rounds match "loose"')

    await typeInto(search, "zzz")
    expect(bodyText()).toContain('No saved flows match "zzz"')
    expect(bodyText()).not.toContain("No flows saved to your account yet")

    await typeInto(search, "")
    text = bodyText()
    expect(text).toContain("Round flow")
    expect(text).toContain("Loose flow")
    expect(text).toContain("Harvard Doubles")
  })

  it("hides the saved-items search while signed out and keeps the empty state when nothing is saved", async () => {
    flowsClient.listSavedFlows.mockResolvedValue(null)
    roundsClient.listSavedRounds.mockResolvedValue(null)
    await renderDialog()
    await click(buttonByText("Saved to account"))
    expect(document.querySelector('input[aria-label="Search saved flows and rounds"]')).toBeNull()
    cleanup()

    flowsClient.listSavedFlows.mockResolvedValue([])
    roundsClient.listSavedRounds.mockResolvedValue([])
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await typeInto(document.querySelector('input[aria-label="Search saved flows and rounds"]'), "anything")
    expect(bodyText()).toContain("No flows saved to your account yet")
    expect(bodyText()).toContain("No rounds saved to your account yet")
  })

  it("shows the empty saved-rounds state", async () => {
    await renderDialog()
    await click(buttonByText("Saved to account"))
    expect(bodyText()).toContain("No rounds saved to your account yet")
  })

  it("loads a cloud flow: replaces a same-id local flow and selects it", async () => {
    seed([makeFlow(1, "One"), makeFlow(5, "Stale")], [])
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 5, label: "Fresh", updatedAt: ISO }])
    flowsClient.fetchSavedFlow.mockResolvedValue(makeFlow(5, "Fresh"))
    const { onOpenChange, onFlowOpened } = await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Load into this browser"))
    const state = useFlowStore.getState()
    expect(state.flows.map((f) => f.content)).toEqual(["One", "Fresh"])
    expect(state.selected).toBe(1)
    expect(onFlowOpened).toHaveBeenCalled()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("loads a cloud flow that isn't local by appending it", async () => {
    seed([makeFlow(1, "One")], [])
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 7, label: "New", updatedAt: ISO }])
    flowsClient.fetchSavedFlow.mockResolvedValue(makeFlow(7, "New"))
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Load into this browser"))
    expect(useFlowStore.getState().flows.map((f) => f.id)).toEqual([1, 7])
    expect(useFlowStore.getState().selected).toBe(1)
  })

  it("keeps the dialog open when a cloud flow is missing or fails to load", async () => {
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 7, label: "Gone", updatedAt: ISO }])
    flowsClient.fetchSavedFlow.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("x"))
    const { onOpenChange } = await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Load into this browser"))
    await click(byTitle("Load into this browser"))
    expect(flowsClient.fetchSavedFlow).toHaveBeenCalledTimes(2)
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(useFlowStore.getState().flows).toEqual([])
  })

  it("says why a cloud flow wouldn't open, and clears the line on a successful retry", async () => {
    const damaged = "This saved flow is damaged and can't be opened. You can remove it from your account."
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 7, label: "Broken", updatedAt: ISO }])
    flowsClient.fetchSavedFlow
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error(damaged))
      .mockResolvedValueOnce(makeFlow(7, "Fixed"))
    const { onOpenChange } = await renderDialog()
    await click(buttonByText("Saved to account"))
    const alertText = () => document.querySelector('[role="alert"]')?.textContent
    await click(byTitle("Load into this browser"))
    expect(alertText()).toMatch(/^This flow is no longer in your account\./)
    await click(byTitle("Load into this browser"))
    expect(alertText()).toBe(damaged)
    await click(byTitle("Load into this browser"))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(useFlowStore.getState().flows.map((f) => f.id)).toEqual([7])
  })

  it("doesn't mark the local save chip as failed when a cloud load fails", async () => {
    seed([makeFlow(7, "Local")], [makeRound(10, { flowIds: [7] })])
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 7, label: "Local", updatedAt: ISO }])
    flowsClient.fetchSavedFlow.mockRejectedValue(new Error("Failed to load this saved flow."))
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Load into this browser"))
    expect(bodyText()).toContain("Failed to load this saved flow.")
    await click(buttonByText("Rounds"))
    expect(document.querySelector('[role="alert"]')).toBeNull()
  })

  it("removes a cloud flow from the list, and keeps it listed when removal fails", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true))
    flowsClient.listSavedFlows.mockResolvedValue([
      { clientId: 7, label: "Remove me", updatedAt: ISO },
      { clientId: 8, label: "Sticky", updatedAt: ISO },
    ])
    flowsClient.deleteSavedFlow.mockImplementation(async (id: number) => {
      if (id === 8) throw new Error("x")
    })
    await renderDialog()
    await click(buttonByText("Saved to account"))
    const removeButtons = () => allByTitle("Remove from your account")
    await click(removeButtons()[0])
    expect(bodyText()).not.toContain("Remove me")
    await click(removeButtons()[0])
    expect(flowsClient.deleteSavedFlow).toHaveBeenCalledWith(8)
    expect(bodyText()).toContain("Sticky")
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      "Couldn't remove this flow from your account. Try again.",
    )
  })

  it("asks before removing a cloud flow and leaves it alone when cancelled", async () => {
    const confirmSpy = vi.fn(() => false)
    vi.stubGlobal("confirm", confirmSpy)
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 7, label: "Keep me", updatedAt: ISO }])
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Remove from your account"))
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('Remove "Keep me" from your account?'))
    expect(flowsClient.deleteSavedFlow).not.toHaveBeenCalled()
    expect(bodyText()).toContain("Keep me")
  })

  it("names the saved rounds that use a cloud flow before removing it", async () => {
    const confirmSpy = vi.fn(() => true)
    vi.stubGlobal("confirm", confirmSpy)
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 7, label: "1AC", updatedAt: ISO }])
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "TOC Finals", updatedAt: ISO }])
    roundsClient.listSavedRoundsUsingFlow.mockResolvedValue([{ clientId: 20, label: "TOC Finals", updatedAt: ISO }])
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Remove from your account"))
    expect(roundsClient.listSavedRoundsUsingFlow).toHaveBeenCalledWith(7)
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('1 saved round uses this flow: "TOC Finals".'))
    expect(flowsClient.deleteSavedFlow).toHaveBeenCalledWith(7)
  })

  it("falls back to the plain prompt when the rounds check fails, and skips it with no saved rounds", async () => {
    const confirmSpy = vi.fn(() => false)
    vi.stubGlobal("confirm", confirmSpy)
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 7, label: "1AC", updatedAt: ISO }])
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "TOC Finals", updatedAt: ISO }])
    roundsClient.listSavedRoundsUsingFlow.mockRejectedValue(new Error("offline"))
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Remove from your account"))
    expect(confirmSpy).toHaveBeenLastCalledWith(
      'Remove "1AC" from your account? The copy in this browser is not affected.',
    )
    expect(flowsClient.deleteSavedFlow).not.toHaveBeenCalled()

    cleanup()
    roundsClient.listSavedRounds.mockResolvedValue([])
    roundsClient.listSavedRoundsUsingFlow.mockClear()
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Remove from your account"))
    expect(roundsClient.listSavedRoundsUsingFlow).not.toHaveBeenCalled()
  })

  it("names each saved item in its load and remove buttons", async () => {
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 7, label: "1AC Heg", updatedAt: ISO }])
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "TOC Finals", updatedAt: ISO }])
    await renderDialog()
    await click(buttonByText("Saved to account"))
    const labels = [...document.querySelectorAll("button[aria-label]")].map((b) => b.getAttribute("aria-label"))
    expect(labels).toEqual(
      expect.arrayContaining([
        'Load "1AC Heg" into this browser',
        'Remove "1AC Heg" from your account',
        'Load "TOC Finals" into this browser',
        'Remove "TOC Finals" from your account',
      ]),
    )
  })

  it("counts saved flows and rounds, and shows 'N of M' while searching", async () => {
    flowsClient.listSavedFlows.mockResolvedValue([
      { clientId: 1, label: "Aff flow", updatedAt: ISO },
      { clientId: 2, label: "Neg flow", updatedAt: ISO },
    ])
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "Neg round", updatedAt: ISO }])
    await renderDialog()
    await click(buttonByText("Saved to account"))
    const count = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.textContent
    expect(count("saved-flows-count")).toBe("· 2")
    expect(count("saved-rounds-count")).toBe("· 1")
    await typeInto(document.querySelector('input[aria-label="Search saved flows and rounds"]'), "aff")
    expect(count("saved-flows-count")).toBe("· 1 of 2")
    expect(count("saved-rounds-count")).toBe("· 0 of 1")
  })

  it("hides the counts when nothing is saved", async () => {
    await renderDialog()
    await click(buttonByText("Saved to account"))
    expect(document.querySelector('[data-testid="saved-flows-count"]')).toBeNull()
    expect(document.querySelector('[data-testid="saved-rounds-count"]')).toBeNull()
  })

  it("sorts saved flows and rounds newest first by default, then oldest first or by name", async () => {
    flowsClient.listSavedFlows.mockResolvedValue([
      { clientId: 1, label: "Bravo flow", updatedAt: "2026-01-02T00:00:00.000Z" },
      { clientId: 2, label: "Alpha flow", updatedAt: "2026-01-01T00:00:00.000Z" },
      { clientId: 3, label: "Charlie flow", updatedAt: "2026-01-03T00:00:00.000Z" },
    ])
    roundsClient.listSavedRounds.mockResolvedValue([
      { clientId: 20, label: "Zulu round", updatedAt: "2026-01-01T00:00:00.000Z" },
      { clientId: 21, label: "Yankee round", updatedAt: "2026-01-05T00:00:00.000Z" },
    ])
    await renderDialog()
    await click(buttonByText("Saved to account"))
    const order = (names: string[]) => {
      const text = bodyText()
      return [...names].sort((a, b) => text.indexOf(a) - text.indexOf(b))
    }
    const flowNames = ["Alpha flow", "Bravo flow", "Charlie flow"]
    const roundNames = ["Yankee round", "Zulu round"]
    expect(order(flowNames)).toEqual(["Charlie flow", "Bravo flow", "Alpha flow"])
    expect(order(roundNames)).toEqual(["Yankee round", "Zulu round"])

    const select = document.querySelector('select[aria-label="Sort saved flows and rounds"]') as HTMLSelectElement
    await changeSelect(select, "oldest")
    expect(order(flowNames)).toEqual(["Alpha flow", "Bravo flow", "Charlie flow"])
    expect(order(roundNames)).toEqual(["Zulu round", "Yankee round"])

    await changeSelect(select, "name")
    expect(order(flowNames)).toEqual(["Alpha flow", "Bravo flow", "Charlie flow"])
    expect(order(roundNames)).toEqual(["Yankee round", "Zulu round"])
  })

  it("opens in the saved sort and remembers a new choice in the synced preferences", async () => {
    localStorage.setItem(
      "savedListSortPreferences",
      JSON.stringify([{ id: "flow-history-saved", sort: "name", updatedAt: 1 }]),
    )
    flowsClient.listSavedFlows.mockResolvedValue([
      { clientId: 1, label: "Bravo flow", updatedAt: "2026-01-03T00:00:00.000Z" },
      { clientId: 2, label: "Alpha flow", updatedAt: "2026-01-01T00:00:00.000Z" },
    ])
    await renderDialog()
    await click(buttonByText("Saved to account"))
    const select = document.querySelector('select[aria-label="Sort saved flows and rounds"]') as HTMLSelectElement
    expect(select.value).toBe("name")
    expect(bodyText().indexOf("Alpha flow")).toBeLessThan(bodyText().indexOf("Bravo flow"))

    await changeSelect(select, "oldest")
    const stored = JSON.parse(localStorage.getItem("savedListSortPreferences") ?? "[]")
    expect(stored).toEqual([expect.objectContaining({ id: "flow-history-saved", sort: "oldest" })])
  })

  it("follows a sort changed in another tab or by an account merge while open", async () => {
    flowsClient.listSavedFlows.mockResolvedValue([
      { clientId: 1, label: "Bravo flow", updatedAt: "2026-01-03T00:00:00.000Z" },
      { clientId: 2, label: "Alpha flow", updatedAt: "2026-01-01T00:00:00.000Z" },
    ])
    await renderDialog()
    await click(buttonByText("Saved to account"))
    const select = document.querySelector('select[aria-label="Sort saved flows and rounds"]') as HTMLSelectElement
    expect(select.value).toBe("newest")

    await act(async () => {
      localStorage.setItem(
        "savedListSortPreferences",
        JSON.stringify([{ id: "flow-history-saved", sort: "oldest", updatedAt: 2 }]),
      )
      window.dispatchEvent(new StorageEvent("storage", { key: "savedListSortPreferences" }))
    })
    await flush()
    expect(select.value).toBe("oldest")
    expect(bodyText().indexOf("Alpha flow")).toBeLessThan(bodyText().indexOf("Bravo flow"))
  })

  it("falls back to newest first when the saved sort is unreadable", async () => {
    localStorage.setItem("savedListSortPreferences", "{not json")
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 1, label: "Bravo flow", updatedAt: ISO }])
    await renderDialog()
    await click(buttonByText("Saved to account"))
    const select = document.querySelector('select[aria-label="Sort saved flows and rounds"]') as HTMLSelectElement
    expect(select.value).toBe("newest")
  })

  it("loads a cloud round, fetching its missing flows, and opens its first flow", async () => {
    seed([makeFlow(1, "Local")], [])
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "Cloud round", updatedAt: ISO }])
    roundsClient.fetchSavedRound.mockResolvedValue(makeRound(20, { flowIds: [1, 2, 3] }))
    flowsClient.fetchSavedFlow.mockImplementation(async (id: number) => (id === 2 ? makeFlow(2, "Fetched") : null))
    const { onOpenChange } = await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Load into this browser"))
    const state = useFlowStore.getState()
    expect(state.flows.map((f) => [f.id, f.archived])).toEqual([
      [1, false],
      [2, false],
    ])
    expect(state.rounds.map((r) => r.id)).toEqual([20])
    expect(JSON.parse(localStorage.getItem("rounds")!)[0].id).toBe(20)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("loading a cloud round replaces the same-id local round", async () => {
    seed([makeFlow(1, "Local")], [makeRound(20, { tournamentName: "Old name", flowIds: [1] })])
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "Cloud round", updatedAt: ISO }])
    roundsClient.fetchSavedRound.mockResolvedValue(makeRound(20, { tournamentName: "New name", flowIds: [1] }))
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Load into this browser"))
    expect(flowsClient.fetchSavedFlow).not.toHaveBeenCalled()
    expect(useFlowStore.getState().rounds.map((r) => r.tournamentName)).toEqual(["New name"])
  })

  it("leaves everything alone when a cloud round is missing or throws", async () => {
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "Cloud round", updatedAt: ISO }])
    roundsClient.fetchSavedRound.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("x"))
    const { onOpenChange } = await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Load into this browser"))
    await click(byTitle("Load into this browser"))
    expect(roundsClient.fetchSavedRound).toHaveBeenCalledTimes(2)
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it("says why a cloud round wouldn't open", async () => {
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "Cloud round", updatedAt: ISO }])
    roundsClient.fetchSavedRound
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error("This saved round is damaged and can't be opened."))
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Load into this browser"))
    expect(bodyText()).toContain("This round is no longer in your account.")
    await click(byTitle("Load into this browser"))
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      "This saved round is damaged and can't be opened.",
    )
  })

  it("opens a cloud round even when one of its saved flows fails to load", async () => {
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "Cloud round", updatedAt: ISO }])
    roundsClient.fetchSavedRound.mockResolvedValue(makeRound(20, { flowIds: [1, 2] }))
    flowsClient.fetchSavedFlow.mockImplementation(async (id: number) => {
      if (id === 1) throw new Error("This saved flow is damaged and can't be opened.")
      return makeFlow(id, "Good flow")
    })
    const { onOpenChange } = await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Load into this browser"))
    expect(useFlowStore.getState().flows.map((f) => f.id)).toEqual([2])
    expect(useFlowStore.getState().rounds.map((r) => r.id)).toEqual([20])
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("removes a cloud round, and keeps it when removal fails", async () => {
    const confirmSpy = vi.fn(() => true)
    vi.stubGlobal("confirm", confirmSpy)
    roundsClient.listSavedRounds.mockResolvedValue([
      { clientId: 20, label: "Bye round", updatedAt: ISO },
      { clientId: 21, label: "Stay round", updatedAt: ISO },
    ])
    roundsClient.deleteSavedRound.mockImplementation(async (id: number) => {
      if (id === 21) throw new Error("x")
    })
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(allByTitle("Remove from your account")[0])
    expect(document.querySelectorAll('[title="Remove from your account"]')).toHaveLength(1)
    expect(document.querySelector('[data-testid="saved-round-removed-notice"]')?.textContent).toBe(
      'Removed "Bye round" from your account.',
    )
    await click(allByTitle("Remove from your account")[0])
    expect(roundsClient.deleteSavedRound).toHaveBeenCalledWith(21, undefined, { withFlows: false })
    expect(bodyText()).toContain("Stay round")
    expect(bodyText()).toContain("Couldn't remove this round from your account. Try again.")
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining("The copy in this browser is not affected"))
    // No saved flows in the account: no second prompt, no round fetch.
    expect(confirmSpy).toHaveBeenCalledTimes(2)
    expect(roundsClient.fetchSavedRound).not.toHaveBeenCalled()
  })

  it("asks to remove a saved round's saved flows too, and drops them from the Flows list", async () => {
    const confirmSpy = vi.fn(() => true)
    vi.stubGlobal("confirm", confirmSpy)
    flowsClient.listSavedFlows.mockResolvedValue([
      { clientId: 1, label: "AC flow", updatedAt: ISO },
      { clientId: 2, label: "NC flow", updatedAt: ISO },
      { clientId: 9, label: "Other flow", updatedAt: ISO },
    ])
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "Bye round", updatedAt: ISO }])
    roundsClient.fetchSavedRound.mockResolvedValue(makeRound(20, { flowIds: [1, 2, 3] }))
    roundsClient.deleteSavedRound.mockResolvedValue({ removedFlowIds: [1], keptFlowIds: [2], flowsUnreadable: false })
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byLabel('Remove "Bye round" from your account'))
    expect(confirmSpy).toHaveBeenNthCalledWith(2, expect.stringContaining("Also remove its 2 saved flows"))
    expect(roundsClient.deleteSavedRound).toHaveBeenCalledWith(20, undefined, { withFlows: true })
    expect(bodyText()).not.toContain("AC flow")
    expect(bodyText()).toContain("NC flow")
    expect(bodyText()).toContain("Other flow")
    expect(document.querySelector('[data-testid="saved-round-removed-notice"]')?.textContent).toBe(
      'Removed "Bye round" and 1 flow from your account. Kept 1 flow another saved round uses.',
    )
  })

  it("removes only the round when the flows prompt is cancelled", async () => {
    const confirmSpy = vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(false)
    vi.stubGlobal("confirm", confirmSpy)
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 1, label: "AC flow", updatedAt: ISO }])
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "Bye round", updatedAt: ISO }])
    roundsClient.fetchSavedRound.mockResolvedValue(makeRound(20, { flowIds: [1] }))
    roundsClient.deleteSavedRound.mockResolvedValue({ removedFlowIds: [], keptFlowIds: [], flowsUnreadable: false })
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byLabel('Remove "Bye round" from your account'))
    expect(confirmSpy).toHaveBeenNthCalledWith(2, expect.stringContaining("Also remove its saved flow from"))
    expect(roundsClient.deleteSavedRound).toHaveBeenCalledWith(20, undefined, { withFlows: false })
    expect(bodyText()).toContain("AC flow")
    expect(document.querySelector('[data-testid="saved-round-removed-notice"]')?.textContent).toBe(
      'Removed "Bye round" from your account. Its saved flows are still there.',
    )
  })

  it("removes a saved round on its own when it can't be read to count its flows", async () => {
    const confirmSpy = vi.fn(() => true)
    vi.stubGlobal("confirm", confirmSpy)
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 1, label: "AC flow", updatedAt: ISO }])
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "Broken round", updatedAt: ISO }])
    roundsClient.fetchSavedRound.mockRejectedValue(new Error("This saved round is damaged and can't be opened."))
    roundsClient.deleteSavedRound.mockResolvedValue({ removedFlowIds: [], keptFlowIds: [], flowsUnreadable: false })
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byLabel('Remove "Broken round" from your account'))
    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(roundsClient.deleteSavedRound).toHaveBeenCalledWith(20, undefined, { withFlows: false })
    expect(bodyText()).toContain("AC flow")
  })

  it("asks before removing a cloud round and leaves it alone when cancelled", async () => {
    vi.stubGlobal("confirm", vi.fn(() => false))
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "Keep round", updatedAt: ISO }])
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Remove from your account"))
    expect(roundsClient.deleteSavedRound).not.toHaveBeenCalled()
    expect(bodyText()).toContain("Keep round")
  })

  it("uses the known cloud updatedAt as the save baseline after visiting the cloud tab", async () => {
    seed([makeFlow(2, "Chip")], [makeRound(10, { flowIds: [2] })])
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 2, label: "Chip", updatedAt: "2025-01-01T00:00:00.000Z" }])
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 10, label: "R", updatedAt: "2025-02-02T00:00:00.000Z" }])
    flowsClient.saveFlowToAccount.mockResolvedValue({ conflict: false, summary: { clientId: 2, label: "Chip", updatedAt: ISO } })
    roundsClient.saveRoundToAccount.mockResolvedValue({ conflict: false, summary: { clientId: 10, label: "R", updatedAt: ISO } })
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(buttonByText("Rounds"))
    await click(byTitle("Save this round (and its flows) to your account"))
    expect(flowsClient.saveFlowToAccount).toHaveBeenCalledWith(expect.anything(), {
      baseUpdatedAt: "2025-01-01T00:00:00.000Z",
      force: false,
    })
    expect(roundsClient.saveRoundToAccount).toHaveBeenCalledWith(expect.anything(), {
      baseUpdatedAt: "2025-02-02T00:00:00.000Z",
      force: false,
    })
  })
})

describe("FlowHistoryDialog — alongside auto-save", () => {
  const OLD = "2025-01-01T00:00:00.000Z"
  const NEW = "2025-01-01T00:00:09.000Z"

  it("saves on top of a version auto-save confirmed after the list was loaded", async () => {
    const flow = makeFlow(2, "Chip")
    const round = makeRound(10, { flowIds: [2] })
    seed([flow], [round])
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 2, label: "Chip", updatedAt: OLD }])
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 10, label: "R", updatedAt: OLD }])
    flowsClient.saveFlowToAccount.mockResolvedValue({ conflict: false, summary: { clientId: 2, label: "Chip", updatedAt: ISO } })
    roundsClient.saveRoundToAccount.mockResolvedValue({ conflict: false, summary: { clientId: 10, label: "R", updatedAt: ISO } })
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(buttonByText("Rounds"))
    recordFlowSavedToAccount(flow, NEW)
    recordRoundSavedToAccount(round, NEW)
    await click(byTitle("Save this round (and its flows) to your account"))
    const base = { baseUpdatedAt: NEW, force: false }
    expect(flowsClient.saveFlowToAccount).toHaveBeenCalledWith(expect.anything(), base)
    expect(roundsClient.saveRoundToAccount).toHaveBeenCalledWith(expect.anything(), base)
  })

  it("marks a removed round and its removed flows, so an edit doesn't put them back", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true))
    const [gone, kept] = [makeFlow(1, "AC"), makeFlow(2, "NC")]
    const round = makeRound(20, { flowIds: [1, 2] })
    seed([gone, kept], [round])
    for (const flow of [gone, kept]) recordFlowSavedToAccount(flow, ISO)
    recordRoundSavedToAccount(round, ISO)
    flowsClient.listSavedFlows.mockResolvedValue([1, 2].map((clientId) => ({ clientId, label: `F${clientId}`, updatedAt: ISO })))
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "Bye round", updatedAt: ISO }])
    roundsClient.fetchSavedRound.mockResolvedValue(round)
    roundsClient.deleteSavedRound.mockResolvedValue({ removedFlowIds: [1], keptFlowIds: [2], flowsUnreadable: false })
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byLabel('Remove "Bye round" from your account'))
    expect(getRoundAccountStatus(round)).toBe("removed")
    expect(getFlowAccountStatus(gone)).toBe("removed")
    expect(getFlowAccountStatus(kept)).toBe("saved")
  })

  it("marks a removed flow, but not one whose removal failed", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true))
    const flow = makeFlow(1, "AC")
    seed([flow], [])
    recordFlowSavedToAccount(flow, ISO)
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 1, label: "AC", updatedAt: ISO }])
    flowsClient.deleteSavedFlow.mockRejectedValueOnce(new Error("x")).mockResolvedValue(undefined)
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Remove from your account"))
    expect(getFlowAccountStatus(flow)).toBe("saved")
    await click(byTitle("Remove from your account"))
    expect(getFlowAccountStatus(flow)).toBe("removed")
  })

  it("'Save all rounds' saves a round again after it was removed from the account", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true))
    seed([], [makeRound(10)])
    const saved = { clientId: 10, label: "R", updatedAt: ISO }
    roundsClient.saveRoundToAccount.mockResolvedValue({ conflict: false, summary: saved })
    roundsClient.listSavedRounds.mockResolvedValue([saved])
    await renderDialog()
    await click(buttonByText("Save all rounds"))
    await click(buttonByText("Saved to account"))
    await click(byTitle("Remove from your account"))
    await click(buttonByText("Rounds"))
    await click(buttonByText("Save all rounds"))
    expect(roundsClient.saveRoundToAccount).toHaveBeenCalledTimes(2)
  })

  it("treats a round loaded from the account as saved at the listed version", async () => {
    seed([makeFlow(1, "Local")], [])
    const round = makeRound(20, { flowIds: [1] })
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "Cloud round", updatedAt: ISO }])
    roundsClient.fetchSavedRound.mockResolvedValue(round)
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Load into this browser"))
    const local = useFlowStore.getState().rounds[0]
    expect(getRoundAccountStatus(local)).toBe("saved")
    expect(getRoundAccountUpdatedAt(local)).toBe(ISO)
  })

  /** Runs a real auto-saver over the store's flows and answers what it sent. */
  async function autoSaveStoreFlows() {
    const save = vi.fn().mockResolvedValue({ conflict: false, summary: { clientId: 0, label: "", updatedAt: NEW } })
    const saver = createFlowAutoSaver({ save, getMode: () => "saved" })
    saver.schedule(useFlowStore.getState().flows)
    await saver.flush()
    saver.dispose()
    return save.mock.calls.map(([flow, opts]) => [flow.id, flow.content, opts.baseUpdatedAt])
  }

  it("auto-saves edits to a flow loaded from the account, but not the load itself", async () => {
    seed([makeFlow(1, "Local only")], [])
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 7, label: "AC", updatedAt: ISO }])
    flowsClient.fetchSavedFlow.mockResolvedValue(makeFlow(7, "AC"))
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Load into this browser"))
    expect(await autoSaveStoreFlows()).toEqual([])
    useFlowStore.getState().updateFlowById(7, () => ({ content: "AC edited here" }))
    expect(await autoSaveStoreFlows()).toEqual([[7, "AC edited here", ISO]])
  })

  it("opens a flow that was saved while archived un-archived, so its edits auto-save too", async () => {
    flowsClient.listSavedFlows.mockResolvedValue([{ clientId: 7, label: "AC", updatedAt: ISO }])
    flowsClient.fetchSavedFlow.mockResolvedValue(makeFlow(7, "AC", { archived: true }))
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Load into this browser"))
    expect(useFlowStore.getState().flows[0].archived).toBe(false)
    expect(await autoSaveStoreFlows()).toEqual([])
    useFlowStore.getState().updateFlowById(7, () => ({ content: "edited" }))
    expect(await autoSaveStoreFlows()).toEqual([[7, "edited", ISO]])
  })

  it("auto-saves edits to flows a loaded round brought in, not to a flow that was already here", async () => {
    seed([makeFlow(1, "Local, maybe different")], [])
    flowsClient.listSavedFlows.mockResolvedValue([1, 2, 3].map((clientId) => ({ clientId, label: `F${clientId}`, updatedAt: OLD })))
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "Cloud round", updatedAt: ISO }])
    roundsClient.fetchSavedRound.mockResolvedValue(makeRound(20, { flowIds: [1, 2, 3] }))
    flowsClient.fetchSavedFlow.mockImplementation(async (id: number) => makeFlow(id, `Fetched ${id}`, id === 3 ? { archived: true } : {}))
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byLabel('Load "Cloud round" into this browser'))
    expect(await autoSaveStoreFlows()).toEqual([])
    for (const id of [1, 2, 3]) useFlowStore.getState().updateFlowById(id, () => ({ content: `Edited ${id}` }))
    expect(await autoSaveStoreFlows()).toEqual([
      [2, "Edited 2", OLD],
      [3, "Edited 3", OLD],
    ])
  })

  it("records no version for a round's flow the saved flows list doesn't have", async () => {
    roundsClient.listSavedRounds.mockResolvedValue([{ clientId: 20, label: "Cloud round", updatedAt: ISO }])
    roundsClient.fetchSavedRound.mockResolvedValue(makeRound(20, { flowIds: [2] }))
    flowsClient.fetchSavedFlow.mockResolvedValue(makeFlow(2, "Fetched"))
    await renderDialog()
    await click(buttonByText("Saved to account"))
    await click(byTitle("Load into this browser"))
    expect(getFlowAccountStatus(useFlowStore.getState().flows[0])).toBe("unknown")
  })
})

describe("FlowHistoryDialog — History tab", () => {
  function seedHistory(entries: { id: string; label: string; flow: Flow }[]) {
    localStorage.setItem(
      "flow-history",
      JSON.stringify(entries.map((e, i) => ({ ...e, timestamp: NOW - i * 1000 }))),
    )
  }

  it("shows the empty history state", async () => {
    await renderDialog()
    await click(buttonByText("History"))
    expect(bodyText()).toContain("No history yet")
  })

  it("restores a history entry as a new flow and closes", async () => {
    seedHistory([{ id: "h1", label: "My old flow", flow: makeFlow(3, "My old flow") }])
    const { onOpenChange, onFlowOpened } = await renderDialog()
    await click(buttonByText("History"))
    expect(bodyText()).toContain("My old flow")
    await click(document.querySelector('[role="button"][title^="Open My old flow"]'))
    expect(useFlowStore.getState().flows.length).toBe(1)
    expect(onFlowOpened).toHaveBeenCalled()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("refreshes the list instead of closing when the entry has been trimmed", async () => {
    seedHistory([{ id: "h1", label: "Vanishing", flow: makeFlow(3, "Vanishing") }])
    const { onOpenChange } = await renderDialog()
    await click(buttonByText("History"))
    localStorage.removeItem("flow-history")
    await click(document.querySelector('[role="button"][title^="Open Vanishing"]'))
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(bodyText()).toContain("No history yet")
  })

  it("clears history only after confirmation", async () => {
    seedHistory([{ id: "h1", label: "Keep?", flow: makeFlow(3, "Keep?") }])
    const confirmSpy = vi.fn(() => false)
    vi.stubGlobal("confirm", confirmSpy)
    await renderDialog()
    await click(buttonByText("History"))
    await click(buttonByText("Clear history"))
    expect(bodyText()).toContain("Keep?")
    confirmSpy.mockReturnValue(true)
    await click(buttonByText("Clear history"))
    expect(localStorage.getItem("flow-history")).toBeNull()
    expect(bodyText()).toContain("No history yet")
  })
})
