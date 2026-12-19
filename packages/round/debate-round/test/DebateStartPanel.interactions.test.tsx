// @vitest-environment jsdom
/**
 * @fileoverview `DebateStartPanel`'s cards: featured rounds (loading state,
 * keyboard activation, blocking while another loads), pinned rounds (title and
 * matchup fallbacks, unpin without opening), the recents list (de-duplicated by
 * flow, capped) and the empty states. Account hooks/markers are stubbed.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { createElement } from "react"

vi.mock("../src/state/useRestoreAccountBaselines", () => ({ useRestoreAccountBaselines: () => {} }))
vi.mock("../src/navigation/RoundAccountMarker", () => ({
  RoundAccountMarker: ({ round }: any) => createElement("i", { "data-marker": round.id }),
}))

import { DebateStartPanel, MAX_RECENT_DEBATES } from "../src/panels/DebateStartPanel"
import { bodyText, buttonByText, cleanup, click, keyDown, mount } from "./dom-helpers"

const featured = (key: string, docs = 7) =>
  ({
    key,
    title: `Featured ${key}`,
    description: "desc",
    schools: { aff: ["NU", "NU"], neg: ["UM", "UM"] },
    speechDocs: Array.from({ length: docs }),
  }) as any

const round = (id: number, over: Record<string, unknown> = {}) =>
  ({
    id,
    title: "",
    status: "active",
    timestamp: Date.now(),
    flowIds: [1],
    debaters: { aff: ["Ann", ""], neg: [] },
    ...over,
  }) as any

const entry = (id: string, flowId: number | undefined, roundId?: number) =>
  ({ id, label: `Flow ${id}`, timestamp: Date.now(), flow: flowId === undefined ? undefined : { id: flowId, roundId } }) as any

function props(over: Record<string, unknown> = {}) {
  return {
    rounds: [],
    history: [],
    pinnedIds: [],
    onOpenRound: vi.fn(),
    onOpenHistoryEntry: vi.fn(),
    onTogglePin: vi.fn(),
    onCreateFlow: vi.fn(),
    onCreateRound: vi.fn(),
    onOpenHistory: vi.fn(),
    ...over,
  } as any
}

afterEach(cleanup)

describe("DebateStartPanel", () => {
  it("wires the header buttons and shows both empty states", async () => {
    const p = props()
    await mount(createElement(DebateStartPanel, p))
    await click(buttonByText("New flow"))
    await click(buttonByText("New round"))
    await click(buttonByText("All rounds"))
    await click(buttonByText("round history"))
    expect(p.onCreateFlow).toHaveBeenCalledTimes(1)
    expect(p.onCreateRound).toHaveBeenCalledTimes(1)
    expect(p.onOpenHistory).toHaveBeenCalledTimes(2)
    expect(bodyText()).toContain("No pinned debates yet.")
    expect(bodyText()).toContain("Nothing here yet")
  })

  it("opens a featured round by click or Enter/Space, but not while another one is loading", async () => {
    const onOpenFeatured = vi.fn()
    const f = featured("a")
    const p = props({ featuredRounds: [f, featured("b", 1)], onOpenFeatured })
    await mount(createElement(DebateStartPanel, p))
    expect(bodyText()).toContain("NU vs UM")
    expect(bodyText()).toContain("7 speech docs")
    const card = document.querySelectorAll('[role="button"]')[0] as HTMLElement
    await click(card)
    await keyDown(card, "Enter")
    await keyDown(card, " ")
    await keyDown(card, "x")
    expect(onOpenFeatured).toHaveBeenCalledTimes(3)
    expect(onOpenFeatured).toHaveBeenCalledWith(f)
  })

  it("shows the loading state and ignores clicks while a featured round loads", async () => {
    const onOpenFeatured = vi.fn()
    await mount(createElement(DebateStartPanel, props({ featuredRounds: [featured("a")], loadingFeaturedKey: "a", onOpenFeatured, featuredError: "Docs failed" })))
    expect(bodyText()).toContain("Loading speech docs…")
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull()
    await click(document.querySelector('[role="button"]'))
    expect(onOpenFeatured).not.toHaveBeenCalled()
    expect(document.querySelector('[role="alert"]')!.textContent).toBe("Docs failed")
  })

  it("lists pinned rounds with title fallbacks, opens them, and unpins without opening", async () => {
    const rounds = [
      round(1, { title: "Finals" }),
      round(2, { tournamentName: "Glenbrooks", roundLevel: "Octos", debaters: { aff: [], neg: ["Bob", "Cy"] } }),
      round(3, { debaters: { aff: [], neg: [] }, flowIds: [1, 2] }),
    ]
    const p = props({ rounds, pinnedIds: [1, 2, 3, 99] })
    await mount(createElement(DebateStartPanel, p))
    const text = bodyText()
    expect(text).toContain("Finals")
    expect(text).toContain("Ann vs Neg")
    expect(text).toContain("Glenbrooks — Octos")
    expect(text).toContain("Aff vs Bob / Cy")
    expect(text).toContain("1 flow")
    expect(text).toContain("2 flows")
    expect(text).toContain("Today")
    expect(text).not.toContain("No pinned debates yet.")
    const cards = Array.from(document.querySelectorAll('[role="button"]'))
    await click(cards[0])
    expect(p.onOpenRound).toHaveBeenCalledWith(rounds[0])
    await keyDown(cards[1], "Enter")
    expect(p.onOpenRound).toHaveBeenCalledWith(rounds[1])
    await click(document.querySelectorAll('[title="Unpin from the start screen"]')[2])
    expect(p.onTogglePin).toHaveBeenCalledWith(3)
    expect(p.onOpenRound).toHaveBeenCalledTimes(2)
    expect(text).toContain("Round")
  })

  it("shows recents newest first without duplicate flows, capped, and with their round context", async () => {
    const history = [
      entry("h1", 1, 5),
      entry("h2", 1),
      entry("hx", undefined),
      ...Array.from({ length: 12 }, (_, i) => entry(`n${i}`, 100 + i)),
    ]
    const rounds = [round(5, { tournamentName: "TOC", roundLevel: "Finals" })]
    const p = props({ history, rounds, pinnedIds: [5] })
    await mount(createElement(DebateStartPanel, p))
    const recentCards = Array.from(document.querySelectorAll('[role="button"]')).filter((el) => /Flow /.test(el.textContent ?? ""))
    expect(recentCards).toHaveLength(MAX_RECENT_DEBATES)
    expect(bodyText()).toContain("Flow h1")
    expect(bodyText()).not.toContain("Flow h2")
    expect(recentCards[0].textContent).toContain("TOC — Finals")
    expect(recentCards[0].querySelector('[data-marker="5"]')).not.toBeNull()
    await click(recentCards[1])
    await keyDown(recentCards[2], " ")
    expect(p.onOpenHistoryEntry).toHaveBeenNthCalledWith(1, "n0")
    expect(p.onOpenHistoryEntry).toHaveBeenNthCalledWith(2, "n1")
  })

  it("labels an unnamed history entry", async () => {
    await mount(createElement(DebateStartPanel, props({ history: [{ ...entry("u", 7), label: "" }] })))
    expect(bodyText()).toContain("Untitled Flow")
  })
})
