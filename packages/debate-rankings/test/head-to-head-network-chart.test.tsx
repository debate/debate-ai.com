/**
 * @fileoverview The who-debated-whom chart's cards: a clicked entry's card
 * stays pinned until another is clicked, and its opponents link to the
 * rounds on Tabroom and to the round videos the host finds.
 */

// @vitest-environment jsdom

import { act, createElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement("a", { href, ...rest }, children as never),
}))

import { HeadToHeadNetworkChart } from "../src/leaderboard/network/HeadToHeadNetworkChart"
import {
  HeadToHeadVideosProvider,
  type HeadToHeadVideoFinder,
} from "../src/leaderboard/network/HeadToHeadVideosSlot"
import { buildHeadToHeadNetwork, entryKey } from "../src/leaderboard/network/headToHeadNetwork"
import type { RankingEntry } from "../src/types"
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function entry(rank: number, school: string, name: string): RankingEntry {
  return {
    rank,
    school,
    name,
    adjustedRating: 2000 - rank * 10,
    deviation: 50,
    matches: 10,
    rating: 2100 - rank * 10,
    hash: `${school}${name}`,
    affWinRate: null,
    negWinRate: null,
    affElimWinRate: null,
    negElimWinRate: null,
  }
}

const ENTRIES = [
  entry(1, "Emory", "Gallagher & Young"),
  entry(2, "Michigan", "Esmailzadeh & Shah"),
  entry(3, "Kansas", "Baxter & Terreros"),
]
const [A, B, C] = ENTRIES.map((e) => entryKey(e.school, e.name))
const NETWORK = buildHeadToHeadNetwork(
  ENTRIES,
  [
    { aff: A, neg: B, winner: B, tournament: "kentucky-rr", elim: false, roundId: "111111", roundLabel: "Round 3" },
    { aff: B, neg: A, winner: A, tournament: "northwestern", elim: true, roundId: "222222", roundLabel: "Finals" },
    { aff: A, neg: C, winner: A, tournament: "heart-of-texas", elim: false, roundId: "333333", roundLabel: "Round 1" },
  ],
  { width: 400, height: 300, iterations: 30 },
)

let root: Root | null = null
let host: HTMLElement | null = null

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = null
  host = null
})

function render(find?: HeadToHeadVideoFinder) {
  host = document.createElement("div")
  document.body.append(host)
  root = createRoot(host)
  const chart = createElement(HeadToHeadNetworkChart, { network: NETWORK, formatLabel: "Policy", videoStyle: 4 })
  act(() => root!.render(find ? createElement(HeadToHeadVideosProvider, { find, children: chart }) : chart))
  return host
}

/** Lets the finder's promise settle and re-render. */
const flush = () => act(async () => {})

/** The node groups in paint order, by school. */
function nodeGroup(container: HTMLElement, school: string): SVGGElement {
  const groups = [...container.querySelectorAll<SVGGElement>("svg g.cursor-pointer")]
  const index = NETWORK.nodes.findIndex((node) => node.entry.school === school)
  const node = NETWORK.nodes[index]
  return groups.find((g) => g.getAttribute("transform") === `translate(${node.x},${node.y})`)!
}

const click = (el: Element) => act(() => el.dispatchEvent(new MouseEvent("click", { bubbles: true })))
const hover = (el: Element) => act(() => el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })))

describe("HeadToHeadNetworkChart", () => {
  it("pins a clicked entry's card with opponents linked to their rounds", () => {
    const container = render()
    expect(container.querySelector('button[aria-label="Close"]')).toBeNull()

    click(nodeGroup(container, "Emory"))
    const links = [...container.querySelectorAll<HTMLAnchorElement>('a[href*="round.mhtml"]')]
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "https://www.tabroom.com/index/tourn/postings/round.mhtml?round_id=111111",
      "https://www.tabroom.com/index/tourn/postings/round.mhtml?round_id=111111",
      "https://www.tabroom.com/index/tourn/postings/round.mhtml?round_id=222222",
      "https://www.tabroom.com/index/tourn/postings/round.mhtml?round_id=333333",
    ])
    expect(container.textContent).toContain("Kentucky RR Round 3 L")
    expect(container.textContent).toContain("Northwestern Finals W")
    expect(links.every((a) => a.target === "_blank")).toBe(true)
  })

  it("keeps the pinned card while another entry is hovered, until another is clicked", () => {
    const container = render()
    click(nodeGroup(container, "Emory"))
    hover(nodeGroup(container, "Kansas"))
    // Pinned Emory card plus a hover card for Kansas.
    expect(container.querySelector('button[aria-label="Close"]')).not.toBeNull()
    expect(container.textContent).toContain("Baxter & Terreros")
    expect(container.querySelectorAll('a[href*="round_id=222222"]').length).toBe(1)

    click(nodeGroup(container, "Kansas"))
    expect(container.querySelector('a[href*="round_id=222222"]')).toBeNull()
    expect(container.querySelector('a[href*="round_id=333333"]')).not.toBeNull()

    click(container.querySelector('button[aria-label="Close"]')!)
    expect(container.querySelector('button[aria-label="Close"]')).toBeNull()
  })

  it("lists and links every meeting of a pinned pairing", () => {
    const container = render()
    const linkHit = container.querySelectorAll("svg path.cursor-pointer")[0]
    click(linkHit)
    expect(container.textContent).toContain("Kentucky RR Round 3")
    expect(container.textContent).toContain("Northwestern Finals")
    expect(container.querySelector('a[href*="round_id=222222"]')).not.toBeNull()
  })

  it("links a pinned entry's round videos under each opponent", async () => {
    const find = vi.fn<HeadToHeadVideoFinder>(async ({ opponents }) =>
      opponents.map((names, k) =>
        names.some((n) => n.startsWith("michigan"))
          ? [{ id: `v${k}`, title: "NDT Finals", href: "/videos/25-26/cpd/ndt/finals/emory-gy-michigan-es", tournament: "NDT", round: "Finals", year: 2026 }]
          : [],
      ),
    )
    const container = render(find)
    // Hovering asks for nothing; only the pinned card looks videos up.
    hover(nodeGroup(container, "Emory"))
    expect(find).not.toHaveBeenCalled()

    click(nodeGroup(container, "Emory"))
    await flush()
    expect(find).toHaveBeenCalledTimes(1)
    expect(find.mock.calls[0][0].style).toBe(4)
    expect(find.mock.calls[0][0].team).toContain("emory gy")
    const video = container.querySelector<HTMLAnchorElement>('a[href^="/videos/"]')
    expect(video?.getAttribute("href")).toBe("/videos/25-26/cpd/ndt/finals/emory-gy-michigan-es")
    expect(video?.textContent).toBe("NDT Finals 2026")
    expect(container.textContent).toContain("1 video")
  })

  it("shows no videos without a host finder", () => {
    const container = render()
    click(nodeGroup(container, "Emory"))
    expect(container.querySelector('a[href^="/videos/"]')).toBeNull()
  })
})
