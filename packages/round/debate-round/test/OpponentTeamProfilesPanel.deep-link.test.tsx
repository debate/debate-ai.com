// @vitest-environment jsdom
/**
 * @fileoverview `?opponent=` deep links into the Opponent Team Profiles
 * roster — the link Settings → Saved data → **Opponent Team Profiles** →
 * **Manage** uses for each profile (`buildOpponentTeamProfileOpenHref`). The
 * named team's row is outlined, marked `aria-current` and scrolled into view
 * once (also when it only arrives with the account's tool-record pull); a team
 * that isn't on this device shows a note instead.
 */

import { act, createElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  beginToolRecordPull,
  markToolRecordCollectionPulled,
  resetToolRecordPull,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-pull-state"
import type { OpponentTeamProfile } from "@debate-ai/rankings/src/sync/opponent-team-profile"

import { OpponentTeamProfilesPanel } from "../src/panels/OpponentTeamProfilesPanel"
import {
  OPPONENT_TEAM_ID_MAX,
  OPPONENT_TEAM_LINK_PARAM,
  OPPONENT_TEAM_PROFILES_PAGE_HREF,
  buildOpponentTeamProfileOpenHref,
  parseOpponentTeamLinkId,
} from "../src/state/opponentTeamProfileLinks"

vi.mock("../src/ui/primitives/select", () => import("./select-mock"))

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }))
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }))

const side = { rounds: 0, wins: 0, winRate: 0 }
const profile = (teamId: string, roundsRecorded = 1): OpponentTeamProfile =>
  ({
    teamId,
    roundsRecorded,
    record: { wins: roundsRecorded, losses: 0, winRate: 1 },
    sideRecord: { aff: side, neg: side, strongerSide: null, hasNotableSidePreference: false },
    topArgumentTags: [],
    topCases: [],
  }) as unknown as OpponentTeamProfile

let container: HTMLDivElement
let root: Root | undefined
const scrolled: Element[] = []

async function open(search: string, profiles: OpponentTeamProfile[]) {
  localStorage.setItem("opponentTeamProfiles", JSON.stringify(profiles))
  nav.params = new URLSearchParams(search)
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root!.render(createElement(OpponentTeamProfilesPanel))
  })
}

/** The roster row whose first cell is `teamId`. */
const row = (teamId: string) =>
  [...document.querySelectorAll('[data-slot="table-row"]')].find(
    (el) => el.querySelector("td")?.textContent === teamId,
  ) ?? null

const linkedNote = () =>
  [...document.querySelectorAll('[role="status"]')].find((el) => el.textContent?.includes("scouting profile")) ?? null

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

describe("opponent team profile links", () => {
  it("builds the Opponents tab link with the team id encoded", () => {
    expect(OPPONENT_TEAM_LINK_PARAM).toBe("opponent")
    expect(OPPONENT_TEAM_PROFILES_PAGE_HREF).toBe("/research?section=opponents")
    expect(buildOpponentTeamProfileOpenHref("Westlake AB")).toBe("/research?section=opponents&opponent=Westlake%20AB")
    expect(buildOpponentTeamProfileOpenHref("a&b#c/d")).toBe("/research?section=opponents&opponent=a%26b%23c%2Fd")
  })

  it("accepts a trimmed, bounded id without control characters", () => {
    expect(parseOpponentTeamLinkId(" Westlake AB ")).toBe("Westlake AB")
    expect(parseOpponentTeamLinkId("x".repeat(OPPONENT_TEAM_ID_MAX))).toBe("x".repeat(OPPONENT_TEAM_ID_MAX))
    for (const value of [undefined, null, 42, {}, "", "   ", "a\nb", "a\u007fb", "x".repeat(OPPONENT_TEAM_ID_MAX + 1)]) {
      expect(parseOpponentTeamLinkId(value), JSON.stringify(value) ?? "undefined").toBeNull()
    }
  })
})

describe("OpponentTeamProfilesPanel ?opponent= deep link", () => {
  it("outlines, marks and scrolls to the linked team's row only", async () => {
    await open("section=opponents&opponent=Lincoln%20CD", [
      profile("Westlake AB", 3),
      profile("Lincoln CD", 2),
      profile("Garfield EF"),
    ])
    const linked = row("Lincoln CD")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(linked.hasAttribute("data-linked")).toBe(true)
    expect(linked.className).toContain("ring-2")
    expect(scrolled).toEqual([linked])
    for (const other of [row("Westlake AB")!, row("Garfield EF")!]) {
      expect(other.hasAttribute("aria-current")).toBe(false)
      expect(other.className).not.toContain("ring-2")
    }
    expect(linkedNote()).toBeNull()
  })

  it("matches a team id with spaces and symbols from the encoded link", async () => {
    await open(`opponent=${encodeURIComponent(" A&B #1 ")}`, [profile("A&B #1")])
    expect(row("A&B #1")!.getAttribute("aria-current")).toBe("true")
  })

  it("says so when the linked team isn't on this device and the account wasn't checked", async () => {
    await open("opponent=Missing%20XY", [profile("Westlake AB")])
    expect(linkedNote()?.textContent).toContain("no scouting profile for Missing XY on this device, and your account couldn't be checked")
    expect(row("Westlake AB")!.hasAttribute("aria-current")).toBe(false)
    expect(scrolled).toEqual([])
  })

  it("shows the note above the empty state when there are no profiles at all", async () => {
    await open("opponent=Missing", [])
    expect(linkedNote()).not.toBeNull()
    expect(document.body.textContent).toContain("No opponent team profiles yet")
  })

  it("waits for the account pull, then finds a team that arrives with it", async () => {
    beginToolRecordPull()
    await open("opponent=Remote%20GH", [profile("Westlake AB")])
    expect(linkedNote()?.textContent).toContain("Looking for Remote GH's scouting profile")
    expect(scrolled).toEqual([])

    await act(async () => {
      const merged = JSON.stringify([profile("Westlake AB"), profile("Remote GH")])
      localStorage.setItem("opponentTeamProfiles", merged)
      window.dispatchEvent(new StorageEvent("storage", { key: "opponentTeamProfiles", newValue: merged }))
      markToolRecordCollectionPulled("opponentTeamProfiles", true)
    })

    const linked = row("Remote GH")!
    expect(linked.getAttribute("aria-current")).toBe("true")
    expect(scrolled).toEqual([linked])
    expect(linkedNote()).toBeNull()
  })

  it("says the account was checked when the pull finished without the team", async () => {
    beginToolRecordPull()
    await open("opponent=Gone", [profile("Westlake AB")])
    await act(async () => {
      markToolRecordCollectionPulled("opponentTeamProfiles", true)
    })
    expect(linkedNote()?.textContent).toContain("on this device or in your account")
  })

  it("does nothing without the param", async () => {
    await open("section=opponents", [profile("Westlake AB")])
    expect(document.querySelector('[aria-current="true"]')).toBeNull()
    expect(linkedNote()).toBeNull()
    expect(scrolled).toEqual([])
  })
})
