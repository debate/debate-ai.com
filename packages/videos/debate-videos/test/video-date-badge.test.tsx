/**
 * @fileoverview The stacked season / month date badge shared by the
 * watch page header and the list rows: topic emoji + big/small season years,
 * then the month.
 */

import { describe, it, expect, vi } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { createElement } from "react"
import { MONTH_BADGE_COLORS } from "../src/components/videos/card/videoCardUtils"
import { VideoDateBadge } from "../src/components/videos/card/VideoDateBadge"
import type { TopicType, VideoType } from "../src/types/videos"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  useParams: () => ({}),
  usePathname: () => "/videos/goat",
}))

const { VideoListRows } = await import("../src/components/videos/grid/VideoListRows")

const TOPICS: TopicType[] = [
  {
    year: 2027,
    ndt_topic_name: "NATO",
    ndt_topic_emoji: "🛡️",
    ndt_topic: "Resolved: The United States should strengthen NATO.",
  },
  {
    year: 2025,
    ndt_topic_name: "Nuclear",
    ndt_topic_emoji: "⚡",
    ndt_topic: "Resolved: Change nuclear forces.",
  },
]

describe("VideoDateBadge", () => {
  it("merges the season into emoji + big start year + small end year when the publish year is the autumn half", () => {
    const html = renderToStaticMarkup(
      <VideoDateBadge date="2026-11-14T12:00:00" seasonYear={2027} style={4} topics={TOPICS} />,
    )
    expect(html).toContain("🛡️")
    expect(html).toContain("26")
    expect(html).toContain("27")
    expect(html).toContain("Nov")
    // No separate apostrophe year badge or plain season line.
    expect(html).not.toContain("&#x27;26")
    expect(html).not.toMatch(/>26-27</)
    // Big type on the active (start) year.
    expect(html).toMatch(/text-sm font-bold[^>]*>26</)
    expect(html).toMatch(/text-\[10px\][^>]*>27</)
    // Month stays under the season badge.
    expect(html.indexOf("26")).toBeLessThan(html.indexOf("Nov"))
  })

  it("emphasizes the end year when the publish date falls in the spring half", () => {
    const html = renderToStaticMarkup(
      <VideoDateBadge date="2027-02-10T12:00:00" seasonYear={2027} style={4} topics={TOPICS} />,
    )
    expect(html).toMatch(/text-\[10px\][^>]*>26</)
    expect(html).toMatch(/text-sm font-bold[^>]*>27</)
    expect(html).toContain("Feb")
  })

  it("styles the season badge the way the old year badge did", () => {
    const html = renderToStaticMarkup(
      <VideoDateBadge date="2026-11-14T12:00:00" seasonYear={2027} style={4} topics={TOPICS} />,
    )
    expect(html).toContain("text-orange-300 backdrop-blur-md bg-orange-900/80 border border-orange-400/90 px-2 py-1 rounded")
    expect(html).toContain("text-[11px] font-semibold leading-none")
    expect(html).toContain(MONTH_BADGE_COLORS[10])
  })

  it("falls back to a bare apostrophe year when there is no competition season", () => {
    const html = renderToStaticMarkup(
      <VideoDateBadge date="2026-11-14T12:00:00" seasonYear={0} style={4} />,
    )
    expect(html).toContain("&#x27;26")
    expect(html).not.toContain('data-testid="watch-season-topic"')
  })

  it("renders nothing for a date that does not parse", () => {
    expect(renderToStaticMarkup(<VideoDateBadge date="nope" seasonYear={0} style={4} />)).toBe("")
  })
})

describe("date cell in the list rows", () => {
  const row: VideoType = ["a", "Round a", "2025-04-20", "Channel", 10, "", 2, "Tournament of Champions",
    "Finals", "Aff Team", "Neg Team", true, "3-0", null, null, true, null, 2025]

  it("draws the stacked badge instead of a plain date", () => {
    const html = renderToStaticMarkup(
      createElement(VideoListRows, {
        videos: [row],
        videoContainerRef: { current: null },
        onHideVideo: () => {},
        onUnhideVideo: () => {},
        hiddenVideos: new Set<string>(),
        layout: "round",
      }),
    )
    expect(html).toContain('data-testid="video-date-badge"')
    expect(html).toContain("24")
    expect(html).toContain("25")
    expect(html).toContain("Apr")
    // Spring 2025 → end year is big.
    expect(html).toMatch(/text-sm font-bold[^>]*>25</)
    expect(html).not.toContain("&#x27;25")
  })
})
