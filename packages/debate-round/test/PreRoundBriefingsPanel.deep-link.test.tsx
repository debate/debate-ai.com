// @vitest-environment jsdom
/**
 * @fileoverview `?pairing=` deep links into the Pre-Round Briefings panel's
 * pairing schedule — the link Settings → More saved work → **Manage** puts on
 * each saved briefing (`saved_round_pairings`). The named pairing is
 * outlined, marked `aria-current` and scrolled into view (also when it only
 * arrives with the account merge); an id that isn't on this device shows a
 * note instead.
 */

import { createElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { RoundPairingRecord } from "../src/state/roundPairings"
import { buildRoundPairingOpenHref, ROUND_PAIRING_LINK_PARAM } from "../src/state/savedRoundPairings"
import { cleanup, flush, mount } from "./dom-helpers"

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }))
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }))
vi.mock("../src/ui/primitives/select", () => import("./select-mock"))

const accountPairings = vi.hoisted(() => ({ records: null as RoundPairingRecord[] | null }))
vi.mock("../src/round/round-pairings-client", () => ({
  listSavedRoundPairings: vi.fn(async () => accountPairings.records),
  saveRoundPairingToAccount: vi.fn(async () => undefined),
  deleteSavedRoundPairingFromAccount: vi.fn(async () => undefined),
}))
vi.mock("../src/round/saved-flows-client", () => ({
  listSavedFlows: vi.fn(async () => null),
  fetchSavedFlow: vi.fn(async () => null),
}))

const pairing = (roundId: string, tournamentName = "Glenbrooks"): RoundPairingRecord => ({
  roundId,
  tournamentName,
  division: "LD",
  roundLabel: `Round ${roundId}`,
  side: "aff",
  opponentLabel: "Lex AB",
  updatedAt: 1,
})

const scrolled: Element[] = []

async function open(search: string, local: RoundPairingRecord[]) {
  localStorage.setItem("roundPairings", JSON.stringify(local))
  nav.params = new URLSearchParams(search)
  const { PreRoundBriefingsPanel } = await import("../src/panels/PreRoundBriefingsPanel")
  await mount(createElement(PreRoundBriefingsPanel))
  await flush(5)
}

/** The pairing schedule's row for `roundId`. */
const row = (roundId: string) =>
  [...document.querySelectorAll("li")].find((li) => li.textContent?.startsWith(`Round ${roundId} —`)) ?? null

const linkedNote = () =>
  [...document.querySelectorAll('[role="status"]')].find((el) => el.textContent?.includes("linked pairing")) ?? null

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
  accountPairings.records = null
  scrolled.length = 0
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this)
  }
})

afterEach(() => cleanup())

describe("buildRoundPairingOpenHref", () => {
  it("links to the briefings tab with the pairing's roundId", () => {
    expect(ROUND_PAIRING_LINK_PARAM).toBe("pairing")
    expect(buildRoundPairingOpenHref("3")).toBe("/practice/prep?section=briefings&pairing=3")
    expect(buildRoundPairingOpenHref("Quarters & Semis")).toBe("/practice/prep?section=briefings&pairing=Quarters%20%26%20Semis")
  })
})

describe("PreRoundBriefingsPanel ?pairing= deep link", () => {
  it("outlines, marks and scrolls to the linked pairing only", async () => {
    await open("section=briefings&pairing=2", [pairing("1"), pairing("2"), pairing("3")])
    const linked = row("2")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(linked.hasAttribute("data-linked")).toBe(true)
    expect(linked.className).toContain("ring-2")
    expect(scrolled).toEqual([linked])
    for (const other of [row("1")!, row("3")!]) {
      expect(other.hasAttribute("aria-current")).toBe(false)
      expect(other.className).not.toContain("ring-2")
    }
    expect(linkedNote()).toBeNull()
  })

  it("decodes an id with spaces and symbols and ignores surrounding blanks", async () => {
    await open("section=briefings&pairing=%20Quarters%20%26%20Semis%20", [pairing("Quarters & Semis")])
    expect(row("Quarters & Semis")!.getAttribute("aria-current")).toBe("true")
  })

  it("finds a pairing that only arrives with the account merge", async () => {
    accountPairings.records = [pairing("7", "TOC")]
    await open("pairing=7", [pairing("1")])
    const linked = row("7")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(scrolled).toEqual([linked])
    expect(linkedNote()).toBeNull()
  })

  it("says so when the linked pairing isn't on this device", async () => {
    await open("pairing=99", [pairing("1")])
    expect(linkedNote()?.textContent).toContain("The linked pairing isn't on this device")
    expect(row("1")!.hasAttribute("aria-current")).toBe(false)
    expect(scrolled).toEqual([])
  })

  it("does nothing without the param", async () => {
    await open("section=briefings", [pairing("1")])
    expect(document.querySelector('[aria-current="true"]')).toBeNull()
    expect(linkedNote()).toBeNull()
    expect(scrolled).toEqual([])
  })
})
