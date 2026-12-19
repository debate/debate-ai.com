// @vitest-environment jsdom
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const m = vi.hoisted(() => ({ load: vi.fn() }))

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("../../src/leaderboard/profile/hsAllTimeTeams", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/leaderboard/profile/hsAllTimeTeams")>()),
  loadHsAllTimeTeams: m.load,
}))

import { hsAllTimeTeams, type HsAllTimeTeam } from "../../src/leaderboard/profile/hsAllTimeTeams"
import { HsAllTimeTeamsRankings, ProfileHsAllTimeTeams } from "../../src/leaderboard/profile/ProfileHsAllTimeTeams"
import { click, flush, mount, type Mounted } from "../helpers/mount"

const bundled = hsAllTimeTeams()

let view: Mounted | null = null
beforeEach(() => {
  m.load.mockReset()
  m.load.mockResolvedValue(bundled)
})
afterEach(async () => {
  await view?.unmount()
  view = null
})

const team = (over: Partial<HsAllTimeTeam>): HsAllTimeTeam => ({
  rank: 1,
  event: "Policy",
  school: "Alpha Prep",
  schoolKey: "alpha prep",
  sourceSchool: "Alpha Prep (TX)",
  debaters: "Ann Lee & Bo Kim",
  lastNames: "Lee & Kim",
  firstYear: 2010,
  lastYear: 2012,
  total: 50,
  nationals: 50,
  collegeCredit: 0,
  titles: 1,
  finishes: [{ tournament: "TOC", year: 2012, place: "Champion", points: 30 }],
  college: [],
  notes: [],
  ...over,
})

const lists = (overrides: Partial<Record<"Policy" | "Lincoln-Douglas" | "Public Forum", HsAllTimeTeam[]>>) => ({
  Policy: [],
  "Lincoln-Douglas": [],
  "Public Forum": [],
  ...overrides,
})

describe("HsAllTimeTeamsRankings", () => {
  it("renders nothing when no event has teams", async () => {
    view = await mount(<HsAllTimeTeamsRankings lists={lists({})} schoolKey={null} collegeLoaded />)
    expect(view.container.innerHTML).toBe("")
  })

  it("shows only events with teams as tabs and switches between them", async () => {
    const data = lists({
      Policy: [team({})],
      "Public Forum": [team({ event: "Public Forum", debaters: "Cy Dee & Di Eng", school: "Beta High", schoolKey: "beta high" })],
    })
    view = await mount(<HsAllTimeTeamsRankings lists={data} schoolKey={null} collegeLoaded initialEvent="Public Forum" />)
    const tabs = [...view.container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    expect(tabs.map((t) => t.textContent)).toEqual(["Policy", "Public Forum"])
    expect(tabs[1].getAttribute("aria-selected")).toBe("true")
    expect(view.container.querySelector("ol")?.textContent).toContain("Cy Dee & Di Eng")
    await click(tabs[0])
    expect(tabs[0].getAttribute("aria-selected")).toBe("true")
    expect(view.container.querySelector("ol")?.textContent).toContain("Ann Lee & Bo Kim")
  })

  it("falls back to the first event when the initial event has no teams", async () => {
    view = await mount(<HsAllTimeTeamsRankings lists={lists({ Policy: [team({})] })} schoolKey={null} collegeLoaded initialEvent="Lincoln-Douglas" />)
    expect(view.container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Policy")
  })

  it("shows one event without tabs when the page controls it, and a close button when asked", async () => {
    const onClose = vi.fn()
    view = await mount(
      <HsAllTimeTeamsRankings lists={lists({ Policy: [team({})], "Lincoln-Douglas": [team({ event: "Lincoln-Douglas" })] })} schoolKey={null} collegeLoaded event="Lincoln-Douglas" onClose={onClose} />,
    )
    expect(view.container.querySelector('[role="tablist"]')).toBeNull()
    expect(view.container.querySelector("h2")?.textContent).toContain("Greatest of all time")
    expect(
      view.container.querySelector('[aria-label="About Greatest of all time · high school Lincoln-Douglas"]'),
    ).not.toBeNull()
    await click(view.container.querySelector('button[aria-label="Close"]')!)
    expect(onClose).toHaveBeenCalledOnce()
  })

  it("explains whether college records have loaded and whether a school is highlighted", async () => {
    view = await mount(<HsAllTimeTeamsRankings lists={lists({ Policy: [team({})] })} schoolKey="alpha prep" collegeLoaded={false} />)
    expect(view.container.textContent).toContain("Loading college records")
    expect(view.container.querySelector('[aria-label="About Greatest of all time · high school"]')).not.toBeNull()
    expect(view.container.querySelector("button[aria-label=Close]")).toBeNull()
    await view.rerender(<HsAllTimeTeamsRankings lists={lists({ Policy: [team({})] })} schoolKey={null} collegeLoaded limit={7} />)
    expect(view.container.textContent).not.toContain("Loading college records")
    expect(view.container.textContent).not.toContain("highlighted")
    expect(view.container.querySelector('[aria-label="About Greatest of all time · high school"]')).not.toBeNull()
  })

  it("pins the school's best team below the list when it ranks outside the limit", async () => {
    const data = lists({
      Policy: [
        team({ rank: 1, debaters: "First One & First Two", schoolKey: "first", school: "First" }),
        team({ rank: 2, debaters: "Own One & Own Two", schoolKey: "own prep", school: "Own Prep" }),
      ],
    })
    view = await mount(<HsAllTimeTeamsRankings lists={data} schoolKey="own prep" collegeLoaded limit={1} />)
    expect(view.container.querySelectorAll('ol[aria-label="Greatest Policy teams of all time"] li')).toHaveLength(1)
    expect(view.container.textContent).toContain("This school's best in Policy")
    const own = view.container.querySelector("[data-own-team]")!
    expect(own.textContent).toContain("Own One & Own Two")
    expect(own.className).toContain("bg-amber-100")
    await view.rerender(<HsAllTimeTeamsRankings lists={data} schoolKey="own prep" collegeLoaded limit={5} />)
    expect(view.container.textContent).not.toContain("This school's best in")
  })

  it("lists a team's finishes and college debaters, collapsing single-year spans", async () => {
    const data = lists({
      Policy: [
        team({
          firstYear: 2015,
          lastYear: 2015,
          total: 59,
          collegeCredit: 13,
          nationals: 46,
          college: [
            { debater: "Ann Lee", school: "Harvard University", collegePoints: 12, participationPoints: 0, participation: "ndt" } as never,
            { debater: "Bo Kim", school: "Emory", collegePoints: 0, participationPoints: 1, participation: "results" } as never,
          ],
          notes: ["2005 Glenbrooks Champion — with Josh McLaurin"],
        }),
      ],
    })
    view = await mount(<HsAllTimeTeamsRankings lists={data} schoolKey={null} collegeLoaded />)
    const row = view.container.querySelector("ol li")!
    expect(row.textContent).toContain("· 2015")
    expect(row.textContent).not.toContain("2015–2015")
    expect(row.textContent).toContain("2012 TOC Champion")
    expect(row.textContent).toContain("Ann Lee:")
    expect(row.textContent).toContain("(12 NDT pts)")
    expect(row.textContent).toContain("Bo Kim:")
    expect(row.textContent).toContain("(1 pt)")
    expect(row.textContent).not.toContain("2005 Glenbrooks Champion — with Josh McLaurin")
    expect(row.textContent).not.toContain("with Josh McLaurin")
    expect(row.querySelector('[title="46 nationals + 13 college"]')?.textContent).toBe("59")
    expect(row.querySelector('a[href^="/@"]')?.textContent).toBe("Ann Lee & Bo Kim")
  })
})

describe("ProfileHsAllTimeTeams", () => {
  const school = bundled.Policy[0].school

  it("opens a modal on the school's best event and highlights its teams", async () => {
    view = await mount(<ProfileHsAllTimeTeams school={school} className="x" />)
    const dialog = view.container.querySelector("dialog") as HTMLDialogElement
    expect(view.container.firstElementChild?.className).toBe("x")
    expect(dialog.hasAttribute("open")).toBe(false)
    expect(dialog.querySelector("h2")).toBeNull()
    await click(view.container.querySelector("button[aria-haspopup=dialog]")!)
    expect(dialog.hasAttribute("open")).toBe(true)
    expect(dialog.querySelector("h2")?.textContent).toContain("Greatest of all time")
    expect(dialog.querySelector("[data-own-team]")).not.toBeNull()
    expect(dialog.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Policy")
  })

  it("loads the college-credited lists once opened, and keeps the bundled ones if that fails", async () => {
    view = await mount(<ProfileHsAllTimeTeams school={school} />)
    expect(m.load).not.toHaveBeenCalled()
    await click(view.container.querySelector("button[aria-haspopup=dialog]")!)
    await flush()
    expect(m.load).toHaveBeenCalledOnce()
    expect(view.container.textContent).not.toContain("Loading college records")
    await click(view.container.querySelector("button[aria-label=Close]")!)
    await view.unmount()

    m.load.mockRejectedValue(new Error("offline"))
    view = await mount(<ProfileHsAllTimeTeams school={school} />)
    await click(view.container.querySelector("button[aria-haspopup=dialog]")!)
    await flush()
    expect(view.container.textContent).toContain("Loading college records")
    expect(view.container.querySelector("ol li")).not.toBeNull()
  })

  it("closes from the close button, a backdrop click or the dialog's close event", async () => {
    view = await mount(<ProfileHsAllTimeTeams school="Unknown Academy of Nowhere" />)
    const dialog = view.container.querySelector("dialog") as HTMLDialogElement
    const opener = view.container.querySelector("button[aria-haspopup=dialog]")!
    await click(opener)
    expect(dialog.querySelector("[data-own-team]")).toBeNull()
    expect(dialog.querySelector("h2")?.textContent).toContain("Greatest of all time")
    await click(dialog.querySelector("button[aria-label=Close]")!)
    expect(dialog.hasAttribute("open")).toBe(false)
    await click(opener)
    await click(dialog)
    expect(dialog.hasAttribute("open")).toBe(false)
    await click(opener)
    await flush(() => {
      dialog.dispatchEvent(new Event("close"))
    })
    expect(dialog.querySelector("h2")).toBeNull()
  })
})
