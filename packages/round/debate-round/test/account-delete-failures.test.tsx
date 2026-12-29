// @vitest-environment jsdom
/**
 * @fileoverview The pairing schedule and Scout-to-Strategy say when a record
 * deleted here couldn't be removed from the account, and **Try again** sends
 * the delete again.
 */

import { createElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { buttonByText, cleanup, click, flush, mount } from "./dom-helpers"

const remove = vi.hoisted(() => vi.fn<(id: string) => Promise<void>>())
/** Rejects while the account can't be loaded. */
const load = vi.hoisted(() => vi.fn<() => Promise<void>>())
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }))
vi.mock("../src/ui/primitives/select", () => import("./select-mock"))
vi.mock("../src/round/round-pairings-client", () => ({
  loadSavedRoundPairings: () => load().then(() => ({ pairings: [], accountId: "alex" })),
  saveRoundPairingToAccount: async () => undefined,
  deleteSavedRoundPairingFromAccount: remove,
}))
vi.mock("../src/round/strategy-recommendations-client", () => ({
  loadSavedStrategyRecommendations: () => load().then(() => ({ recommendations: [], accountId: "alex" })),
  saveStrategyRecommendationToAccount: async () => undefined,
  deleteSavedStrategyRecommendationFromAccount: remove,
}))
vi.mock("../src/round/saved-flows-client", () => ({
  listSavedFlows: async () => null,
  fetchSavedFlow: async () => null,
}))

const alertText = () => document.querySelector('[role="alert"]')?.textContent ?? null

const strategy = (id: string) => ({
  id,
  matchupId: "round-1",
  recommendation: {
    recommendedCase: { name: "Case", argumentTags: ["framework"], overlapScore: 1 },
    caseRankings: [{ name: "Case", argumentTags: ["framework"], overlapScore: 1 }],
    judgeAdaptationNotes: [],
    riskLevel: "low",
    riskFactors: [],
  },
  generatedAt: 1,
})

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
  load.mockReset()
  load.mockResolvedValue(undefined)
  remove.mockReset()
  remove.mockRejectedValue(new Error("503"))
})

afterEach(() => cleanup())

describe("a delete the account didn't take", () => {
  it("is reported in the pairing schedule until a retry gets through", async () => {
    localStorage.setItem(
      "roundPairings",
      JSON.stringify([
        { roundId: "4", tournamentName: "Glenbrooks", division: "LD", roundLabel: "Round 4", side: "aff", updatedAt: 1 },
      ]),
    )
    const { PreRoundBriefingsPanel } = await import("../src/panels/PreRoundBriefingsPanel")
    await mount(createElement(PreRoundBriefingsPanel))
    await flush(5)
    expect(alertText()).toBeNull()

    const row = [...document.querySelectorAll("li")].find((li) => li.textContent?.startsWith("Round 4 —"))!
    await click([...row.querySelectorAll("button")].at(-1))
    expect(alertText()).toContain("1 pairing couldn't be removed from your account.")

    remove.mockResolvedValue(undefined)
    await click(buttonByText("Try again"))
    expect(alertText()).toBeNull()
    expect(remove.mock.calls).toEqual([["4"], ["4"]])
  })

  it("is reported by Scout-to-Strategy, and Dismiss hides it but keeps it pending", async () => {
    localStorage.setItem("strategyRecommendations", JSON.stringify([strategy("s1"), strategy("s2")]))
    const { StrategyPanel } = await import("../src/panels/StrategyPanel")
    await mount(createElement(StrategyPanel))
    await flush(5)

    await click(buttonByText("Clear all history for this matchup"))
    expect(alertText()).toContain("2 strategy recommendations couldn't be removed from your account.")

    await click(buttonByText("Dismiss"))
    expect(alertText()).toBeNull()
    const pending: unknown[] = JSON.parse(localStorage.getItem("strategyRecommendations:pendingAccountDeletes") ?? "[]")
    expect(pending).toHaveLength(2)
    expect(pending).toEqual(
      expect.arrayContaining([
        { id: "s1", accountId: "alex" },
        { id: "s2", accountId: "alex" },
      ]),
    )
  })
})

describe("a delete made after the account load failed", () => {
  beforeEach(() => {
    localStorage.setItem("toolRecordSyncedIds", JSON.stringify({ accountId: "alex", collections: {} }))
    load.mockRejectedValue(new Error("offline"))
    remove.mockResolvedValue(undefined)
  })

  it("is reported in the pairing schedule, and sent once the account loads", async () => {
    localStorage.setItem(
      "roundPairings",
      JSON.stringify([
        { roundId: "4", tournamentName: "Glenbrooks", division: "LD", roundLabel: "Round 4", side: "aff", updatedAt: 1 },
      ]),
    )
    const { PreRoundBriefingsPanel } = await import("../src/panels/PreRoundBriefingsPanel")
    await mount(createElement(PreRoundBriefingsPanel))
    await flush(5)
    const row = [...document.querySelectorAll("li")].find((li) => li.textContent?.startsWith("Round 4 —"))!
    await click([...row.querySelectorAll("button")].at(-1))
    expect(alertText()).toContain("1 pairing couldn't be removed from your account.")
    expect(remove).not.toHaveBeenCalled()

    load.mockResolvedValue(undefined)
    await click(buttonByText("Try again"))
    await flush(5)
    expect(alertText()).toBeNull()
    expect(remove.mock.calls).toEqual([["4"]])
  })

  it("is reported by Scout-to-Strategy again when the retry can't load the account either", async () => {
    localStorage.setItem("strategyRecommendations", JSON.stringify([strategy("s1")]))
    const { StrategyPanel } = await import("../src/panels/StrategyPanel")
    await mount(createElement(StrategyPanel))
    await flush(5)
    await click(buttonByText("Clear all history for this matchup"))
    await click(buttonByText("Try again"))
    await flush(5)
    expect(load).toHaveBeenCalledTimes(2)
    expect(alertText()).toContain("1 strategy recommendation couldn't be removed from your account.")

    load.mockResolvedValue(undefined)
    await click(buttonByText("Try again"))
    await flush(5)
    expect(alertText()).toBeNull()
    expect(remove.mock.calls).toEqual([["s1"]])
  })
})
