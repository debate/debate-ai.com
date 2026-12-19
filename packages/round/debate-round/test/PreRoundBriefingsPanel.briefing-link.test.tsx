// @vitest-environment jsdom
/**
 * @fileoverview `?briefing=` deep links into the Pre-Round Briefings panel's
 * saved briefing cards, and each card's **Copy link** button. The named card
 * is outlined, marked `aria-current` and scrolled into view, also when it only
 * arrives with the shared tool-record pull; until that pull reaches
 * `preRoundBriefings` the note says it is looking in the account rather than
 * that the briefing is missing.
 */

import { act, createElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import type { PreRoundBriefingRecord } from "../src/state/preRoundBriefings"
import {
  buildPreRoundBriefingOpenHref,
  PRE_ROUND_BRIEFING_LINK_PARAM,
} from "../src/state/preRoundBriefingLinks"
import { buttonByText, cleanup, click, flush, mount } from "./dom-helpers"

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }))
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }))
vi.mock("../src/ui/primitives/select", () => import("./select-mock"))
vi.mock("../src/round/round-pairings-client", () => ({
  listSavedRoundPairings: vi.fn(async () => null),
  saveRoundPairingToAccount: vi.fn(async () => undefined),
  deleteSavedRoundPairingFromAccount: vi.fn(async () => undefined),
}))
vi.mock("../src/round/saved-flows-client", () => ({
  listSavedFlows: vi.fn(async () => null),
  fetchSavedFlow: vi.fn(async () => null),
}))

type PullState = typeof import("@debate-ai/research-evidence/src/account-sync/tool-record-pull-state")
let pull: PullState

const briefing = (roundId: string, tournamentName = "Glenbrooks"): PreRoundBriefingRecord => ({
  roundId,
  briefing: {
    event: { tournamentName, division: "LD", roundLabel: `Round ${roundId}`, side: "aff" },
    priorMeetings: { meetings: 0, wins: 0, losses: 0 },
    sections: [{ title: "Event", body: `${tournamentName} — LD` }],
  },
})

const scrolled: Element[] = []

async function open(search: string, local: PreRoundBriefingRecord[], before?: (state: PullState) => void) {
  localStorage.setItem("preRoundBriefings", JSON.stringify(local))
  nav.params = new URLSearchParams(search)
  before?.(pull)
  const { PreRoundBriefingsPanel } = await import("../src/panels/PreRoundBriefingsPanel")
  await mount(createElement(PreRoundBriefingsPanel))
  await flush(5)
}

/** The saved briefing card for `roundId` (its heading starts with "Round <id> —"). */
const card = (roundId: string) =>
  [...document.querySelectorAll("h2")]
    .find((h2) => h2.textContent?.startsWith(`Round ${roundId} —`))
    ?.closest<HTMLElement>("div.rounded-lg") ?? null

const linkedNote = () =>
  [...document.querySelectorAll('[role="status"]')].find((el) => el.textContent?.includes("briefing")) ?? null

/** Runs a pull-state change and lets the panel re-render. */
async function step(change: (state: PullState) => void) {
  await act(async () => {
    change(pull)
  })
  await flush(3)
}

/** Writes briefings the way the account pull does (which also fires an in-tab `storage` event). */
async function mergeFromAccount(records: PreRoundBriefingRecord[]) {
  const { findToolRecordCollection } = await import(
    "@debate-ai/research-evidence/src/account-sync/toolRecordCollections"
  )
  const { writeLocalToolRecords } = await import("@debate-ai/research-evidence/src/account-sync/tool-record-mirror")
  const collection = findToolRecordCollection("preRoundBriefings")
  if (!collection) throw new Error("preRoundBriefings is not a synced tool collection")
  await act(async () => {
    writeLocalToolRecords(collection, records)
  })
  await flush(3)
}

beforeEach(async () => {
  localStorage.clear()
  vi.resetModules()
  pull = await import("@debate-ai/research-evidence/src/account-sync/tool-record-pull-state")
  scrolled.length = 0
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this)
  }
})

afterEach(() => {
  cleanup()
  pull.resetToolRecordPull()
  vi.unstubAllGlobals()
})

describe("buildPreRoundBriefingOpenHref", () => {
  it("links to the briefings tab with the briefing's roundId", () => {
    expect(PRE_ROUND_BRIEFING_LINK_PARAM).toBe("briefing")
    expect(buildPreRoundBriefingOpenHref("3")).toBe("/research?section=briefings&briefing=3")
    expect(buildPreRoundBriefingOpenHref("Quarters & Semis")).toBe(
      "/research?section=briefings&briefing=Quarters%20%26%20Semis",
    )
  })

  it("is re-exported by the briefing store", async () => {
    const store = await import("../src/state/preRoundBriefings")
    expect(store.buildPreRoundBriefingOpenHref("R 1")).toBe("/research?section=briefings&briefing=R%201")
    expect(store.PRE_ROUND_BRIEFING_LINK_PARAM).toBe("briefing")
  })
})

describe("PreRoundBriefingsPanel ?briefing= deep link", () => {
  it("outlines, marks and scrolls to the linked briefing only", async () => {
    await open("section=briefings&briefing=2", [briefing("1"), briefing("2"), briefing("3")])
    const linked = card("2")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(linked.hasAttribute("data-linked")).toBe(true)
    expect(linked.className).toContain("ring-2")
    expect(scrolled).toEqual([linked])
    for (const other of [card("1")!, card("3")!]) {
      expect(other.hasAttribute("aria-current")).toBe(false)
      expect(other.className).not.toContain("ring-2")
    }
    expect(linkedNote()).toBeNull()
  })

  it("decodes an id with spaces and symbols and ignores surrounding blanks", async () => {
    await open("briefing=%20Quarters%20%26%20Semis%20", [briefing("Quarters & Semis")])
    expect(card("Quarters & Semis")!.getAttribute("aria-current")).toBe("true")
  })

  it("leaves the pairing schedule alone", async () => {
    localStorage.setItem(
      "roundPairings",
      JSON.stringify([{ roundId: "2", tournamentName: "TOC", division: "LD", roundLabel: "R2", side: "neg" }]),
    )
    await open("briefing=2", [briefing("2")])
    const pairingRow = [...document.querySelectorAll("li")].find((li) => li.textContent?.startsWith("Round 2 —"))
    expect(pairingRow?.hasAttribute("aria-current")).toBe(false)
    expect(document.querySelectorAll('[aria-current="true"]')).toHaveLength(1)
  })

  it("does nothing without the param", async () => {
    await open("section=briefings", [briefing("1")])
    expect(document.querySelector('[aria-current="true"]')).toBeNull()
    expect(linkedNote()).toBeNull()
    expect(scrolled).toEqual([])
  })

  it("says the account couldn't be checked when nobody is pulling (signed out)", async () => {
    await open("briefing=99", [briefing("1")])
    expect(linkedNote()?.textContent).toBe(
      "There's no saved briefing for round 99 on this device, and your account couldn't be checked (signed out or offline).",
    )
    expect(card("1")!.hasAttribute("aria-current")).toBe(false)
    expect(scrolled).toEqual([])
  })
})

describe("PreRoundBriefingsPanel ?briefing= while the account pull runs", () => {
  it("says it is looking, then outlines the briefing once the pull brings it in", async () => {
    await open("briefing=late", [briefing("a")], (s) => s.beginToolRecordPull())
    expect(linkedNote()?.textContent).toBe("Looking for round late's briefing in your account…")

    await mergeFromAccount([briefing("a"), briefing("late", "TOC")])
    await step((s) => s.markToolRecordCollectionPulled("preRoundBriefings", true))

    const linked = card("late")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(scrolled).toEqual([linked])
    expect(linkedNote()).toBeNull()
  })

  it("waits on its own collection, not another one", async () => {
    await open("briefing=late", [], (s) => s.beginToolRecordPull())
    await step((s) => s.markToolRecordCollectionPulled("flowSummaries", true))
    expect(linkedNote()?.textContent).toBe("Looking for round late's briefing in your account…")
  })

  it("shows no looking note when the briefing is already on this device", async () => {
    await open("briefing=a", [briefing("a")], (s) => s.beginToolRecordPull())
    expect(card("a")!.getAttribute("aria-current")).toBe("true")
    expect(linkedNote()).toBeNull()
  })

  it("says it isn't in the account either once the pull finds nothing", async () => {
    await open("briefing=gone", [briefing("a")], (s) => s.beginToolRecordPull())
    await step((s) => s.markToolRecordCollectionPulled("preRoundBriefings", true))
    expect(linkedNote()?.textContent).toBe(
      "There's no saved briefing for round gone on this device or in your account. It may have been cleared.",
    )
    expect(scrolled).toEqual([])
  })

  it("says the account couldn't be checked when the pull failed", async () => {
    await open("briefing=gone", [], (s) => s.beginToolRecordPull())
    await step((s) => s.markToolRecordCollectionPulled("preRoundBriefings", false))
    expect(linkedNote()?.textContent).toContain("your account couldn't be checked")
  })
})

describe("PreRoundBriefingsPanel Copy link", () => {
  it("copies the briefing's full URL and confirms on that card only", async () => {
    const writeText = vi.fn(async () => undefined)
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } })
    await open("", [briefing("1"), briefing("Semis")])

    await click(buttonByText("Copy link", card("Semis")!))
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/research?section=briefings&briefing=Semis`)
    expect(card("Semis")!.textContent).toContain("Link copied.")
    expect(card("1")!.textContent).not.toContain("Link copied.")
  })

  it("shows the URL to copy by hand when the clipboard refuses", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: vi.fn(async () => Promise.reject(new Error("denied"))) } })
    await open("", [briefing("1")])

    await click(buttonByText("Copy link", card("1")!))
    const alert = card("1")!.querySelector('[role="alert"]')
    expect(alert?.textContent).toBe(
      `Couldn't copy the link. Copy it from here: ${window.location.origin}/research?section=briefings&briefing=1`,
    )
  })

  it("shows the URL when there is no Clipboard API", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: undefined })
    await open("", [briefing("1")])

    await click(buttonByText("Copy link", card("1")!))
    expect(card("1")!.querySelector('[role="alert"]')?.textContent).toContain("briefing=1")
  })
})
