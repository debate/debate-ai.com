// @vitest-environment jsdom
/**
 * @fileoverview `?opponentRound=` deep links into the Opponent Team Profiles
 * tab's "Logged rounds" list — the link Settings → Saved data → **Opponent
 * round records** → **Manage** uses for each scouted round
 * (`buildOpponentRoundOpenHref`). The named round's row is outlined, marked
 * `aria-current` and scrolled into view once (also when it only arrives with
 * the account's `opponentRoundRecords` pull); a round that isn't on this
 * device shows a note instead.
 */

import { act, createElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  beginToolRecordPull,
  markToolRecordCollectionPulled,
  resetToolRecordPull,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-pull-state"

import { OpponentTeamProfilesPanel } from "../src/panels/OpponentTeamProfilesPanel"
import type { OpponentRoundRecordEntry } from "../src/state/opponentRoundRecords"
import {
  OPPONENT_ROUND_LINK_PARAM,
  OPPONENT_TEAM_ID_MAX,
  buildOpponentRoundOpenHref,
  parseOpponentRoundLinkId,
} from "../src/state/opponentTeamProfileLinks"

vi.mock("../src/ui/primitives/select", () => import("./select-mock"))

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }))
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }))

const round = (id: string, tournamentName: string): OpponentRoundRecordEntry =>
  ({
    id,
    teamId: "Westlake AB",
    tournamentName,
    date: "2026-11-14",
    division: "VPF",
    side: "aff",
    won: true,
    argumentTags: [],
  }) as unknown as OpponentRoundRecordEntry

let container: HTMLDivElement
let root: Root | undefined
const scrolled: Element[] = []

async function open(search: string, rounds: OpponentRoundRecordEntry[]) {
  localStorage.setItem("opponentRoundRecords", JSON.stringify(rounds))
  nav.params = new URLSearchParams(search)
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root!.render(createElement(OpponentTeamProfilesPanel))
  })
}

/** The "Logged rounds" row whose tournament cell is `tournamentName`. */
const row = (tournamentName: string) =>
  [...document.querySelectorAll('[data-slot="table-row"]')].find(
    (el) => el.querySelectorAll("td")[1]?.textContent === tournamentName,
  ) ?? null

const roundNote = () =>
  [...document.querySelectorAll('[role="status"]')].find((el) => el.textContent?.includes("scouted round")) ?? null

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

describe("opponent round links", () => {
  it("builds the Opponents tab link with the round id encoded", () => {
    expect(OPPONENT_ROUND_LINK_PARAM).toBe("opponentRound")
    expect(buildOpponentRoundOpenHref("r-1")).toBe("/research?section=opponents&opponentRound=r-1")
    expect(buildOpponentRoundOpenHref("Westlake AB-Glen & Brooks-1")).toBe(
      "/research?section=opponents&opponentRound=Westlake%20AB-Glen%20%26%20Brooks-1",
    )
  })

  it("accepts a trimmed, bounded id without control characters", () => {
    expect(parseOpponentRoundLinkId(" r-1 ")).toBe("r-1")
    for (const value of [undefined, null, 42, "", "  ", "a\nb", "x".repeat(OPPONENT_TEAM_ID_MAX + 1)]) {
      expect(parseOpponentRoundLinkId(value), JSON.stringify(value) ?? "undefined").toBeNull()
    }
  })
})

describe("OpponentTeamProfilesPanel ?opponentRound= deep link", () => {
  it("outlines, marks and scrolls to the linked round's row only", async () => {
    await open("section=opponents&opponentRound=r-2", [
      round("r-1", "Glenbrooks"),
      round("r-2", "Harvard"),
      round("r-3", "TOC"),
    ])
    const linked = row("Harvard")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(linked.hasAttribute("data-linked")).toBe(true)
    expect(linked.className).toContain("ring-2")
    expect(scrolled).toEqual([linked])
    for (const other of [row("Glenbrooks")!, row("TOC")!]) {
      expect(other.hasAttribute("aria-current")).toBe(false)
      expect(other.className).not.toContain("ring-2")
    }
    expect(roundNote()).toBeNull()
  })

  it("matches a round id with spaces and symbols from the encoded link", async () => {
    const id = "Westlake AB-Glen & Brooks-2026-11-14-1"
    await open(`opponentRound=${encodeURIComponent(id)}`, [round(id, "Glen & Brooks")])
    expect(row("Glen & Brooks")!.getAttribute("aria-current")).toBe("true")
  })

  it("says so when the linked round isn't on this device and the account wasn't checked", async () => {
    await open("opponentRound=gone", [round("r-1", "Glenbrooks")])
    expect(roundNote()?.textContent).toContain("isn't on this device, and your account couldn't be checked")
    expect(row("Glenbrooks")!.hasAttribute("aria-current")).toBe(false)
    expect(scrolled).toEqual([])
  })

  it("shows the note even when there are no logged rounds at all", async () => {
    await open("opponentRound=gone", [])
    expect(roundNote()).not.toBeNull()
    expect(document.body.textContent).not.toContain("Logged rounds")
  })

  it("waits for the account pull, then finds a round that arrives with it", async () => {
    beginToolRecordPull()
    await open("opponentRound=remote", [round("r-1", "Glenbrooks")])
    expect(roundNote()?.textContent).toContain("Looking for the linked scouted round")
    expect(scrolled).toEqual([])

    await act(async () => {
      const merged = JSON.stringify([round("r-1", "Glenbrooks"), round("remote", "Emory")])
      localStorage.setItem("opponentRoundRecords", merged)
      window.dispatchEvent(new StorageEvent("storage", { key: "opponentRoundRecords", newValue: merged }))
      markToolRecordCollectionPulled("opponentRoundRecords", true)
    })

    const linked = row("Emory")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(scrolled).toEqual([linked])
    expect(roundNote()).toBeNull()
  })

  it("says the account was checked when the pull finished without the round", async () => {
    beginToolRecordPull()
    await open("opponentRound=gone", [round("r-1", "Glenbrooks")])
    await act(async () => {
      markToolRecordCollectionPulled("opponentRoundRecords", true)
    })
    expect(roundNote()?.textContent).toContain("on this device or in your account")
  })

  it("doesn't wait on the profiles pull, only the rounds pull", async () => {
    beginToolRecordPull()
    await open("opponentRound=gone", [round("r-1", "Glenbrooks")])
    await act(async () => {
      markToolRecordCollectionPulled("opponentTeamProfiles", true)
    })
    expect(roundNote()?.textContent).toContain("Looking for the linked scouted round")
  })

  it("does nothing without the param", async () => {
    await open("section=opponents", [round("r-1", "Glenbrooks")])
    expect(document.querySelector('[aria-current="true"]')).toBeNull()
    expect(roundNote()).toBeNull()
    expect(scrolled).toEqual([])
  })
})
