// @vitest-environment jsdom
/**
 * Team ranking progress chart: saved weekly snapshots plus the live ranking,
 * hover info on each point, a short single-entry strip, and a quiet empty
 * state when nothing is plottable.
 */

import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { click, mount, type Mounted } from "./helpers/mount"
import {
  rankingMonthLabel,
  teamRankingsChartHeightClass,
  teamRankingsChartPoints,
  TeamRankingsChart,
} from "../src/leaderboard/profile/TeamRankingsChart"

vi.mock("recharts", async (importOriginal) => {
  const React = await import("react")
  const actual = await importOriginal<typeof import("recharts")>()
  const DataContext = React.createContext<Record<string, unknown>[]>([])
  return {
    ...actual,
    LineChart: ({ data, children }: { data: Record<string, unknown>[]; children: ReactNode }) => (
      <DataContext.Provider value={data}>
        <svg>{children}</svg>
      </DataContext.Provider>
    ),
    CartesianGrid: () => null,
    XAxis: () => null,
    YAxis: () => null,
    ResponsiveContainer: ({ children }: { children: ReactNode }) => <>{children}</>,
    Line: (props: {
      dataKey: string
      dot: (p: { cx?: number; cy?: number; index?: number; payload?: Record<string, unknown> }) => ReactNode
    }) => {
      const data = React.useContext(DataContext)
      if (props.dataKey !== "rating" && props.dataKey !== "rank") return null
      return (
        <g data-series={props.dataKey}>
          {data.map((row, index) => (
            <g key={`${props.dataKey}-${String(row.period)}`} data-row={String(row.period)}>
              {props.dot({ cx: 40 + index * 80, cy: props.dataKey === "rank" ? 56 : 40, index, payload: row })}
            </g>
          ))}
        </g>
      )
    },
  }
})

let view: Mounted | undefined

afterEach(async () => {
  await view?.unmount()
  view = undefined
})

describe("teamRankingsChartPoints", () => {
  it("keeps saved weeks oldest first and appends the live ranking", () => {
    expect(rankingMonthLabel("2026-11")).toBe("Nov 2026")
    expect(
      teamRankingsChartPoints(
        [
          { month: "2026-W52", rating: 95, rank: 1 },
          { month: "2026-W51", rating: 90, rank: 4 },
        ],
        { rating: 96, rank: 1 },
      ),
    ).toEqual([
      { period: "2026-W51", label: "Week of Dec 14, 2026", rating: 90, rank: 4, current: false },
      { period: "2026-W52", label: "Week of Dec 21, 2026", rating: 95, rank: 1, current: false },
      { period: "current", label: "Current", rating: 96, rank: 1, current: true },
    ])
  })

  it("still plots a legacy monthly row ahead of later weeks", () => {
    expect(
      teamRankingsChartPoints(
        [
          { month: "2026-W51", rating: 95, rank: 1 },
          { month: "2026-11", rating: 90, rank: 4 },
        ],
        { rating: 96, rank: 1 },
      ).map((point) => point.period),
    ).toEqual(["2026-11", "2026-W51", "current"])
  })

  it("drops incomplete history rows and still plots a finite current ranking", () => {
    expect(
      teamRankingsChartPoints(
        [
          { month: "nope", rating: 90, rank: 2 },
          { month: "2026-W51", rating: Number.NaN, rank: 2 },
          { month: "2026-W52", rating: 91, rank: Number.POSITIVE_INFINITY },
        ],
        { rating: 92, rank: 3 },
      ),
    ).toEqual([{ period: "current", label: "Current", rating: 92, rank: 3, current: true }])
  })

  it("returns nothing when history and the current ranking are both missing", () => {
    expect(teamRankingsChartPoints(undefined, null)).toEqual([])
    expect(teamRankingsChartPoints([], { rating: Number.NaN, rank: 1 })).toEqual([])
  })
})

describe("teamRankingsChartHeightClass", () => {
  it("keeps a single entry shorter than a week-by-week line", () => {
    expect(teamRankingsChartHeightClass(1, true)).toBe("h-[40px]")
    expect(teamRankingsChartHeightClass(3, true)).toBe("h-[72px]")
    expect(teamRankingsChartHeightClass(1, false)).toBe("h-[56px]")
    expect(teamRankingsChartHeightClass(4, false)).toBe("h-[112px]")
  })
})

describe("TeamRankingsChart", () => {
  it("renders nothing when there is no ranking to plot", async () => {
    view = await mount(<TeamRankingsChart history={undefined} current={null} />)
    expect(view.container.querySelector('[data-testid="team-rankings-chart"]')).toBeNull()
  })

  it("shows week, score and rank when a point is hovered, including the current ranking", async () => {
    view = await mount(
      <TeamRankingsChart
        history={[
          { month: "2026-W50", rating: 90, rank: 4 },
          { month: "2026-W51", rating: 95, rank: 2 },
        ]}
        current={{ rating: 96, rank: 1 }}
      />,
    )
    const root = view.container
    expect(root.querySelector('[data-testid="team-rankings-chart"]')?.textContent).toContain("2 saved weeks")
    expect(root.querySelector('[data-testid="team-rankings-chart"]')?.getAttribute("data-chart-size")).toBe("history")
    expect(root.querySelector('[data-series="rating"]')).not.toBeNull()
    expect(root.querySelector('[data-series="rank"]')).not.toBeNull()
    expect(root.querySelector('[data-testid="team-rankings-tooltip"]')).toBeNull()

    const week = root.querySelector('[data-period="2026-W50"]') as Element
    await click(week)
    const tip = root.querySelector('[data-testid="team-rankings-tooltip"]')
    expect(tip?.textContent).toContain("Week of Dec 7, 2026")
    expect(tip?.textContent).toContain("Score 9.0")
    expect(tip?.textContent).toContain("Rank #4")

    await click(root.querySelector('[data-period="current"]') as Element)
    expect(root.querySelector('[data-testid="team-rankings-tooltip"]')?.textContent).toContain("Current")
    expect(root.querySelector('[data-testid="team-rankings-tooltip"]')?.textContent).toContain("Score 9.6")
    expect(root.querySelector('[data-testid="team-rankings-tooltip"]')?.textContent).toContain("Rank #1")
  })

  it("still charts the current ranking when history failed or is empty", async () => {
    view = await mount(<TeamRankingsChart compact history={[]} current={{ rating: 88, rank: 12 }} />)
    const chart = view.container.querySelector('[data-testid="team-rankings-chart"]')
    expect(view.container.textContent).toContain("Current ranking")
    expect(view.container.textContent).toContain("8.8")
    expect(view.container.textContent).toContain("#12")
    expect(chart?.getAttribute("data-chart-size")).toBe("single")
    expect(chart?.className).toContain("self-start")
    expect(chart?.querySelector(".h-\\[40px\\]")).not.toBeNull()
    expect(view.container.querySelector('[data-period="current"]')).not.toBeNull()
    expect(view.container.querySelector('[data-series="rank"]')).toBeNull()
  })
})
