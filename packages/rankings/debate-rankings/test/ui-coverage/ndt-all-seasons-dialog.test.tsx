// @vitest-environment jsdom
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import type { NdtSchoolHistory } from "../../src/sync/ndt-school-history"
import { click, flush, mount, type, type Mounted } from "../helpers/mount"

const m = vi.hoisted(() => ({
  loadDataset: vi.fn(),
  history: null as NdtSchoolHistory[] | null,
}))

vi.mock("katex/dist/katex.min.css", () => ({}))
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("../../src/extinction", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/extinction")>()),
  loadRankingDataset: m.loadDataset,
}))
vi.mock("../../src/leaderboard/profile/ndtHistory", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/leaderboard/profile/ndtHistory")>()),
  useNdtHistory: () => m.history,
}))

const school = (name: string, extra: Partial<NdtSchoolHistory> = {}): NdtSchoolHistory => ({
  school: name,
  years: [],
  elims: [],
  championships: [],
  atLargeBids: [],
  copelandWinners: [],
  speakerAwards: [],
  coachingAwards: [],
  ...extra,
})

const SAMPLE: NdtSchoolHistory[] = [
  school("Georgetown University (DC)", {
    elims: [
      { year: 2012, team: "Andrew Arsht & Andrew Markoff", round: "Semis" },
      { year: 2013, team: "Andrew Arsht & Andrew Markoff", round: "Quarters" },
    ],
    championships: [{ year: 2012, team: "Andrew Arsht & Andrew Markoff" }],
  }),
  school("Harvard University (MA)", {
    championships: [{ year: 2016, team: "David Herman & Hemanth Sanjeev" }],
    elims: [{ year: 2017, team: "Ayush Midha & Hemanth Sanjeev", round: "Finals" }],
  }),
]

let view: Mounted | null = null
let NdtAllSeasonsRankings: typeof import("../../src/leaderboard/profile/NdtAllSeasonsDialog").NdtAllSeasonsRankings
let NdtAllSeasonsSection: typeof import("../../src/leaderboard/profile/NdtAllSeasonsDialog").NdtAllSeasonsSection
let NdtAllSeasonsButton: typeof import("../../src/leaderboard/profile/NdtAllSeasonsDialog").NdtAllSeasonsButton

beforeEach(async () => {
  vi.resetModules()
  m.loadDataset.mockReset()
  m.history = null
  ;({ NdtAllSeasonsRankings, NdtAllSeasonsSection, NdtAllSeasonsButton } = await import(
    "../../src/leaderboard/profile/NdtAllSeasonsDialog"
  ))
})
afterEach(async () => {
  await view?.unmount()
  view = null
  vi.unstubAllGlobals()
})

const liveSeason = {
  seasonYear: 2018,
  entries: [
    { rank: 1, school: "Georgetown", name: "Arsht & Markoff", debaters: ["Andrew Arsht", "Andrew Markoff"], extra: "dropped" },
    { rank: 2, school: "Brand New State", name: "Alpha & Beta" },
  ],
}

const rowNames = (root: HTMLElement) => [...root.querySelectorAll("ol > li a")].map((a) => a.textContent)

describe("NdtAllSeasonsRankings season and filters", () => {
  it("counts the live season once its rankings load, and says so in the info tip", async () => {
    class FakeResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("ResizeObserver", FakeResizeObserver)
    m.loadDataset.mockResolvedValue(liveSeason)
    view = await mount(<NdtAllSeasonsRankings history={SAMPLE} titleId="t" />)
    await flush()
    expect(m.loadDataset).toHaveBeenCalledWith("cpd")
    expect(rowNames(view.container)).toContain("Brand New State")
    const info = view.container.querySelector(
      'button[aria-label="About All seasons: NDT points"]',
    ) as HTMLButtonElement
    expect(info).not.toBeNull()
    expect(view.container.textContent).not.toContain("season counts so far through the live rankings.")
    await flush(() => {
      info.focus()
    })
    await flush()
    const tip = [...document.querySelectorAll("[data-slot=tooltip-content]")].find((el) =>
      el.textContent?.includes("All seasons: NDT points"),
    )
    expect(tip?.textContent).toContain("season counts so far through the live rankings.")
  })

  it("falls back to the current season year when the dataset does not name one", async () => {
    m.loadDataset.mockResolvedValue({ entries: [{ rank: 1, school: "Georgetown", name: "Arsht & Markoff" }] })
    view = await mount(<NdtAllSeasonsRankings history={SAMPLE} titleId="t" />)
    await flush()
    expect(view.container.querySelector("ol")).not.toBeNull()
  })

  it("keeps the history-only table when the live rankings fail to load", async () => {
    m.loadDataset.mockRejectedValue(new Error("offline"))
    view = await mount(<NdtAllSeasonsRankings history={SAMPLE} titleId="t" />)
    await flush()
    expect(view.container.textContent).not.toContain("season counts so far")
    expect(view.container.querySelector("ol")).not.toBeNull()
  })

  it("filters rows by name or school, says when nothing matches, and restores on clearing", async () => {
    m.loadDataset.mockRejectedValue(new Error("offline"))
    view = await mount(<NdtAllSeasonsRankings history={SAMPLE} titleId="t" />)
    await flush()
    const filter = view.container.querySelector('input[aria-label="Filter by name or school"]') as HTMLInputElement
    const all = rowNames(view.container).length
    await type(filter, "harvard")
    expect(rowNames(view.container).length).toBeLessThan(all)
    expect(rowNames(view.container)).toContain("David Herman & Hemanth Sanjeev")
    expect(rowNames(view.container)).not.toContain("Andrew Arsht & Andrew Markoff")
    await type(filter, "zzz-nothing")
    expect(view.container.textContent).toContain("No matches.")
    await type(filter, "")
    expect(rowNames(view.container)).toHaveLength(all)
  })

  it("restricts to the highlighted school's teams with the checkbox, and summarizes its rank", async () => {
    m.loadDataset.mockRejectedValue(new Error("offline"))
    view = await mount(<NdtAllSeasonsRankings history={SAMPLE} school="Harvard University (MA)" titleId="t" />)
    await flush()
    const header = view.container.querySelector("header p.mt-2")!.textContent!
    expect(header).toContain("school #")
    expect(header).toContain("best team")
    const box = view.container.querySelector('input[type="checkbox"]') as HTMLInputElement
    expect(view.container.textContent).toContain("Only Harvard")
    await click(box)
    expect(rowNames(view.container).length).toBeGreaterThan(0)
    expect(view.container.querySelectorAll("ol > li:not([data-own-school])")).toHaveLength(0)
    const debaters = view.container.querySelector<HTMLSelectElement>('select[aria-label="Rank by"]')!
    await flush(() => {
      debaters.value = "debaters"
      debaters.dispatchEvent(new Event("change", { bubbles: true }))
    })
    expect(view.container.querySelector("header p.mt-2")!.textContent).toContain("best debater")
  })

  it("reports a school with no NDT points", async () => {
    m.loadDataset.mockRejectedValue(new Error("offline"))
    view = await mount(<NdtAllSeasonsRankings history={SAMPLE} school="Unlisted College" titleId="t" />)
    await flush()
    expect(view.container.querySelector("header p.mt-2")!.textContent).toContain("no NDT points")
  })

  it("closes from its close button when one is wanted", async () => {
    m.loadDataset.mockRejectedValue(new Error("offline"))
    const onClose = vi.fn()
    view = await mount(<NdtAllSeasonsRankings history={SAMPLE} titleId="t" onClose={onClose} tab="schools" />)
    await click(view.container.querySelector('button[aria-label="Close"]')!)
    expect(onClose).toHaveBeenCalledOnce()
    // Schools keep an All time / Last decade span tablist; the parent unmounts on close.
    expect(view.container.querySelector('[aria-label="Span"]')).not.toBeNull()
    expect(view.container.querySelector('[aria-label="Rank by"]')).toBeNull()
  })
})

describe("NdtAllSeasonsRankings paging", () => {
  const MANY = Array.from({ length: 160 }, (_, i) =>
    school(`College Number ${i} (TX)`, { elims: [{ year: 2015, team: `Pat${i} Lee${i} & Sam${i} Kim${i}`, round: "Octas" }] }),
  )

  it("renders more rows as the list scrolls near its end when there is no IntersectionObserver", async () => {
    m.loadDataset.mockRejectedValue(new Error("offline"))
    vi.stubGlobal("IntersectionObserver", undefined)
    view = await mount(<NdtAllSeasonsRankings history={MANY} titleId="t" tab="schools" />)
    await flush()
    expect(view.container.querySelectorAll("ol > li")).toHaveLength(100)
    expect(view.container.textContent).toContain("Loading 60 more...")
    const scroller = view.container.querySelector(".overflow-y-auto") as HTMLElement
    Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: 5000 })
    Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 600 })
    scroller.scrollTop = 100
    await flush(() => {
      scroller.dispatchEvent(new Event("scroll"))
    })
    expect(view.container.querySelectorAll("ol > li")).toHaveLength(100)
    scroller.scrollTop = 4300
    await flush(() => {
      scroller.dispatchEvent(new Event("scroll"))
    })
    expect(view.container.querySelectorAll("ol > li")).toHaveLength(160)
    expect(view.container.textContent).not.toContain("more...")
  })

  it("loads the next page when the end-of-list sentinel intersects", async () => {
    m.loadDataset.mockRejectedValue(new Error("offline"))
    const observers: { callback: (entries: { isIntersecting: boolean }[]) => void; disconnect: ReturnType<typeof vi.fn> }[] = []
    class FakeObserver {
      disconnect = vi.fn()
      constructor(public callback: (entries: { isIntersecting: boolean }[]) => void) {
        observers.push(this)
      }
      observe() {}
    }
    vi.stubGlobal("IntersectionObserver", FakeObserver)
    view = await mount(<NdtAllSeasonsRankings history={MANY} titleId="t" tab="schools" />)
    await flush()
    const observer = observers.at(-1)!
    await flush(() => observer.callback([{ isIntersecting: false }]))
    expect(view.container.querySelectorAll("ol > li")).toHaveLength(100)
    await flush(() => observer.callback([{ isIntersecting: true }]))
    expect(view.container.querySelectorAll("ol > li")).toHaveLength(160)
    expect(observers[0].disconnect).toHaveBeenCalled()
  })
})

describe("NdtAllSeasonsSection and button", () => {
  it("shows a loading note until the NDT history arrives", async () => {
    m.loadDataset.mockRejectedValue(new Error("offline"))
    view = await mount(<NdtAllSeasonsSection className="sec" />)
    expect(view.container.textContent).toBe("Loading all-seasons NDT points...")
    expect(view.container.querySelector("section")?.className).toContain("sec")
    m.history = SAMPLE
    await view.rerender(<NdtAllSeasonsSection className="sec" />)
    await flush()
    expect(view.container.querySelector("h2")?.textContent).toMatch(/All seasons/)
    expect(view.container.querySelector('[aria-label="About All seasons: NDT points"]')).not.toBeNull()
  })

  it("closes its modal from the close button, a backdrop click or the close event", async () => {
    m.loadDataset.mockRejectedValue(new Error("offline"))
    view = await mount(<NdtAllSeasonsButton history={SAMPLE} school="Harvard University (MA)" />)
    const dialog = view.container.querySelector("dialog") as HTMLDialogElement
    const opener = view.container.querySelector("button[aria-haspopup=dialog]")!
    await click(opener)
    expect(dialog.hasAttribute("open")).toBe(true)
    await click(dialog.querySelector('button[aria-label="Close"]')!)
    expect(dialog.hasAttribute("open")).toBe(false)
    expect(dialog.querySelector("h2")).toBeNull()
    await click(opener)
    await click(dialog)
    expect(dialog.hasAttribute("open")).toBe(false)
    await click(opener)
    await click(dialog.querySelector("h2")!)
    expect(dialog.hasAttribute("open")).toBe(true)
    await flush(() => {
      dialog.dispatchEvent(new Event("close"))
    })
    expect(dialog.querySelector("h2")).toBeNull()
  })
})
