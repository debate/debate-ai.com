// @vitest-environment jsdom
/**
 * @fileoverview `?ownRound=` deep links into Debater Stats' "Logged rounds"
 * list — the link Settings → Saved data → **Your Round History** →
 * **Manage** uses for each logged round (`buildOwnRoundOpenHref`). The named
 * round is outlined, marked `aria-current` and scrolled into view once (also
 * when it is past the preview, or only arrives with the account's
 * `ownRoundHistory` pull); a round that isn't on this device shows a note
 * instead.
 */

import { act, createElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  beginToolRecordPull,
  markToolRecordCollectionPulled,
  resetToolRecordPull,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-pull-state"

import { DebaterStatsPanel } from "../src/panels/DebaterStatsPanel"
import type { OwnRoundHistoryRecord } from "../src/state/ownRoundHistory"
import {
  DEBATER_STATS_PANEL_ANCHOR,
  OWN_ROUND_ID_MAX,
  OWN_ROUND_LINK_PARAM,
  buildOwnRoundOpenHref,
  parseOwnRoundLinkId,
} from "../src/state/ownRoundHistoryLinks"

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }))
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }))

/** A logged round at `tournamentName`; a later `day` sorts it newer. */
const round = (id: string, tournamentName: string, day = 10): OwnRoundHistoryRecord =>
  ({
    id,
    teamId: "Opp",
    tournamentName,
    date: `2026-11-${String(day).padStart(2, "0")}`,
    division: "VPF",
    side: "aff",
    won: true,
  }) as OwnRoundHistoryRecord

let container: HTMLDivElement
let root: Root | undefined
const scrolled: Element[] = []

async function open(search: string, rounds: OwnRoundHistoryRecord[]) {
  localStorage.setItem("ownRoundHistory", JSON.stringify(rounds))
  nav.params = new URLSearchParams(search)
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root!.render(createElement(DebaterStatsPanel))
  })
}

/** The "Logged rounds" row naming `tournamentName`. */
const row = (tournamentName: string) =>
  [...document.querySelectorAll('[data-testid="debater-stats-logged-rounds"] > li')].find((el) =>
    el.textContent?.includes(tournamentName),
  ) ?? null

const note = () => document.querySelector('[data-testid="debater-stats-linked-round-note"]')

beforeEach(() => {
  localStorage.clear()
  resetToolRecordPull()
  scrolled.length = 0
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this)
  }
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = undefined
  container?.remove()
  resetToolRecordPull()
  localStorage.clear()
})

describe("own round links", () => {
  it("builds the Prep stage link with the round id encoded and the panel anchor", () => {
    expect(OWN_ROUND_LINK_PARAM).toBe("ownRound")
    expect(DEBATER_STATS_PANEL_ANCHOR).toBe("panel-debater-stats")
    expect(buildOwnRoundOpenHref("round-log-1-abc")).toBe(
      "/research?section=workspace&stage=prep&ownRound=round-log-1-abc#panel-debater-stats",
    )
    expect(buildOwnRoundOpenHref("a & b#c")).toBe(
      "/research?section=workspace&stage=prep&ownRound=a%20%26%20b%23c#panel-debater-stats",
    )
  })

  it("accepts a trimmed, bounded id without control characters", () => {
    expect(parseOwnRoundLinkId(" r-1 ")).toBe("r-1")
    expect(parseOwnRoundLinkId("x".repeat(OWN_ROUND_ID_MAX))).toBe("x".repeat(OWN_ROUND_ID_MAX))
    for (const value of [undefined, null, 42, "", "  ", "a\nb", "a\u007fb", "x".repeat(OWN_ROUND_ID_MAX + 1)]) {
      expect(parseOwnRoundLinkId(value), JSON.stringify(value) ?? "undefined").toBeNull()
    }
  })
})

describe("DebaterStatsPanel ?ownRound= deep link", () => {
  it("outlines, marks and scrolls to the linked round only", async () => {
    await open("ownRound=r-2", [round("r-1", "Glenbrooks"), round("r-2", "Harvard"), round("r-3", "Emory")])
    const linked = row("Harvard")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(linked.hasAttribute("data-linked")).toBe(true)
    expect(linked.className).toContain("ring-2")
    expect(scrolled).toEqual([linked])
    for (const other of [row("Glenbrooks")!, row("Emory")!]) {
      expect(other.hasAttribute("aria-current")).toBe(false)
      expect(other.className).not.toContain("ring-2")
    }
    expect(note()).toBeNull()
  })

  it("opens the full list when the linked round is past the preview, and lets the user collapse it", async () => {
    const rounds = Array.from({ length: 7 }, (_, index) => round(`r-${index}`, `Tournament ${index}`, 20 - index))
    await open("ownRound=r-6", rounds)
    const linked = row("Tournament 6")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(scrolled).toEqual([linked])
    const toggle = [...document.querySelectorAll("button")].find((el) => el.textContent === "Show fewer")!
    expect(toggle).toBeDefined()
    await act(async () => toggle.click())
    expect(row("Tournament 6")).toBeNull()
    expect(document.body.textContent).toContain("Show all 7")
  })

  it("keeps the preview when the linked round is already in it", async () => {
    const rounds = Array.from({ length: 7 }, (_, index) => round(`r-${index}`, `Tournament ${index}`, 20 - index))
    await open("ownRound=r-0", rounds)
    expect(row("Tournament 0")!.getAttribute("aria-current")).toBe("true")
    expect(row("Tournament 6")).toBeNull()
    expect(document.body.textContent).toContain("Show all 7")
  })

  it("matches a round id with spaces and symbols from the encoded link", async () => {
    const id = "Glen & Brooks #1"
    await open(`ownRound=${encodeURIComponent(id)}`, [round(id, "Glen & Brooks")])
    expect(row("Glen & Brooks")!.getAttribute("aria-current")).toBe("true")
  })

  it("says so when the linked round isn't on this device and the account wasn't checked", async () => {
    await open("ownRound=gone", [round("r-1", "Glenbrooks")])
    expect(note()?.textContent).toContain("isn't on this device, and your account couldn't be checked")
    expect(row("Glenbrooks")!.hasAttribute("aria-current")).toBe(false)
    expect(scrolled).toEqual([])
  })

  it("shows the note even when there are no logged rounds at all", async () => {
    await open("ownRound=gone", [])
    expect(note()).not.toBeNull()
    expect(document.body.textContent).toContain("No rounds logged yet")
  })

  it("waits for the account pull, then finds a round that arrives with it", async () => {
    beginToolRecordPull()
    await open("ownRound=remote", [round("r-1", "Glenbrooks")])
    expect(note()?.textContent).toContain("Looking for the linked round in your account")
    expect(scrolled).toEqual([])

    await act(async () => {
      const merged = JSON.stringify([round("r-1", "Glenbrooks"), round("remote", "Emory", 12)])
      localStorage.setItem("ownRoundHistory", merged)
      window.dispatchEvent(new StorageEvent("storage", { key: "ownRoundHistory", newValue: merged }))
      markToolRecordCollectionPulled("ownRoundHistory", true)
    })

    const linked = row("Emory")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(scrolled).toEqual([linked])
    expect(note()).toBeNull()
  })

  it("says the account was checked when the pull finished without the round", async () => {
    beginToolRecordPull()
    await open("ownRound=gone", [round("r-1", "Glenbrooks")])
    await act(async () => {
      markToolRecordCollectionPulled("ownRoundHistory", true)
    })
    expect(note()?.textContent).toContain("on this device or in your account")
  })

  it("does nothing without the param", async () => {
    await open("section=workspace&stage=prep", [round("r-1", "Glenbrooks")])
    expect(document.querySelector('[aria-current="true"]')).toBeNull()
    expect(note()).toBeNull()
    expect(scrolled).toEqual([])
  })
})
