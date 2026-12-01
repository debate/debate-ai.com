// @vitest-environment jsdom
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <>{children}</>,
  BarChart: ({ data, children }: { data: unknown[]; children: ReactNode }) => <svg data-bars={data.length}>{children}</svg>,
  Bar: () => null,
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Legend: () => null,
  Tooltip: () => null,
}))

import { ProfileSchoolStrength } from "../../src/leaderboard/profile/ProfileSchoolStrength"
import { flush, mount, type Mounted } from "../helpers/mount"

let view: Mounted | null = null

afterEach(async () => {
  await view?.unmount()
  view = null
  vi.unstubAllGlobals()
})

function stubSeasons(seasons: unknown[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ seasons, ranks: null, pending: 0 }) })),
  )
}

async function settle(container: HTMLElement) {
  for (let i = 0; i < 150 && !container.querySelector('[data-testid="school-strength-layout"]'); i++) {
    await flush(() => new Promise((resolve) => setTimeout(resolve, 20)))
  }
}

const team = { rank: 3, fieldSize: 200, name: "A & B", bids: 2 }

describe("ProfileSchoolStrength layout", () => {
  it("puts the history list left and the chart right on wide screens, chart first when stacked", async () => {
    stubSeasons([
      { year: 2024, event: "Policy", teams: [team] },
      { year: 2025, event: "Public Forum", teams: [{ ...team, rank: 7 }] },
    ])
    view = await mount(<ProfileSchoolStrength school="Layout Test School A" entries={[]} />)
    await settle(view.container)

    const layout = view.container.querySelector<HTMLElement>('[data-testid="school-strength-layout"]')!
    const chart = layout.querySelector<HTMLElement>('[data-testid="school-strength-chart"]')!
    const history = layout.querySelector<HTMLElement>('[data-testid="school-strength-history"]')!

    expect(layout.className).toContain("lg:grid-cols-2")
    expect(chart.className).toContain("order-1")
    expect(chart.className).toContain("lg:order-2")
    expect(history.className).toContain("order-2")
    expect(history.className).toContain("lg:order-1")

    expect(view.container.textContent).toContain("Program strength by season")
    expect(chart.textContent).toContain("Bars are labeled by the year the season ends.")
    expect(chart.textContent).toContain("Public Forum")
    expect(history.querySelector("h3")?.textContent).toBe("Best ranked entries by season")
    expect(history.textContent).toContain("2024–25")
    expect(history.textContent).toContain("#3")
    expect(chart.contains(history)).toBe(false)
  })

  it("caps the history list height and scrolls it inside, never clipping the chart column", async () => {
    stubSeasons([{ year: 2024, event: "Policy", teams: [team] }])
    view = await mount(<ProfileSchoolStrength school="Layout Test School B" entries={[]} />)
    await settle(view.container)

    const list = view.container.querySelector<HTMLElement>('[data-testid="school-strength-history"] ul')!
    expect(list.className).toContain("max-h-72")
    expect(list.className).toContain("lg:max-h-64")
    expect(list.className).toContain("overflow-y-auto")
    expect(list.tabIndex).toBe(0)

    const chart = view.container.querySelector<HTMLElement>('[data-testid="school-strength-chart"]')!
    expect(chart.className).toContain("lg:sticky")
    expect(chart.className).not.toContain("overflow-hidden")
  })
})
