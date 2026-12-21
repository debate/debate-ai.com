// @vitest-environment jsdom
import { createElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never),
}))

import { HeadToHeadNetworkChart, useNarrowScreen } from "../../src/leaderboard/network/HeadToHeadNetworkChart"
import { buildHeadToHeadNetwork, entryKey, type HeadToHeadRound } from "../../src/leaderboard/network/headToHeadNetwork"
import type { RankingEntry } from "../../src/types"
import { click, flush, mount, renderHook, type Mounted } from "../helpers/mount"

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

const ENTRIES = Array.from({ length: 14 }, (_, i) => entry(i + 1, `School ${i + 1}`, `Ann${i} Lee${i} & Bo${i} Kim${i}`))
const keys = ENTRIES.map((e) => entryKey(e.school, e.name))
const ROUNDS: HeadToHeadRound[] = [
  ...keys.slice(1).map((neg, i): HeadToHeadRound => ({
    aff: keys[0],
    neg,
    winner: i % 2 === 0 ? keys[0] : neg,
    tournament: "kentucky-rr",
    elim: false,
    roundId: String(1000 + i),
    roundLabel: `Round ${i + 1}`,
  })),
  { aff: keys[1], neg: keys[2], winner: null, tournament: "northwestern", elim: false, roundLabel: "Round 5" },
  { aff: keys[1], neg: keys[2], winner: keys[2], tournament: "northwestern", elim: true, roundLabel: "Finals", url: "https://example.com/final", inferred: true },
  { aff: keys[3], neg: keys[4], winner: keys[3], tournament: "yale", elim: false, roundId: "777" },
]
const NETWORK = buildHeadToHeadNetwork(ENTRIES, ROUNDS, { width: 400, height: 300, iterations: 30 })

let view: Mounted | null = null
const originalSetPointerCapture = Element.prototype.setPointerCapture
const originalReleasePointerCapture = Element.prototype.releasePointerCapture
beforeEach(() => {
  // jsdom 31.1+ only treats pointerId 1 as active and throws NotFoundError from
  // setPointerCapture for touch ids (e.g. 5), aborting the pan before setView.
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    right: 400,
    bottom: 300,
    width: 400,
    height: 300,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  })
})
afterEach(async () => {
  await view?.unmount()
  view = null
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Element.prototype.setPointerCapture = originalSetPointerCapture
  Element.prototype.releasePointerCapture = originalReleasePointerCapture
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth
})

const render = (props: Partial<Parameters<typeof HeadToHeadNetworkChart>[0]> = {}) =>
  mount(<HeadToHeadNetworkChart network={NETWORK} formatLabel="Policy" {...props} />)

const svg = (root: HTMLElement) => root.querySelector("svg[role=img]") as SVGSVGElement
const viewTransform = (root: HTMLElement) => svg(root).querySelector(":scope > g")!.getAttribute("transform")!
const scale = (root: HTMLElement) => Number(/scale\(([\d.e+-]+)\)/.exec(viewTransform(root))![1])
const nodes = (root: HTMLElement) => [...root.querySelectorAll<SVGGElement>("svg g.cursor-pointer")]
const nodeOf = (root: HTMLElement, school: string) => {
  const index = NETWORK.nodes.findIndex((n) => n.entry.school === school)
  const node = NETWORK.nodes[index]
  return nodes(root).find((g) => g.getAttribute("transform") === `translate(${node.x},${node.y})`)!
}
const mouse = (el: Element, type: string) =>
  flush(() => {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true }))
  })
const pointer = (el: Element, type: string, x: number, y: number, extra: { pointerType?: string; pointerId?: number } = {}) =>
  flush(() => {
    el.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        clientX: x,
        clientY: y,
        pointerType: extra.pointerType ?? "mouse",
        pointerId: extra.pointerId ?? 1,
      }),
    )
  })
const pointerOut = (el: Element) =>
  flush(() => {
    el.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, relatedTarget: null, pointerId: 1 }))
  })
const hoverCard = (root: HTMLElement) => root.querySelector<HTMLElement>(".pointer-events-none.absolute")
const pinnedCard = (root: HTMLElement) => root.querySelector<HTMLElement>(".absolute.left-2.top-2")

describe("HeadToHeadNetworkChart rank bands and zoom buttons", () => {
  it("hides and restores a rank band's nodes from its toggle", async () => {
    view = await render()
    const bands = [...view.container.querySelectorAll<HTMLButtonElement>('[aria-label="Rank bands"] button[aria-pressed]')]
    expect(bands.length).toBeGreaterThan(0)
    const before = nodes(view.container).length
    await click(bands[0])
    expect(bands[0].getAttribute("aria-pressed")).toBe("false")
    expect(bands[0].className).toContain("opacity-40")
    expect(nodes(view.container).length).toBeLessThan(before)
    await click(bands[0])
    expect(bands[0].getAttribute("aria-pressed")).toBe("true")
    expect(nodes(view.container)).toHaveLength(before)
  })

  it("zooms in, out and back to the reset view", async () => {
    view = await render()
    expect(scale(view.container)).toBe(1)
    await click(view.container.querySelector('button[aria-label="Zoom in"]')!)
    expect(scale(view.container)).toBeCloseTo(1.25)
    await click(view.container.querySelector('button[aria-label="Zoom out"]')!)
    await click(view.container.querySelector('button[aria-label="Zoom out"]')!)
    expect(scale(view.container)).toBeCloseTo(0.8)
    await click(view.container.querySelector('button[aria-label="Reset view"]')!)
    expect(viewTransform(view.container)).toBe("translate(0,0) scale(1)")
  })
})

describe("HeadToHeadNetworkChart color mode", () => {
  it("keeps its own color mode and colors nodes by state with a legend", async () => {
    const stateOf = (e: RankingEntry) => (e.rank % 2 ? "TX" : e.rank === 4 ? null : "CA")
    view = await render({ entryState: stateOf })
    const [rank, state] = [...view.container.querySelectorAll<HTMLButtonElement>('[aria-label="Color by"] button')]
    expect(rank.getAttribute("aria-pressed")).toBe("true")
    expect(view.container.querySelector('[data-testid="h2h-state-legend"]')).toBeNull()
    await click(state)
    expect(state.getAttribute("aria-pressed")).toBe("true")
    const legend = view.container.querySelector('[data-testid="h2h-state-legend"]') as HTMLElement
    expect(legend.textContent).toContain("TX")
    expect(legend.textContent).toContain("CA")
    expect(legend.textContent).toContain("Unknown")
    expect([...legend.querySelectorAll("li")].find((li) => li.textContent?.startsWith("Unknown"))?.getAttribute("title")).toBe(
      "No state on record for these schools",
    )
    expect(view.container.querySelector('[aria-label="Rank bands"] span[aria-hidden]')).toBeNull()
  })

  it("defers to a controlling parent and reports changes", async () => {
    const onChange = vi.fn()
    view = await render({ colorMode: "rank", onColorModeChange: onChange })
    const state = view.container.querySelectorAll<HTMLButtonElement>('[aria-label="Color by"] button')[1]
    await click(state)
    expect(onChange).toHaveBeenCalledWith("state")
    expect(state.getAttribute("aria-pressed")).toBe("false")
  })
})

describe("HeadToHeadNetworkChart hover and pinned cards", () => {
  it("shows a hover card for a link with each meeting's result, inferred and unknown marks", async () => {
    view = await render()
    const linkIndex = NETWORK.links.findIndex((l) => l.unknown > 0)
    const hit = [...view.container.querySelectorAll("svg path.cursor-pointer")][linkIndex]
    await mouse(hit, "mouseover")
    const card = hoverCard(view.container)!
    expect(card.textContent).toContain("result unknown")
    expect(card.textContent).toContain("won*")
    expect(card.textContent).toContain("1 of 2 rounds without a public result")
    expect(card.querySelector("a")).toBeNull()
    await mouse(hit, "mouseout")
    expect(hoverCard(view.container)).toBeNull()
  })

  it("lists a pinned link's meetings as links, falling back to text when there is no round id", async () => {
    view = await render()
    const linkIndex = NETWORK.links.findIndex((l) => l.unknown > 0)
    await click([...view.container.querySelectorAll("svg path.cursor-pointer")][linkIndex])
    const card = pinnedCard(view.container)!
    const hrefs = [...card.querySelectorAll("a")].map((a) => a.getAttribute("href"))
    expect(hrefs).toEqual(["https://example.com/final"])
    expect(card.textContent).toContain("Northwestern Round 5: result unknown")
  })

  it("caps a hover card's opponents at ten and lists every one when pinned, rounds not linked to Tabroom", async () => {
    view = await render()
    await mouse(nodeOf(view.container, "School 1"), "mouseover")
    const hover = hoverCard(view.container)!
    expect(hover.textContent).toContain("Met 13 of the top 14 in 13 rounds")
    expect(hover.querySelectorAll("ul > li")).toHaveLength(11)
    expect(hover.textContent).toContain("+3 more · click to see all")

    await click(nodeOf(view.container, "School 1"))
    const pinned = pinnedCard(view.container)!
    expect(pinned.querySelectorAll("a[target=_blank]").length).toBe(0)
    expect(pinned.querySelectorAll("ul > li").length).toBe(13)
    expect(pinned.textContent).not.toContain("more · click to see all")
    expect(pinned.querySelector('a[href="/@school-1-ann0-lee0-bo0-kim0"]') ?? pinned.querySelector("a:not([target])")).not.toBeNull()
    expect(view.container.querySelector("p.mt-1 a")?.textContent).toContain("Open School 1")
  })

  it("marks unknown results on an opponent without linking when its round has no id", async () => {
    view = await render()
    await click(nodeOf(view.container, "School 3"))
    const card = pinnedCard(view.container)!
    expect(card.textContent).toContain("+1 unknown")
    const multi = [...card.querySelectorAll("span, a")].filter((s) => s.className.includes("rounded border"))
    expect(multi.map((s) => s.textContent)).toEqual(
      expect.arrayContaining(["Northwestern Round 5 ?", "Northwestern Finals W*"]),
    )
    expect(multi.find((s) => s.textContent === "Northwestern Round 5 ?")?.tagName).toBe("SPAN")
    expect(multi.find((s) => s.textContent?.startsWith("Northwestern Finals"))?.tagName).toBe("A")
  })

  it("clears the hover card when the pointer leaves the graph area", async () => {
    view = await render()
    await mouse(nodeOf(view.container, "School 2"), "mouseover")
    expect(hoverCard(view.container)).not.toBeNull()
    await mouse(view.container.querySelector(".relative.rounded-md")!, "mouseout")
    expect(hoverCard(view.container)).toBeNull()
  })

  it("hides the page link and uses a custom detail when the entry has no page", async () => {
    view = await render({ entryHref: () => null, entryDetail: (e) => `${e.rank} pts`, footnote: "Custom footnote" })
    await click(nodeOf(view.container, "School 2"))
    expect(pinnedCard(view.container)!.querySelector("a:not([target])")).toBeNull()
    expect(pinnedCard(view.container)!.textContent).toContain("2 pts")
    expect(view.container.querySelector("p.mt-1")?.textContent).toContain("Custom footnote")
    expect(view.container.querySelector("p.mt-1 a")).toBeNull()
  })
})

describe("HeadToHeadNetworkChart pointer gestures", () => {
  it("pans the view when the pointer drags beyond a small threshold and ignores the click that ends it", async () => {
    view = await render()
    const el = svg(view.container)
    await pointer(el, "pointerdown", 100, 100)
    await pointer(el, "pointermove", 102, 101)
    expect(viewTransform(view.container)).toBe("translate(0,0) scale(1)")
    await pointer(el, "pointermove", 150, 130)
    expect(viewTransform(view.container)).toBe("translate(50,30) scale(1)")
    expect(el.style.cursor).toBe("grabbing")
    await click(nodeOf(view.container, "School 2"))
    expect(pinnedCard(view.container)).toBeNull()
    await pointer(el, "pointerup", 150, 130)
    await click(nodeOf(view.container, "School 2"))
    expect(pinnedCard(view.container)).not.toBeNull()
    expect(el.style.cursor).toBe("grab")
  })

  it("ignores moves with no button held", async () => {
    view = await render()
    await pointer(svg(view.container), "pointermove", 150, 130)
    expect(viewTransform(view.container)).toBe("translate(0,0) scale(1)")
  })

  it("pinch-zooms with two touches, and stops once one lifts", async () => {
    view = await render()
    const el = svg(view.container)
    await pointer(el, "pointerdown", 100, 100, { pointerType: "touch", pointerId: 1 })
    await pointer(el, "pointerdown", 200, 100, { pointerType: "touch", pointerId: 2 })
    await pointer(el, "pointermove", 300, 100, { pointerType: "touch", pointerId: 2 })
    expect(scale(view.container)).toBeGreaterThan(1.9)
    const zoomed = scale(view.container)
    await pointer(el, "pointerup", 300, 100, { pointerType: "touch", pointerId: 2 })
    await pointer(el, "pointermove", 120, 100, { pointerType: "touch", pointerId: 1 })
    expect(scale(view.container)).toBe(zoomed)
  })

  it("drags with a single touch like a mouse", async () => {
    view = await render()
    const el = svg(view.container)
    await pointer(el, "pointerdown", 10, 10, { pointerType: "touch", pointerId: 5 })
    await pointer(el, "pointermove", 60, 10, { pointerType: "touch", pointerId: 5 })
    expect(viewTransform(view.container)).toBe("translate(50,0) scale(1)")
    await pointer(el, "pointercancel", 60, 10, { pointerType: "touch", pointerId: 5 })
    await pointer(el, "pointermove", 90, 10, { pointerType: "touch", pointerId: 5 })
    expect(viewTransform(view.container)).toBe("translate(50,0) scale(1)")
  })

  it("follows the pointer with the hover card and clamps it inside the chart", async () => {
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 400 })
    view = await render()
    const el = svg(view.container)
    await pointer(el, "pointermove", 390, 290)
    await mouse(nodeOf(view.container, "School 2"), "mouseover")
    const style = hoverCard(view.container)!.style
    expect(style.top).toBe("304px")
    expect(style.left).toBe("136px")
    await pointer(el, "pointermove", 20, 0)
    expect(hoverCard(view.container)!.style.left).toBe("34px")
    expect(hoverCard(view.container)!.style.top).toBe("14px")
    await pointerOut(el)
    expect(hoverCard(view.container)!.style.left).toBe("8px")
    expect(hoverCard(view.container)!.style.top).toBe("8px")
  })

  it("wheel zooms toward the cursor and leaves a pinned drag cleared on pointer leave", async () => {
    view = await render()
    const el = svg(view.container)
    await pointer(el, "pointerdown", 100, 100)
    await pointerOut(el)
    await pointer(el, "pointermove", 160, 100)
    expect(viewTransform(view.container)).toBe("translate(0,0) scale(1)")
    const wheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -120, clientX: 200, clientY: 150 })
    await flush(() => {
      el.dispatchEvent(wheel)
    })
    expect(wheel.defaultPrevented).toBe(true)
    expect(scale(view.container)).toBeGreaterThan(1)
  })
})

describe("HeadToHeadNetworkChart empty and controls", () => {
  it("renders nothing for an empty network", async () => {
    view = await render({ network: { ...NETWORK, nodes: [], links: [] } })
    expect(view.container.innerHTML).toBe("")
  })

  it("shows the supplied controls in the card header", async () => {
    view = await render({ controls: <button id="season">Season</button> })
    expect(view.container.querySelector('[data-testid="h2h-network"] #season')).not.toBeNull()
    expect(view.container.querySelector("h2")).toBeNull()
    expect(view.container.textContent).not.toContain("Who debated whom")
  })
})

describe("useNarrowScreen", () => {
  it("is false without matchMedia", async () => {
    vi.stubGlobal("matchMedia", undefined)
    const hook = await renderHook(useNarrowScreen)
    expect(hook.result.current).toBe(false)
    await hook.unmount()
  })

  it("follows the phone-width media query and stops listening on unmount", async () => {
    const listeners = new Set<() => void>()
    const query = {
      matches: true,
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    }
    const matchMedia = vi.fn(() => query)
    vi.stubGlobal("matchMedia", matchMedia)
    const hook = await renderHook(useNarrowScreen)
    expect(matchMedia).toHaveBeenCalledWith("(max-width: 639px)")
    expect(hook.result.current).toBe(true)
    query.matches = false
    await flush(() => listeners.forEach((fn) => fn()))
    expect(hook.result.current).toBe(false)
    await hook.unmount()
    expect(listeners.size).toBe(0)
  })
})
