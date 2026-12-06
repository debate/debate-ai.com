/**
 * @fileoverview The season badge under a round's date: topic emoji and
 * big/small year digits, with the resolution on hover.
 */

import { describe, it, expect } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { getSeasonTopicItems } from "@debate-ai/rankings/src/topics/debate-topics"
import type { TopicType } from "../src/types/videos"
import {
  WatchSeasonTopic,
  pickTopicEmoji,
} from "../src/components/videos/watch/WatchSeasonTopic"
import { seasonYearDigits } from "../src/data/video-rows"

const TOPICS: TopicType[] = [
  {
    year: 2025,
    ndt_topic_name: "Nuclear Forces",
    ndt_topic_emoji: "⚡",
    ndt_topic: "Resolved: The United States should change its nuclear forces.",
    policy_topic: "Resolved: The United States federal government should significantly strengthen its protection of domestic intellectual property rights.",
    ld_topics: [
      { start_month: "September", topic_name: "Living Wage", emoji: "💵", topic: "Living wage." },
      { start_month: "November", topic_name: "Wealth Tax", emoji: "💰", topic: "Wealth tax." },
    ],
  },
]

describe("seasonYearDigits", () => {
  it("emphasizes the start year when the publish year is the autumn half", () => {
    expect(seasonYearDigits(2027, 2026)).toEqual({
      startDigits: "26",
      endDigits: "27",
      emphasize: "start",
    })
  })

  it("emphasizes the end year when the publish year is the spring half", () => {
    expect(seasonYearDigits(2025, 2025).emphasize).toBe("end")
  })

  it("defaults to the end year when the publish year is outside the season", () => {
    expect(seasonYearDigits(2027, 2024).emphasize).toBe("end")
  })
})

describe("pickTopicEmoji", () => {
  it("prefers the monthly topic matching the publish month", () => {
    const items = getSeasonTopicItems(TOPICS, 2025, 3)
    expect(pickTopicEmoji(items, "Nov")).toBe("💰")
    expect(pickTopicEmoji(items, "Sep")).toBe("💵")
  })

  it("falls back to the first emoji when the month does not match", () => {
    const items = getSeasonTopicItems(TOPICS, 2025, 3)
    expect(pickTopicEmoji(items, "Jan")).toBe("💵")
  })
})

describe("WatchSeasonTopic", () => {
  it("labels the season with emoji and sized year digits", () => {
    const html = renderToStaticMarkup(
      <WatchSeasonTopic seasonYear={2025} style={4} topics={TOPICS} activeYear={2025} />,
    )
    expect(html).toContain("⚡")
    expect(html).toContain("24")
    expect(html).toContain("25")
    expect(html).toContain('aria-label="24-25 season topic"')
    expect(html).toMatch(/text-sm font-bold[^>]*>25</)
  })

  it("still shows the season before the topics load", () => {
    const html = renderToStaticMarkup(
      <WatchSeasonTopic seasonYear={2026} style={4} activeYear={2025} />,
    )
    expect(html).toContain("25")
    expect(html).toContain("26")
    expect(html).toContain('aria-label="25-26 season"')
  })

  it("renders nothing for a legacy round with no season", () => {
    expect(renderToStaticMarkup(<WatchSeasonTopic seasonYear={0} style={4} topics={TOPICS} />)).toBe("")
  })

  it("hovers the college resolution for college rounds and the HS one for high school", () => {
    // debate-topics.json keys a season by the year it ends: 2025 is 2024-25.
    expect(getSeasonTopicItems(TOPICS, 2025, 4)[0]?.text).toContain("nuclear forces")
    expect(getSeasonTopicItems(TOPICS, 2025, 1)[0]?.text).toContain("intellectual property")
    expect(getSeasonTopicItems(TOPICS, 2026, 1)).toEqual([])
  })
})
