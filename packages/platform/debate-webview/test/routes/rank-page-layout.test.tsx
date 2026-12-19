/**
 * @fileoverview The rankings page locks to the viewport so the filter bar
 * stays put while the leaderboard scrolls.
 */

import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"

vi.mock("@debate-ai/rankings/leaderboard", () => ({
  HeadToHeadVideosProvider: ({ children }: { children: ReactNode }) => <div data-testid="h2h">{children}</div>,
  GoatLegendsBannerProvider: ({ children }: { children: ReactNode }) => (
    <div data-testid="goat-legends">{children}</div>
  ),
  LeaderboardPanel: () => <div data-testid="leaderboard" />,
}))
vi.mock("@debate-ai/videos", () => ({
  HeadToHeadVideos: () => null,
  GoatSparklesHeading: () => null,
}))
vi.mock("../../src/components/tools/favorites/RecordToolVisit", () => ({
  RecordToolVisit: () => null,
}))
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  Suspense: ({ children }: { children?: ReactNode }) => <>{children}</>,
}))

import RankPage from "../../src/routes/rank/page"

describe("RankPage layout", () => {
  it("fills the viewport so the rankings scroll under a persistent filter bar", () => {
    const html = renderToStaticMarkup(<RankPage />)
    const classes = /class="([^"]*)"/.exec(html)![1].split(" ")
    expect(classes).toContain("h-dvh")
    expect(classes).toContain("min-h-0")
    expect(html).toContain('data-testid="leaderboard"')
  })
})
