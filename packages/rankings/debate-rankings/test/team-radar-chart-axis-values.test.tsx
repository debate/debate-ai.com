// @vitest-environment jsdom
/**
 * @fileoverview TeamRadarChart prints each spoke's integer under its polar
 * axis label (`data-radar-axis-value`).
 */
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react"
import { describe, expect, it, vi } from "vite-plus/test"
import { flush, mount } from "./helpers/mount"
import { TeamRadarChart } from "../src/leaderboard/profile/TeamRadarChart"
import type { TeamRadarPoint } from "../src/leaderboard/profile/rankingProfileHelpers"

vi.mock("recharts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("recharts")>()),
  // Give the chart a fixed size so polar ticks actually paint in jsdom.
  ResponsiveContainer: ({ children }: { children: ReactNode }) => (
    <div style={{ width: 220, height: 168 }}>
      {isValidElement(children)
        ? cloneElement(children as ReactElement<{ width?: number; height?: number }>, {
            width: 220,
            height: 168,
          })
        : children}
    </div>
  ),
}))

const spokes: TeamRadarPoint[] = [
  { metric: "Rating", score: 92, display: "9.2" },
  { metric: "Elim neg", score: 0, display: "no rounds" },
  { metric: "Neg win", score: 62.5, display: "63%" },
  { metric: "Matches", score: 60, display: "3" },
  { metric: "Aff win", score: 80, display: "80%" },
  { metric: "Elim aff", score: 100, display: "100%" },
]

describe("TeamRadarChart axis integers", () => {
  it("renders an integer under each of the six polar axis labels", async () => {
    const view = await mount(
      <TeamRadarChart data={spokes} ariaLabel="test radar" compact />,
    )
    await flush()
    const values = [...view.container.querySelectorAll("[data-radar-axis-value]")].map((el) => [
      el.getAttribute("data-radar-axis-value"),
      el.textContent,
    ])
    expect(values).toEqual([
      ["Rating", "9"],
      ["Elim neg", "—"],
      ["Neg win", "63"],
      ["Matches", "3"],
      ["Aff win", "80"],
      ["Elim aff", "100"],
    ])
  })
})
