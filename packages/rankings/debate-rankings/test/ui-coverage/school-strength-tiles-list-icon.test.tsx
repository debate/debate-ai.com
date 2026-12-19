// @vitest-environment jsdom
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <>{children}</>,
  BarChart: ({ children }: { children: ReactNode }) => <svg>{children}</svg>,
  Bar: () => null,
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Legend: () => null,
  Tooltip: () => null,
}))

import { SchoolStrengthTiles } from "../../src/leaderboard/profile/ProfileSchoolStrength"
import { flush, mount, type Mounted } from "../helpers/mount"

let view: Mounted | null = null

afterEach(async () => {
  await view?.unmount()
  view = null
  vi.unstubAllGlobals()
})

function stubSeasons(seasons: unknown[], ranks?: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo) => {
      const url = String(input)
      if (url.includes("/api/rankings/school-seasons")) {
        return {
          ok: true,
          json: async () => ({
            seasons,
            ranks: ranks ?? {
              byEvent: {
                Policy: {
                  last3: { rank: 2, score: 25, of: 40 },
                  decade: { rank: 3, score: 40, of: 50 },
                  allTime: { rank: 7, score: 120, of: 200 },
                },
              },
              decadeFrom: 2017,
              last3From: 2023,
            },
            pending: 0,
          }),
        }
      }
      if (url.includes("/api/rankings/school-elite")) {
        return {
          ok: true,
          json: async () => ({
            event: "Policy",
            pending: 0,
            firstYear: 2017,
            lastYear: 2025,
            schools: [],
            decadeFrom: 2017,
            last3From: 2023,
            last3: [{ rank: 2, school: "Layout Test School", handle: "layout-test-school", score: 25, titles: 0 }],
            decade: [{ rank: 3, school: "Layout Test School", handle: "layout-test-school", score: 40, titles: 1 }],
            allTime: [{ rank: 7, school: "Layout Test School", handle: "layout-test-school", score: 120, titles: 2 }],
          }),
        }
      }
      return { ok: false, status: 404, json: async () => ({}) }
    }),
  )
}

async function settle(container: HTMLElement) {
  for (let i = 0; i < 150 && !(container.textContent ?? "").includes("Championships"); i++) {
    await flush(() => new Promise((resolve) => setTimeout(resolve, 20)))
  }
}

describe("SchoolStrengthTiles full-list icons", () => {
  it("puts a corner list icon on last-3, decade, all-time and Championships tiles", async () => {
    stubSeasons([{ year: 2024, event: "Policy", teams: [{ rank: 3, fieldSize: 200, name: "A & B", bids: 2 }] }])
    view = await mount(<SchoolStrengthTiles school="St. Mark's School of Texas (TX)" entries={[]} />)
    await settle(view.container)

    const text = view.container.textContent ?? ""
    expect(text).toContain("Policy · last 3 seasons")
    expect(text).toContain("Policy · last decade")
    expect(text).toContain("Policy · all time")
    expect(text).toContain("Championships")

    const icons = [...view.container.querySelectorAll<HTMLElement>('[data-testid="school-tile-full-list"]')]
    expect(icons.length).toBeGreaterThanOrEqual(4)
    expect(icons.some((btn) => btn.getAttribute("aria-label")?.includes("last 3 seasons"))).toBe(true)
    expect(icons.some((btn) => btn.getAttribute("aria-label")?.includes("last decade"))).toBe(true)
    expect(icons.some((btn) => btn.getAttribute("aria-label")?.includes("all time"))).toBe(true)
    expect(icons.some((btn) => btn.getAttribute("aria-label") === "Full championships list")).toBe(true)
  })

  it("opens the championships dialog from the Championships tile icon", async () => {
    stubSeasons([{ year: 2024, event: "Policy", teams: [{ rank: 3, fieldSize: 200, name: "A & B", bids: 2 }] }])
    view = await mount(<SchoolStrengthTiles school="St. Mark's School of Texas (TX)" entries={[]} />)
    await settle(view.container)

    const championships = [...view.container.querySelectorAll<HTMLButtonElement>('[data-testid="school-tile-full-list"]')].find(
      (btn) => btn.getAttribute("aria-label") === "Full championships list",
    )!
    championships.click()
    await flush(() => new Promise((resolve) => setTimeout(resolve, 20)))

    const dialog = view.container.querySelector<HTMLElement>('[data-testid="school-championships-dialog"]')
    expect(dialog?.getAttribute("open")).not.toBeNull()
    expect(dialog?.textContent).toMatch(/TOC|NDCA|Barkley/)
  })
})
