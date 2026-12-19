// @vitest-environment jsdom
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("recharts", async () => {
  const React = await import("react")
  const DataContext = React.createContext<unknown[]>([])
  return {
    ResponsiveContainer: ({ children }: { children: ReactNode }) => <>{children}</>,
    BarChart: ({ data, children }: { data: unknown[]; children: ReactNode }) => (
      <DataContext.Provider value={data}>
        <svg data-bars={data.length}>{children}</svg>
      </DataContext.Provider>
    ),
    Bar: () => null,
    CartesianGrid: () => null,
    XAxis: () => null,
    YAxis: () => null,
    Legend: () => null,
    Tooltip: ({ content }: { content: (props: { active: boolean; payload?: { payload: unknown }[] }) => ReactNode }) => {
      const data = React.useContext(DataContext)
      return (
        <div data-testid="tooltips">
          <div data-tip="inactive">{content({ active: false, payload: [{ payload: data[0] }] })}</div>
          <div data-tip="empty">{content({ active: true, payload: [] })}</div>
          <div data-tip="best">{content({ active: true, payload: [{ payload: data.at(-1) }] })}</div>
          <div data-tip="blank">
            {content({
              active: true,
              payload: [{ payload: { year: 1999, total: 0, parts: { elims: 0, copeland: 0, ceda: 0, shirley: 0, speakers: 0, bids: 0, rankings: 0, attendance: 0 } } }],
            })}
          </div>
        </div>
      )
    },
  }
})

import {
  ProfileProgramStrength,
  ProfileProgramStrengthHeadline,
  resetStrengthTableForTests,
} from "../../src/leaderboard/profile/ProfileProgramStrength"
import { click, flush, mount, type, type Mounted } from "../helpers/mount"
import { stubNdtHistoryApi, unstubNdtHistoryApi } from "../helpers/stub-ndt-history"

let view: Mounted | null = null
beforeEach(() => {
  resetStrengthTableForTests()
  stubNdtHistoryApi()
})
afterEach(async () => {
  await view?.unmount()
  view = null
  resetStrengthTableForTests()
  unstubNdtHistoryApi()
})

async function settle(container: HTMLElement, selector = "section") {
  for (let i = 0; i < 150 && !container.querySelector(selector); i++) {
    await flush(() => new Promise((resolve) => setTimeout(resolve, 20)))
  }
}

const cards = (root: HTMLElement) => [...root.querySelectorAll<HTMLButtonElement>('button[aria-label^="Full ranking"]')]

describe("ProfileProgramStrengthHeadline", () => {
  it("renders nothing for a school with no college record", async () => {
    view = await mount(<ProfileProgramStrengthHeadline school="Totally Fictional Academy" />)
    await flush(() => new Promise((resolve) => setTimeout(resolve, 300)))
    expect(view.container.innerHTML).toBe("")
  })

  it("filters the ranked list, shows a no-match note and pages through long lists", async () => {
    view = await mount(<ProfileProgramStrengthHeadline school="Georgetown University" className="hl" />)
    await settle(view.container)
    expect(view.container.querySelector("section")?.className).toBe("hl")
    await click(cards(view.container)[2])
    const dialog = view.container.querySelector("dialog") as HTMLDialogElement
    expect(dialog.querySelectorAll("ol > li")).toHaveLength(50)

    const more = [...dialog.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Show more"))!
    const left = Number(/\((\d+) left\)/.exec(more.textContent!)![1])
    await click(more)
    expect(dialog.querySelectorAll("ol > li")).toHaveLength(Math.min(100, 50 + left))

    const filter = dialog.querySelector('input[aria-label="Filter by school"]') as HTMLInputElement
    await type(filter, "georgetown")
    expect([...dialog.querySelectorAll("ol > li a")].every((a) => /georgetown/i.test(a.textContent ?? ""))).toBe(true)
    expect(dialog.querySelectorAll("ol > li").length).toBeLessThan(50)
    expect([...dialog.querySelectorAll("button")].some((b) => b.textContent?.startsWith("Show more"))).toBe(false)

    await type(filter, "zzzzzz-no-such-school")
    expect(dialog.textContent).toContain("No matches.")
    expect(dialog.querySelector("ol")).toBeNull()
  })

  it("closes from the close button, the backdrop and the dialog's own close event", async () => {
    view = await mount(<ProfileProgramStrengthHeadline school="Georgetown University" />)
    await settle(view.container)
    const open = async () => {
      await click(cards(view!.container)[0])
      return view!.container.querySelector("dialog") as HTMLDialogElement
    }
    let dialog = await open()
    expect(dialog.hasAttribute("open")).toBe(true)
    expect(dialog.textContent).toContain("Georgetown")
    await click(dialog.querySelector('button[aria-label="Close"]')!)
    expect(dialog.hasAttribute("open")).toBe(false)
    expect(dialog.querySelector("h2")).toBeNull()

    dialog = await open()
    await click(dialog)
    expect(dialog.hasAttribute("open")).toBe(false)

    dialog = await open()
    await click(dialog.querySelector("h2")!)
    expect(dialog.hasAttribute("open")).toBe(true)
    await flush(() => {
      dialog.dispatchEvent(new Event("close"))
    })
    expect(dialog.querySelector("h2")).toBeNull()
  })

  it("lists the page's own program with its rank in the dialog header", async () => {
    view = await mount(<ProfileProgramStrengthHeadline school="Georgetown University" />)
    await settle(view.container)
    const rank = cards(view.container)[1].parentElement!.textContent!
    await click(cards(view.container)[1])
    const header = view.container.querySelector("dialog header p.mt-2")!.textContent!
    expect(header).toMatch(/Georgetown/)
    expect(header).toContain(rank.match(/#\d+/)![0])
  })
})

describe("ProfileProgramStrength", () => {
  it("renders nothing for an unknown school", async () => {
    view = await mount(<ProfileProgramStrength school="Totally Fictional Academy" />)
    await flush(() => new Promise((resolve) => setTimeout(resolve, 300)))
    expect(view.container.innerHTML).toBe("")
  })

  it("charts every season and lists the best ranked teams", async () => {
    view = await mount(<ProfileProgramStrength school="Georgetown University" />)
    await settle(view.container, "svg[data-bars]")
    const root = view.container
    expect(root.textContent).not.toContain("Program strength by season")
    expect(Number(root.querySelector("svg[data-bars]")?.getAttribute("data-bars"))).toBeGreaterThan(10)
    expect(root.textContent).toContain("Bars are labeled by the year the season ends.")
    expect(root.textContent).toContain("Best ranked teams by season")
    const teamLink = root.querySelector("section ul a") as HTMLAnchorElement
    expect(teamLink.getAttribute("href")).toMatch(/^\/@/)
    expect(root.querySelector("details summary")).toBeNull()
    expect(root.textContent).not.toContain("How the score works")
  })

  it("explains each season's points in the tooltip, and says when a season has none", async () => {
    view = await mount(<ProfileProgramStrength school="Georgetown University" />)
    await settle(view.container, "svg[data-bars]")
    const tip = (name: string) => view!.container.querySelector(`[data-tip="${name}"]`)!
    expect(tip("inactive").textContent).toBe("")
    expect(tip("empty").textContent).toBe("")
    expect(tip("best").textContent).toMatch(/\d{4}–\d{2} · \d+(\.\d+)? pts/)
    expect(tip("best").querySelectorAll(".justify-between").length).toBeGreaterThan(0)
    expect(tip("blank").textContent).toContain("No results")
    expect(tip("blank").querySelectorAll(".justify-between")).toHaveLength(0)
  })
})
